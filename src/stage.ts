import { autoDetectRenderer, Container, Graphics, ImageSource, Sprite, Texture, type Renderer } from 'pixi.js';
import { makeBackdrop, type Backdrop } from './backgrounds';
import type { Project, Scene } from './document/schema';
import { backgroundRect, evaluate, type CameraPose } from './evaluate';
import { formatOf, type Format } from './project';
import { Puppet } from './puppet';
import { assetUrl } from './api';

/** Centre of the sync light in design units. The export check samples this spot. */
export const syncLight = (format: Format) => ({ x: format.viewWidth - 110, y: 110, radius: 46 });

/** Draws a project at any time onto its own canvas. */
export class Stage {
  private readonly scene = new Container();
  private readonly world = new Container();
  private readonly backdropLayer = new Container();
  private readonly castLayer = new Container();
  private readonly light = new Graphics();
  private readonly fade: Graphics;
  private readonly puppets = new Map<string, { look: string; puppet: Puppet }>();
  private readonly backdrops = new Map<string, Backdrop>();
  private readonly pictures = new Map<string, Texture>();
  private project: Project | null = null;
  private destroyed = false;

  private constructor(private readonly renderer: Renderer, readonly format: Format) {
    this.scene.scale.set(format.scale);
    this.fade = new Graphics().rect(0, 0, format.viewWidth, format.viewHeight).fill(0x000000);
    this.world.addChild(this.backdropLayer, this.castLayer);
    this.scene.addChild(this.world, this.fade, this.light);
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
    const used = new Set(project.scenes.flatMap((s) => (s.background.kind === 'image' ? [s.background.assetId] : [])));
    await Promise.all([...used].filter((id) => !this.pictures.has(id)).map(async (id) => {
      const asset = project.assets.find((a) => a.id === id);
      if (!asset) throw new Error('A scene uses a background picture that is no longer in the project.');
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
    const { viewWidth, viewHeight } = this.format;
    this.world.scale.set(camera.zoom);
    this.world.position.set(viewWidth / 2 - camera.x * camera.zoom, viewHeight / 2 - camera.y * camera.zoom);

    const backdrop = this.backdropFor(this.project, pose.scene);
    if (this.backdropLayer.children[0] !== backdrop.root) {
      this.backdropLayer.removeChildren();
      this.backdropLayer.addChild(backdrop.root);
    }
    backdrop.update?.(camera, pose.cloudShift);

    this.castLayer.removeChildren();
    for (const character of pose.characters) {
      const puppet = this.puppetFor(this.project, character.id);
      puppet.apply(character);
      this.castLayer.addChild(puppet.root);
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
    for (const { puppet } of this.puppets.values()) if (!puppet.root.destroyed) puppet.root.destroy({ children: true });
    for (const { root } of this.backdrops.values()) if (!root.destroyed) root.destroy({ children: true });
    for (const texture of this.pictures.values()) texture.destroy(true);
    this.renderer.destroy();
  }

  private puppetFor(project: Project, id: string): Puppet {
    const look = project.characters.find((c) => c.id === id)!.look;
    const key = JSON.stringify(look);
    const existing = this.puppets.get(id);
    if (existing?.look === key) return existing.puppet;
    existing?.puppet.root.destroy({ children: true });
    const puppet = new Puppet(look);
    this.puppets.set(id, { look: key, puppet });
    return puppet;
  }

  private backdropFor(project: Project, scene: Scene): Backdrop {
    const { background } = scene;
    const key = background.kind === 'builtin' ? background.name : `${background.assetId}@${background.ground}`;
    let backdrop = this.backdrops.get(key);
    if (!backdrop) {
      if (background.kind === 'builtin') {
        backdrop = makeBackdrop(background.name);
      } else {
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
