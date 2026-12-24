/** A character who looks at us. Everything is the same on both sides, and only standing is possible. */
import { Container, Graphics } from 'pixi.js';
import { type Parts, sleeveColor } from '../document/parts';
import type { Look } from '../document/schema';
import { BODY, BODY_WIDTH, BROW_Y, EYE_Y, FACE, FRONT, LIMB_WIDTH, LOWER_ARM, NECK_Y, SHOULDER, UPPER_ARM } from './body';
import { type ArmPose, type CharacterPose, HIP_HEIGHT, SHIN, THIGH } from './character';
import { buildPart, drawMouth, hairUnder, type Limb, makeLimb, OUTLINE, setLimb } from './limbs';
import { clamp, lerp } from './world';

function makeHair(look: Look): { back: Graphics; front: Graphics } {
  const back = new Graphics();
  const front = new Graphics();
  const fringe = () => front
    .moveTo(-66, -68).quadraticCurveTo(-86, -158, 0, -157).quadraticCurveTo(86, -158, 66, -68)
    .quadraticCurveTo(58, -102, 34, -112).quadraticCurveTo(4, -124, -22, -106).quadraticCurveTo(-50, -98, -66, -68)
    .closePath().fill(look.hair).stroke(OUTLINE);
  switch (look.hairStyle) {
    case 'short':
      fringe();
      break;
    case 'long':
      back.roundRect(-84, -132, 168, 160, 44).fill(look.hair).stroke(OUTLINE);
      fringe();
      break;
    case 'bun':
      back.circle(0, -168, 32).fill(look.hair).stroke(OUTLINE);
      fringe();
      break;
    case 'curly':
      for (const [x, y, r] of [[-64, -82, 22], [64, -82, 22], [-62, -113, 25], [62, -113, 25], [-38, -143, 27], [38, -143, 27], [0, -157, 28]]) {
        front.circle(x, y, r).fill(look.hair).stroke(OUTLINE);
      }
      // Hides the outlines between curls.
      front.poly([-62, -86, -60, -114, -38, -140, 0, -152, 38, -140, 60, -114, 62, -86, 44, -106, 0, -118, -44, -106]).fill(look.hair);
      break;
    case 'bald':
      break;
  }
  return { back, front };
}

/** How far the face moves over the head as it nods and turns, which is what makes the head look round. */
const NOD = 9;
const TURN = 15;

export class FrontView {
  /** Turns about the hips, like the body seen from the side. */
  readonly root = new Container();
  private readonly torso = new Container();
  private readonly head = new Container({ y: NECK_Y });
  private readonly face = new Container();
  private readonly mouth = new Graphics({ position: { ...FRONT.mouth } });
  private readonly eyes: Container[];
  private readonly brows: Graphics[];
  private readonly legs: Limb[];
  private readonly left: Limb;
  private readonly right: Limb;
  private readonly hair: Container;
  private mouthKey = '';

