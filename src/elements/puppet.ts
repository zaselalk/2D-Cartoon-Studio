import { Container, Graphics } from 'pixi.js';
import type { Look, MouthShape } from '../document/schema';
import { HIP_HEIGHT, HIP_SPREAD, SHIN, THIGH, type ArmPose, type CharacterPose, type LegPose } from './character';
import { GROUND } from './world';

export const OUTLINE = { width: 5, color: 0x2b2233 };
const BODY_WIDTH = { slim: 86, average: 100, stocky: 126 };
const LIMB_WIDTH = { slim: 0.88, average: 1, stocky: 1.15 };

/** The same colour in shadow, for limbs on the far side. */
function shade(color: string, amount = 0.76): number {
  const n = parseInt(color.slice(1), 16);
  const part = (shift: number) => Math.round(((n >> shift) & 255) * amount) << shift;
  return part(16) | part(8) | part(0);
}

interface Limb { root: Container; lower: Container; end: Container }

/** Upper and lower segment hanging down from a joint, with a hand or foot at the end. */
function makeLimb(len1: number, len2: number, w: number, c1: number | string, c2: number | string, end: Graphics): Limb {
  const root = new Container();
  const lower = new Container({ y: len1 });
  const endHolder = new Container({ y: len2 });
  endHolder.addChild(end);
  const segment = (len: number, color: number | string) =>
    new Graphics().roundRect(-w / 2, -w / 2, w, len + w, w / 2).fill(color).stroke(OUTLINE);
  lower.addChild(endHolder, segment(len2, c2));
  root.addChild(lower, segment(len1, c1));
  return { root, lower, end: endHolder };
}

const setLimb = (limb: Limb, upper: number, lower: number, end = 0) => {
  limb.root.rotation = upper;
  limb.lower.rotation = lower;
  limb.end.rotation = end;
};
const setLeg = (limb: Limb, p: LegPose) => setLimb(limb, p.thigh, p.shin, p.foot);
const setArm = (limb: Limb, p: ArmPose) => setLimb(limb, p.upper, p.fore);

/** Hair in head space, split into the part behind the head and the part over it. */
function makeHair(look: Look): { back: Graphics; front: Graphics } {
  const back = new Graphics();
  const front = new Graphics();
  const fringe = () => front
    .moveTo(-66, -72).quadraticCurveTo(-84, -158, 0, -156).quadraticCurveTo(74, -154, 62, -100)
    .quadraticCurveTo(20, -124, -14, -112).quadraticCurveTo(-34, -106, -40, -84)
    .closePath().fill(look.hair).stroke(OUTLINE);
  switch (look.hairStyle) {
    case 'short':
      fringe();
      break;
    case 'long':
      back.roundRect(-78, -130, 92, 158, 36).fill(look.hair).stroke(OUTLINE);
      fringe();
      break;
    case 'bun':
      back.circle(-40, -158, 32).fill(look.hair).stroke(OUTLINE);
      fringe();
      break;
    case 'curly':
      for (const [x, y, r] of [[-62, -80, 24], [-66, -112, 26], [-44, -144, 28], [-8, -158, 28], [30, -148, 26], [54, -120, 20]]) {
        front.circle(x, y, r).fill(look.hair).stroke(OUTLINE);
      }
      // Hides the outlines between curls.
      front.poly([-58, -84, -62, -112, -42, -140, -8, -152, 28, -142, 48, -118, 10, -118, -30, -104]).fill(look.hair);
      break;
    case 'bald':
      break;
  }
  return { back, front };
}

/** Width, height, and what shows inside, for each lip-sync shape. */
const MOUTHS: Record<Exclude<MouthShape, 'X'>, { w: number; h: number; teeth?: boolean; tongue?: boolean }> = {
  A: { w: 24, h: 0 },
  B: { w: 26, h: 8, teeth: true },
  C: { w: 26, h: 17, tongue: true },
  D: { w: 30, h: 28, teeth: true, tongue: true },
  E: { w: 21, h: 20, tongue: true },
  F: { w: 13, h: 13 },
  G: { w: 24, h: 9, teeth: true },
  H: { w: 25, h: 19, teeth: true, tongue: true },
};

function drawMouth(g: Graphics, shape: MouthShape, smile: number): void {
  g.clear();
  if (shape === 'X') {
    // Corners rise and the middle drops for a smile; the reverse for a frown.
    g.moveTo(-17, -5 * smile).quadraticCurveTo(2, 14 * smile, 19, -7 * smile).stroke({ ...OUTLINE, cap: 'round' });
    return;
  }
  const { w, h, teeth, tongue } = MOUTHS[shape];
  if (h === 0) {
    g.moveTo(-w / 2, 0).quadraticCurveTo(0, 5 * smile, w / 2, 0).stroke({ ...OUTLINE, cap: 'round' });
    return;
  }
  const r = Math.min(w, h) / 2;
  g.roundRect(-w / 2, -h / 2, w, h, r).fill(0x6b1f2a);
  if (tongue) g.ellipse(0, h / 2 - h * 0.18, w * 0.3, h * 0.2).fill(0xe0736f);
  if (teeth) g.roundRect(-w / 2 + 3, -h / 2 + 1, w - 6, Math.max(4, h * 0.25), 2).fill(0xffffff);
  g.roundRect(-w / 2, -h / 2, w, h, r).stroke({ ...OUTLINE, width: 4 });
}

