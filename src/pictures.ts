/** Small still pictures of projects, for the start screen and the scene list. */
import { loadProject, type ProjectSummary } from './api';
import { layoutProject } from './document/layout';
import type { Project } from './document/schema';
import { DESIGN_SHORT_SIDE, formatOf } from './project';
import { Stage } from './stage';

const SHORT_SIDE = 240;

export function smallStage(shape: Project['shape']): Promise<Stage> {
  const full = formatOf({ shape, resolution: 1080 });
  const scale = SHORT_SIDE / DESIGN_SHORT_SIDE;
  return Stage.create({ ...full, width: Math.round(full.width * scale), height: Math.round(full.height * scale), scale });
}

export const snapshot = (stage: Stage, time: number): string => {
  stage.render(time);
  return stage.canvas.toDataURL('image/jpeg', 0.85);
};

const posters = new Map<string, string>();
const posterKey = (p: ProjectSummary) => `${p.id}@${p.updatedAt}`;
export const knownPoster = (p: ProjectSummary) => posters.get(posterKey(p));

/** Draws the posters not drawn yet, one at a time, calling back after each. */
export async function drawPosters(projects: ProjectSummary[], onDrawn: () => void, signal: AbortSignal): Promise<void> {
  const stages = new Map<Project['shape'], Stage>();
  try {
    for (const summary of projects) {
      if (signal.aborted) return;
      if (posters.has(posterKey(summary))) continue;
      try {
        const project = await loadProject(summary.id);
        const stage = stages.get(project.shape) ?? await smallStage(project.shape);
        stages.set(project.shape, stage);
        await stage.setProject(project);
        const [first] = layoutProject(project).scenes;
        posters.set(posterKey(summary), snapshot(stage, first.duration * 0.6));
        onDrawn();
      } catch {
        // A missing poster is no reason to hide the project or the ones after it.
      }
    }
  } finally {
    for (const stage of stages.values()) stage.destroy();
  }
}
