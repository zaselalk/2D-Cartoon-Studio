import { Container, Graphics } from 'pixi.js';
import type { BackgroundName } from './document/schema';
import { OUTLINE } from './elements/puppet';
import { type CameraPose, GROUND, WORLD_CENTER } from './elements/world';

/** A painted place. `update` shifts its distant layers with the camera, which reads as depth. */
export interface Backdrop {
  root: Container;
  update?(camera: CameraPose, cloudShift: number): void;
}

const mix = (a: number, b: number, k: number) =>
  [16, 8, 0].reduce((sum, s) => sum | (Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k) << s), 0);

const DAY = {
  skyTop: 0x7cc4ee, skyBottom: 0xffeac9, orb: 0xfff3b0, cloud: 0xffffff, hillFar: 0x9fcf8f, hillNear: 0x83bd78,
  grass: 0x6fb35f, tuft: 0x4f9a57, tree: 0x4f9a57, trunk: 0x7a5236, path: 0xe6cf9f, kerb: 0xb79a68, stars: false,
};
const NIGHT: typeof DAY = {
  skyTop: 0x141b3d, skyBottom: 0x4b4a7c, orb: 0xf4f1d8, cloud: 0x3a4270, hillFar: 0x2f4560, hillNear: 0x263a52,
  grass: 0x2c4c4a, tuft: 0x1f3a3c, tree: 0x23494a, trunk: 0x33262f, path: 0x6d6a80, kerb: 0x4d4a61, stars: true,
};

function street(c: typeof DAY): Backdrop {
  const sky = new Graphics();
  for (let i = 0; i < 48; i += 1) sky.rect(-1300, -900 + i * 37.5, 4600, 39).fill(mix(c.skyTop, c.skyBottom, i / 47));
  if (c.stars) {
    for (let i = 0; i < 90; i += 1) sky.circle(-600 + ((i * 397) % 3200), -350 + ((i * 211) % 800), 2 + (i % 3)).fill(0xffffff);
  }
  sky.circle(1500, 250, 80).fill(c.orb);

  const clouds = new Graphics();
  for (const [x, y, s] of [[260, 210, 1], [900, 150, 0.75], [1750, 300, 1.1], [-250, 290, 0.8], [2350, 200, 0.9]]) {
    clouds.ellipse(x, y, 110 * s, 34 * s).ellipse(x - 45 * s, y - 22 * s, 50 * s, 38 * s)
      .ellipse(x + 30 * s, y - 34 * s, 62 * s, 48 * s).fill(c.cloud);
  }
  const hills = new Graphics()
    .ellipse(300, 960, 760, 330).ellipse(1650, 980, 820, 400).fill(c.hillFar)
    .ellipse(1000, 1010, 800, 300).ellipse(2400, 1000, 700, 340).ellipse(-500, 1000, 700, 300).fill(c.hillNear);

  const ground = new Graphics();
  for (const [x, s] of [[-420, 1.05], [130, 1], [760, 0.8], [1420, 1.15], [1980, 0.95], [2480, 1.1]]) {
    ground.roundRect(x - 14 * s, 830 - 190 * s, 28 * s, 200 * s, 8).fill(c.trunk).stroke(OUTLINE)
      .circle(x, 830 - 250 * s, 92 * s).fill(c.tree).stroke(OUTLINE);
  }
  ground.rect(-1300, 820, 4600, 900).fill(c.grass);
  ground.rect(-1300, 850, 4600, 90).fill(c.path).rect(-1300, 850, 4600, 5).rect(-1300, 936, 4600, 5).fill(c.kerb);
  for (let i = 0; i < 80; i += 1) {
    const x = -640 + i * 41 + ((i * 37) % 29);
    const y = 975 + ((i * 53) % 480);
    ground.moveTo(x, y).lineTo(x + 6, y - 18).lineTo(x + 12, y).fill(c.tuft);
  }

  const root = new Container();
  root.addChild(sky, clouds, hills, ground);
  return {
    root,
    update(camera, cloudShift) {
      const panX = camera.x - WORLD_CENTER.x;
      const panY = camera.y - WORLD_CENTER.y;
      sky.position.set(panX * 0.8, panY * 0.8);
      clouds.position.set(panX * 0.65 + cloudShift, panY * 0.65);
      hills.position.set(panX * 0.35, panY * 0.2);
    },
  };
}

function room(): Backdrop {
  const g = new Graphics();
  g.rect(-700, -500, 3400, 1340).fill(0xf0d9b5);
  for (let x = -680; x < 2700; x += 120) g.rect(x, -500, 46, 1340).fill(0xebcfa5);
  g.rect(-700, 800, 3400, 40).fill(0xffffff).stroke(OUTLINE);
  g.rect(-700, 840, 3400, 800).fill(0xb57f50);
  for (const y of [905, 985, 1085, 1210, 1360]) g.rect(-700, y, 3400, 4).fill(0x94643c);
  // Windows and pictures repeat so any stretch of wall has something on it.
  for (const x of [-420, 700, 1820]) {
    g.roundRect(x, 260, 260, 300, 10).fill(0x9ad3f2).stroke({ ...OUTLINE, width: 7 });
    g.ellipse(x + 80, 380, 46, 18).ellipse(x + 110, 366, 34, 22).fill(0xffffff);
    g.rect(x + 126, 260, 8, 300).rect(x, 406, 260, 8).fill(0xffffff);
    g.roundRect(x - 16, 556, 292, 24, 6).fill(0xffffff).stroke(OUTLINE);
  }
  for (const x of [120, 1230, 2300]) {
    g.rect(x, 300, 170, 130).fill(0xfff7e6).stroke({ width: 10, color: 0x8a5a34 });
    g.circle(x + 60, 360, 24).fill(0xe8543f).circle(x + 112, 384, 30).fill(0x4f9a57);
    g.moveTo(x + 40, 640).lineTo(x + 130, 640).lineTo(x + 116, 800).lineTo(x + 54, 800).closePath().fill(0xd9764a).stroke(OUTLINE);
    g.ellipse(x + 85, 590, 34, 62).ellipse(x + 40, 610, 24, 46).ellipse(x + 130, 610, 24, 46).fill(0x5fa565).stroke(OUTLINE);
  }
  g.ellipse(960, 965, 620, 75).fill(0xc65b4b).ellipse(960, 965, 560, 60).fill(0xdc8068);
  const root = new Container();
  root.addChild(g);
  return { root };
}

/** Nothing but sky and ground, for a place built from things. */
export function plainBackdrop(sky: string, ground: string): Backdrop {
  const root = new Container();
  // The ground begins a little above the feet, so that people stand on it rather than at its edge.
  root.addChild(new Graphics().rect(-1300, -900, 4600, 3000).fill(sky).rect(-1300, GROUND - 60, 4600, 1300).fill(ground));
  return { root };
}

export function makeBackdrop(name: BackgroundName): Backdrop {
  if (name === 'room') return room();
  return street(name === 'night' ? NIGHT : DAY);
}
