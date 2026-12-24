import { MakeButton } from '../ai/Making';
import type { Item as Asked } from '../ai/work';
import type { Project } from '../document/schema';
import { linesToVoice } from '../document/takes';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import type { Item } from './rows';

/** Narrower lines have no room for a button. Their settings have one too. */
const ROOM_FOR_BUTTON = 54;

/** Dashes around the lines that have no voice yet, each with a button to make it. */
export function Unvoiced({ open, project, items, zoom, laneHeight }: { open: OpenProject; project: Project; items: Item[]; zoom: number; laneHeight: number }) {
  const waiting = new Set(linesToVoice(project).map(({ clip }) => clip.id));
  return items.filter(({ placed }) => waiting.has(placed.clip.id)).map(({ placed: { clip, start, end }, scene, lane }) => {
    const item: Asked = { kind: 'voice', sceneId: scene.scene.id, clipId: clip.id };
    const width = Math.max(8, (Math.min(end, scene.duration) - start) * zoom - 1);
    return (
      <span key={`${scene.scene.id}/${clip.id}`} className="unvoiced" style={{ left: (scene.start + start) * zoom, top: lane * laneHeight + 2, width }}>
        {width >= ROOM_FOR_BUTTON && <MakeButton open={open} project={project} item={item} title="Make this voice"><Icon name="ai" /></MakeButton>}
      </span>
    );
  });
}