/** A jointed character built from a Look. */
export class Puppet {
  readonly root = new Container({ y: GROUND });
  /** Everything but the shadow. */
  get body() { return this.hips; }
  private readonly shadow = new Graphics().ellipse(0, 6, 105, 15).fill({ color: 0x1d2030, alpha: 0.25 });
  private readonly hips = new Container();
  private readonly torso = new Container();
  private readonly head = new Container({ y: -170 });
  private readonly mouth = new Graphics({ position: { x: 32, y: -48 } });
  private readonly eyes: Container[];
  private readonly brows: Graphics[];
  private readonly nearLeg: Limb;
  private readonly farLeg: Limb;
  private readonly nearArm: Limb;
  private readonly farArm: Limb;
  private mouthKey = '';

  constructor(look: Look) {
    const k = LIMB_WIDTH[look.build];
    const w = BODY_WIDTH[look.build];
    const shoe = () => new Graphics().roundRect(-18, -12, 62, 27, 12).fill(look.shoes).stroke(OUTLINE);
    const hand = () => new Graphics().circle(0, 10, 17).fill(look.skin).stroke(OUTLINE);

    this.farLeg = makeLimb(THIGH, SHIN, 36 * k, shade(look.bottom), shade(look.bottom), shoe());
    this.nearLeg = makeLimb(THIGH, SHIN, 38 * k, look.bottom, look.bottom, shoe());
    this.farLeg.root.x = HIP_SPREAD;
    this.nearLeg.root.x = -HIP_SPREAD;
    this.farArm = makeLimb(68, 62, 26 * k, shade(look.top), look.skin, hand());
    this.nearArm = makeLimb(68, 62, 28 * k, look.top, look.skin, hand());
    this.farArm.root.position.set(w / 2 - 26, -132);
    this.nearArm.root.position.set(-w / 2 + 30, -132);
    const body = new Graphics().roundRect(-w / 2, -160, w, 178, 38).fill(look.top).stroke(OUTLINE);

    const face = new Graphics()
      .roundRect(-14, -26, 28, 40, 10).fill(look.skin).stroke(OUTLINE)
      .circle(0, -78, 66).fill(look.skin).stroke(OUTLINE);
    const ear = new Graphics().circle(-34, -70, 13).fill(look.skin).stroke(OUTLINE);
    const beard = new Graphics();
    if (look.beard) {
      beard.moveTo(-36, -62).quadraticCurveTo(-30, 2, 22, -8).quadraticCurveTo(64, -18, 64, -62)
        .quadraticCurveTo(30, -74, 6, -62).quadraticCurveTo(-14, -56, -36, -62).closePath()
        .fill(look.hair).stroke(OUTLINE);
    }
    this.eyes = [14, 46].map((x) => {
      const eye = new Container({ x, y: -82 });
      eye.addChild(new Graphics().ellipse(0, 0, 8, 13).fill(0x2b2233).circle(3, -5, 3).fill(0xffffff));
      return eye;
    });
    this.brows = [14, 46].map((x) =>
      new Graphics({ position: { x, y: -106 } }).moveTo(-10, 0).lineTo(10, 0).stroke({ ...OUTLINE, cap: 'round' }));
    const glasses = new Graphics();
    if (look.glasses) {
      glasses.circle(13, -82, 17).circle(49, -82, 17).fill({ color: 0xffffff, alpha: 0.18 }).stroke({ ...OUTLINE, width: 4 })
        .moveTo(-4, -84).lineTo(-32, -78).stroke({ ...OUTLINE, width: 4 });
    }
    const hair = makeHair(look);

    this.head.addChild(face, beard, hair.front, ear, this.mouth, ...this.eyes, glasses, ...this.brows);
    const headBack = new Container();
    headBack.addChild(hair.back);
    this.head.addChildAt(headBack, 0);
    this.torso.addChild(this.farArm.root, body, this.head, this.nearArm.root);
    this.hips.addChild(this.farLeg.root, this.nearLeg.root, this.torso);
    this.root.addChild(this.shadow, this.hips);
  }

  apply(p: CharacterPose): void {
    this.root.x = p.x;
    this.root.scale.set(p.scale * p.facing, p.scale);
    this.shadow.scale.set(1 / (1 + p.air / 250));
    this.hips.y = -HIP_HEIGHT + p.bob - p.air / p.scale;
    this.torso.rotation = p.lean;
    this.head.rotation = p.head;
    setLeg(this.nearLeg, p.nearLeg);
    setLeg(this.farLeg, p.farLeg);
    setArm(this.nearArm, p.nearArm);
    setArm(this.farArm, p.farArm);

    for (const eye of this.eyes) eye.scale.set(Math.max(1, p.face.eyeOpen), p.face.eyeOpen);
    this.brows.forEach((brow, i) => {
      brow.y = -106 - p.face.browLift;
      // The two brows mirror each other around the nose.
      brow.rotation = p.face.browTilt * (i === 0 ? 1 : -1);
    });
    const smile = Math.round(p.face.smile * 50) / 50;
    const key = `${p.face.mouth}${smile}`;
    if (key !== this.mouthKey) {
      drawMouth(this.mouth, p.face.mouth, smile);
      this.mouthKey = key;
    }
  }
}