  constructor(look: Look, parts: Parts) {
    const k = LIMB_WIDTH[look.build];
    const w = BODY_WIDTH[look.build];
    this.legs = [-1, 1].map((side) => {
      const leg = makeLimb(THIGH, SHIN, 38 * k, look.bottom, look.bottom, new Graphics().roundRect(-24 * k, -12, 48 * k, 12 + 19 * k, 13).fill(look.shoes).stroke(OUTLINE));
      leg.root.x = side * w * 0.23;
      // The toes point at us, in front of the trousers.
      leg.lower.addChild(leg.end);
      return leg;
    });
    const { length: sleeves } = parts.top?.sleeves ?? { length: 'short' };
    const cloth = parts.top ? sleeveColor(parts.top, look) : look.top;
    const arm = (side: number) => {
      const limb = makeLimb(UPPER_ARM, LOWER_ARM, 28 * k, sleeves === 'none' ? look.skin : cloth, sleeves === 'long' ? cloth : look.skin, new Graphics().circle(0, 10, 17).fill(look.skin).stroke(OUTLINE));
      limb.root.position.set(side * (w / 2 - 6), SHOULDER.y + 2);
      return limb;
    };
    [this.left, this.right] = [arm(-1), arm(1)];

    const body = new Container();
    body.addChild(new Graphics().roundRect(-w / 2, BODY.top, w, BODY.height, BODY.corner).fill(parts.top ? look.skin : look.top).stroke(OUTLINE));
    if (parts.top?.front) body.addChild(buildPart('top', parts.top.front, look, w / BODY_WIDTH.average).front);

    const ears = new Graphics();
    for (const side of [-1, 1]) ears.circle(side * FRONT.ear.x, FRONT.ear.y, FRONT.ear.r).fill(look.skin).stroke(OUTLINE);
    const head = new Graphics()
      .roundRect(-14, -26, 28, 40, 10).fill(look.skin).stroke(OUTLINE)
      .circle(0, FACE.y, FACE.r).fill(look.skin).stroke(OUTLINE);
    const beard = new Graphics();
    if (look.beard) {
      beard.moveTo(-64, -68).quadraticCurveTo(-60, 6, 0, 6).quadraticCurveTo(60, 6, 64, -68)
        .quadraticCurveTo(44, -56, 26, -64).quadraticCurveTo(0, -72, -26, -64).quadraticCurveTo(-44, -56, -64, -68).closePath()
        .fill(look.hair).stroke(OUTLINE);
    }
    this.eyes = FRONT.eyes.map((x) => {
      const eye = new Container({ x, y: EYE_Y });
      eye.addChild(new Graphics().ellipse(0, 0, 8, 13).fill(0x2b2233).circle(3, -5, 3).fill(0xffffff));
      return eye;
    });
    this.brows = FRONT.eyes.map((x) =>
      new Graphics({ position: { x, y: BROW_Y } }).moveTo(-10, 0).lineTo(10, 0).stroke({ ...OUTLINE, cap: 'round' }));
    const glasses = new Graphics();
    if (look.glasses) {
      const [l, r] = FRONT.eyes;
      glasses.circle(l, EYE_Y, 18).circle(r, EYE_Y, 18).fill({ color: 0xffffff, alpha: 0.18 }).stroke({ ...OUTLINE, width: 4 })
        .moveTo(l + 18, EYE_Y - 2).lineTo(r - 18, EYE_Y - 2).moveTo(l - 18, EYE_Y - 2).lineTo(-62, EYE_Y + 4).moveTo(r + 18, EYE_Y - 2).lineTo(62, EYE_Y + 4).stroke({ ...OUTLINE, width: 4 });
    }
    const [hairBack, hairFront] = hairUnder(parts.hair?.front ? buildPart('hair', parts.hair.front, look) : makeHair(look), parts.hat?.front?.hides);
    const hat = parts.hat?.front && buildPart('hat', parts.hat.front, look);
    this.hair = hairFront;
    this.face.addChild(this.mouth, ...this.eyes, glasses, ...this.brows);
    this.head.addChild(hairBack, ...(hat ? [hat.back] : []), ears, head, beard, hairFront, this.face, ...(hat ? [hat.front] : []));
    this.torso.addChild(body, this.head, this.left.root, this.right.root);
    this.root.addChild(...this.legs.map((l) => l.root), this.torso);
  }

  apply(p: CharacterPose): void {
    this.root.y = -HIP_HEIGHT + p.bob - p.air / p.scale;
    this.torso.rotation = p.lean / 2;
    const { nod, shake, steps = [0, 0] } = p.front!;
    this.head.rotation = p.head;
    this.face.position.set(shake * TURN, nod * NOD);
    this.hair.position.set(shake * TURN * 0.3, nod * NOD * 0.2);
    // Knees bend towards us, which only makes the legs look shorter.
    const drop = THIGH + SHIN - (HIP_HEIGHT - p.bob - 14);
    this.legs.forEach((leg, i) => { leg.lower.y = THIGH - Math.max(0, drop) - steps[i]; });
    // Hands point towards the middle of the picture, like someone seen from the side would.
    const [near, far] = p.facing === 1 ? [this.left, this.right] : [this.right, this.left];
    this.setArm(near, p.nearArm, -1, p.facing);
    this.setArm(far, p.farArm, 1, p.facing);

    for (const eye of this.eyes) eye.scale.set(Math.max(1, p.face.eyeOpen), p.face.eyeOpen);
    this.brows.forEach((brow, i) => {
      brow.y = BROW_Y - p.face.browLift;
      brow.rotation = p.face.browTilt * (i === 0 ? 1 : -1);
    });
    const smile = Math.round(p.face.smile * 50) / 50;
    const key = `${p.face.mouth}${smile}`;
    if (key !== this.mouthKey) {
      drawMouth(this.mouth, p.face.mouth, smile, true);
      this.mouthKey = key;
    }
  }

  /** Angles are meant for the side view, where both arms bend forwards. Hanging down, each bends towards the body here. */
  private setArm(limb: Limb, { upper, fore }: ArmPose, side: -1 | 1, mirrored: -1 | 1): void {
    const raised = clamp((Math.abs(upper) - 0.08) / 0.25, 0, 1);
    setLimb(limb, mirrored * (upper - side * 0.12 * (1 - raised)), mirrored * lerp(side * Math.abs(fore), fore, raised));
  }
}
