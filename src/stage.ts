import { autoDetectRenderer, Container, Graphics, ImageSource, Sprite, Texture, type Renderer } from 'pixi.js';
import { assetUrl } from './api';
import { type Backdrop, makeBackdrop, plainBackdrop } from './backgrounds';
import type { Project, Scene } from './document/schema';
import { findElement } from './elements';
import { placeOf } from './elements/place';
import { LAYERS, type Layer, type Pose } from './elements/types';
import { captionLook, type CaptionView, makeCaption, placeCaption, stackWords, type View, VIEWS } from './elements/views';
import { type CameraPose, depthShift, type Rect } from './elements/world';
import { backgroundRect, evaluate } from './evaluate';
import { formatOf, type Format } from './project';

/** Centre of the sync light in design units. The export check samples this spot. */
export const syncLight = (format: Format) => ({ x: format.viewWidth - 110, y: 110, radius: 46 });

/** Layers that fill the frame instead of moving with the camera. */
const FIXED: ReadonlySet<Layer> = new Set(['behindAll', 'overAll', 'words']);

/** Pictures a project needs for drawing its scenes. */
function picturesIn(project: Project): Set<string> {
  const used = new Set<string>();
  const add = (elementId: string) => {
    const element = findElement(project, elementId);
    if ((element?.kind === 'thing' || element?.kind === 'picture') && element.assetId) used.add(element.assetId);
  };
  for (const scene of project.scenes) {
    const place = placeOf(project, scene);
    if (place?.base.kind === 'image') used.add(place.base.assetId);
    place?.pieces.forEach((piece) => add(piece.elementId));
    scene.placed.forEach((entry) => add(entry.elementId));
  }
  return used;
}

/** Draws a project at any time onto its own canvas. */
export class Stage {
  private readonly scene = new Container();
  private readonly backdropLayer = new Container();
  private readonly layers = Object.fromEntries(LAYERS.map((name) => [name, new Container()])) as Record<Layer, Container>;
  private readonly light = new Graphics();
  private readonly fade: Graphics;
  private readonly views = new Map<string, { look: string; view: View }>();
  private readonly backdrops = new Map<string, Backdrop>();
  private readonly pictures = new Map<string, Texture>();
  private caption: CaptionView | null = null;
  private project: Project | null = null;
  /** What was drawn last, and from where. */
  private seen: { elements: Pose[]; camera: CameraPose } = { elements: [], camera: { x: 0, y: 0, zoom: 1 } };
  private destroyed = false;

  private constructor(private readonly renderer: Renderer, readonly format: Format) {
    this.scene.scale.set(format.scale);
    this.fade = new Graphics().rect(0, 0, format.viewWidth, format.viewHeight).fill(0x000000);
    this.scene.addChild(this.backdropLayer, ...LAYERS.map((name) => this.layers[name]), this.fade, this.light);
  }

  static async create(format: Format): Promise<Stage> {
    const renderer = await autoDetectRenderer({
      preference: 'webgl',
      width: format.width,
      height: format.height,
      resolution: 1,
      antialias: true,
      background: 0x000000,
      preserveDrawingBuffer: true,
    });
    return new Stage(renderer, format);
  }

  /** A stage with the project's pictures already loaded, ready to render any frame. */
  static async forProject(project: Project): Promise<Stage> {
    const stage = await Stage.create(formatOf(project));
    try {
      await stage.setProject(project);
    } catch (error) {
      stage.destroy();
      throw error;
    }
    return stage;
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.canvas as HTMLCanvasElement;
  }

  /** Loads any pictures the project needs, then switches to it. Later calls win over slower earlier ones. */
  async setProject(project: Project): Promise<void> {
    this.latest = project;
    await Promise.all([...picturesIn(project)].filter((id) => !this.pictures.has(id)).map(async (id) => {
      const asset = project.assets.find((a) => a.id === id);
      if (!asset) throw new Error('A scene uses a picture that is no longer in the project.');
      const response = await fetch(assetUrl(project.id, asset));
      if (!response.ok) throw new Error(`Could not load the picture "${asset.name}".`);
      const bitmap = await createImageBitmap(await response.blob());
      if (this.destroyed || this.pictures.has(id)) return bitmap.close();
      this.pictures.set(id, new Texture({ source: new ImageSource({ resource: bitmap }) }));
    }));
    if (!this.destroyed && this.latest === project) this.project = project;
  }
  private latest: Project | null = null;

