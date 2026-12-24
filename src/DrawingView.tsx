import { colorOf, type Drawing, type Shape } from './document/drawing';
import { areasOf, readPath, writePath } from './document/path';

/** A drawing on the page. Every shape is put together from checked numbers, never from text that AI sent. */
export function DrawingView({ drawing, label, className }: { drawing: Drawing; label?: string; className?: string }) {
  const { x, y, width, height } = drawing.view;
  return (
    <svg className={className} viewBox={`${x} ${y} ${width} ${height}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
      {drawing.shapes.map((shape) => <Part key={shape.id} drawing={drawing} shape={shape} />)}
    </svg>
  );
}

function Part({ drawing, shape: s }: { drawing: Drawing; shape: Shape }) {
  const paint = {
    fill: s.fill ? colorOf(drawing, s.fill) : 'none', stroke: s.stroke ? colorOf(drawing, s.stroke) : 'none', strokeWidth: s.strokeWidth,
    strokeLinejoin: 'round', strokeLinecap: 'round',
  } as const;
  switch (s.type) {
    case 'path': {
      const path = readPath(s.d);
      return (
        <g {...paint}>
          {s.fill && areasOf(path).map(({ outline, holes }, i) => <path key={i} d={writePath([...outline, ...holes])} fillRule="evenodd" stroke="none" />)}
          {s.stroke && <path d={writePath(path)} fill="none" />}
        </g>
      );
    }
    case 'circle': return <circle cx={s.cx} cy={s.cy} r={s.r} {...paint} />;
    case 'ellipse': return <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...paint} />;
    case 'rect': return <rect x={s.x} y={s.y} width={s.width} height={s.height} rx={s.corner} {...paint} />;
    case 'polygon': return <polygon points={s.points.join(' ')} {...paint} />;
  }
}
