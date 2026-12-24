/** Draws shapes with Pixi, for the preview and the exported video. `DrawingView.tsx` does the same for the page. */
import { Graphics, GraphicsPath } from 'pixi.js';
import { colorOf, type Drawing } from '../document/drawing';
import { areasOf, readPath, type Segment } from '../document/path';

/** Length of the longer side it is built at. Curves are turned into lines at this size, so a small one would show corners. */
const BUILT = 1200;

/** Built with its top left corner at 0, 0. `stretch` makes it wider without squeezing its outlines or round shapes. */
export function buildDrawing(drawing: Drawing, stretch = 1): { body: Graphics; width: number; height: number } {
  const { view, shapes } = drawing;
  const k = BUILT / Math.max(view.width, view.height);
  const x = (v: number) => (v - view.x) * k * stretch;
  const y = (v: number) => (v - view.y) * k;
  const trace = (segments: Segment[]) => {
    const path = new GraphicsPath();
    for (const segment of segments) {
      switch (segment[0]) {
        case 'M': path.moveTo(x(segment[1]), y(segment[2])); break;
        case 'L': path.lineTo(x(segment[1]), y(segment[2])); break;
        case 'C': path.bezierCurveTo(x(segment[1]), y(segment[2]), x(segment[3]), y(segment[4]), x(segment[5]), y(segment[6])); break;
        case 'Z': path.closePath(); break;
      }
    }
    return path;
  };
  const body = new Graphics();
  for (const s of shapes) {
    switch (s.type) {
      case 'path': {
        const path = readPath(s.d);
        if (s.fill) {
          for (const { outline, holes } of areasOf(path)) {
            body.path(trace(outline)).fill(colorOf(drawing, s.fill));
            // All at once, because a second cut would also go through the shape before this one.
            if (holes.length) body.path(trace(holes)).cut();
          }
        }
        if (!s.stroke || s.strokeWidth === 0) continue;
        body.path(trace(path));
        break;
      }
      case 'circle': body.circle(x(s.cx), y(s.cy), s.r * k); break;
      case 'ellipse': body.ellipse(x(s.cx), y(s.cy), s.rx * k * stretch, s.ry * k); break;
      case 'rect': {
        const corner = Math.min(s.corner, (s.width * stretch) / 2, s.height / 2) * k;
        if (corner > 0) body.roundRect(x(s.x), y(s.y), s.width * k * stretch, s.height * k, corner);
        else body.rect(x(s.x), y(s.y), s.width * k * stretch, s.height * k);
        break;
      }
      case 'polygon': body.poly(s.points.map((v, i) => (i % 2 ? y(v) : x(v))), true); break;
    }
    if (s.fill && s.type !== 'path') body.fill(colorOf(drawing, s.fill));
    if (s.stroke && s.strokeWidth > 0) body.stroke({ width: s.strokeWidth * k, color: colorOf(drawing, s.stroke), join: 'round', cap: 'round' });
  }
  return { body, width: view.width * k * stretch, height: view.height * k };
}