  /** `heldCamera` keeps the view still while something is dragged in the preview. */
  render(t: number, heldCamera?: CameraPose): void {
    if (!this.project || this.destroyed) return;
    const pose = evaluate(this.project, t);
    const camera = heldCamera ?? pose.camera;
    this.seen = { elements: pose.elements, camera };
    const { viewWidth, viewHeight } = this.format;
    for (const layer of [this.backdropLayer, ...LAYERS.filter((name) => !FIXED.has(name)).map((name) => this.layers[name])]) {
      layer.scale.set(camera.zoom);
      layer.position.set(viewWidth / 2 - camera.x * camera.zoom, viewHeight / 2 - camera.y * camera.zoom);
    }

    const backdrop = this.backdropFor(this.project, pose.scene);
    if (this.backdropLayer.children[0] !== backdrop.root) {
      this.backdropLayer.removeChildren();
      this.backdropLayer.addChild(backdrop.root);
    }
    backdrop.update?.(camera, pose.cloudShift);

    for (const name of LAYERS) this.layers[name].removeChildren();
    for (const element of pose.elements) {
      if ('alpha' in element && element.alpha <= 0) continue;
      const view = this.viewFor(this.project, element);
      view.apply(element, camera);
      this.layers[element.layer].addChild(view.root);
    }
    stackWords(this.layers.words, this.format);
    if (pose.caption) {
      if (this.caption?.look !== captionLook(pose.caption)) {
        this.caption?.root.destroy({ children: true });
        this.caption = makeCaption(pose.caption, this.format);
      }
      placeCaption(this.layers.words, this.caption, this.format);
      this.caption.holder.scale.set(pose.caption.pop);
      this.layers.words.addChild(this.caption.root);
    }

    this.fade.alpha = pose.fade;
    this.fade.visible = pose.fade > 0;
    this.light.clear();
    if (this.project.syncTest) {
      const { x, y, radius } = syncLight(this.format);
      this.light.circle(x, y, radius).fill(pose.flash ? 0xffffff : 0x202020).stroke({ width: 6, color: 0x000000 });
    }
    this.renderer.render(this.scene);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.destroy({ children: true });
    for (const { view } of this.views.values()) if (!view.root.destroyed) view.root.destroy({ children: true });
    if (this.caption && !this.caption.root.destroyed) this.caption.root.destroy({ children: true });
    for (const { root } of this.backdrops.values()) if (!root.destroyed) root.destroy({ children: true });
    for (const texture of this.pictures.values()) texture.destroy(true);
    this.renderer.destroy();
  }

  /** Whether a point of the frame, in design units, is on some words that were just drawn. */
  wordsContain(id: string, x: number, y: number): boolean {
    const root = this.views.get(id)?.view.root;
    const { scale } = this.format;
    return !!root?.parent && root.getBounds().containsPoint(x * scale, y * scale);
  }

  /** Where something was just drawn, in design units of the frame. Null if it was not in view then. */
  boxOf(is: (pose: Pose) => boolean): Rect | null {
    const { elements, camera } = this.seen;
    const pose = elements.find((e) => is(e) && !('alpha' in e && e.alpha <= 0));
    if (!pose || this.destroyed) return null;
    const { viewWidth, viewHeight, scale } = this.format;
    if (pose.kind === 'picture') return { x: 0, y: 0, width: viewWidth, height: viewHeight };
    if (pose.kind === 'thing') {
      const { zoom } = camera;
      const x = pose.x + depthShift(pose.depth, camera) - pose.width / 2;
      return { x: viewWidth / 2 + (x - camera.x) * zoom, y: viewHeight / 2 + (pose.y - pose.height - camera.y) * zoom, width: pose.width * zoom, height: pose.height * zoom };
    }
    const view = this.views.get(pose.id)?.view;
    if (!view?.root.parent) return null;
    const { x, y, width, height } = (view.body ?? view.root).getBounds();
    return { x: x / scale, y: y / scale, width: width / scale, height: height / scale };
  }

  private viewFor(project: Project, pose: Pose): View {
    const { lookOf, make } = VIEWS[pose.kind];
    const known = this.views.get(pose.id);
    const context = { project, format: this.format, picture: (id: string | undefined) => (id === undefined ? undefined : this.pictures.get(id)) };
    const look = `${pose.kind}/${lookOf(pose, context)}`;
    if (known?.look === look) return known.view;
    known?.view.root.destroy({ children: true });
    const view = make(pose, context);
    this.views.set(pose.id, { look, view });
    return view;
  }

  private backdropFor(project: Project, scene: Scene): Backdrop {
    const background = placeOf(project, scene)?.base ?? { kind: 'builtin' as const, name: 'street' as const };
    const key = JSON.stringify(background);
    let backdrop = this.backdrops.get(key);
    if (!backdrop) {
      if (background.kind === 'builtin') backdrop = makeBackdrop(background.name);
      else if (background.kind === 'color') backdrop = plainBackdrop(background.sky, background.ground);
      else {
        const rect = backgroundRect(project, scene);
        const sprite = new Sprite(this.pictures.get(background.assetId)!);
        sprite.position.set(rect.x, rect.y);
        sprite.setSize(rect.width, rect.height);
        backdrop = { root: sprite };
      }
      this.backdrops.set(key, backdrop);
    }
    return backdrop;
  }
}
