/** How large a character's parts are and where they join. The puppet is built from these, and AI is told them when it draws hair or clothes. */
export const BODY_WIDTH = { slim: 86, average: 100, stocky: 126 };
export const LIMB_WIDTH = { slim: 0.88, average: 1, stocky: 1.15 };
/** In the space of the torso, which turns about the hips at 0. */
export const BODY = { top: -160, height: 178, corner: 38 };
export const SHOULDER = { y: -132, near: 30, far: 26 };
export const UPPER_ARM = 68;
export const LOWER_ARM = 62;
/** Where the head turns, in the space of the torso. */
export const NECK_Y = -170;
/** In the space of the head. */
export const FACE = { y: -78, r: 66 };
export const EYES = [14, 46];
export const EYE_Y = -82;
export const BROW_Y = -106;
export const MOUTH = { x: 32, y: -48 };
export const EAR = { x: -34, y: -70, r: 13 };
/** The face of someone who looks at us. */
export const FRONT = { eyes: [-22, 22], mouth: { x: 0, y: -45 }, ear: { x: 66, y: -70, r: 13 } };
