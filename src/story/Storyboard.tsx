import { useEffect, useState } from 'react';
import { Asking, Who } from '../ai/Asking';
import { WithModel } from '../ai/ChooseModel';
import { addMissing, makeStoryboard, showLines } from '../ai/work';
import { layoutProject, sceneAt } from '../document/layout';
import type { Project, Scene } from '../document/schema';
import { bareLines, unseenItems } from '../document/storyboard';
import { allLines, artToMake, isMade } from '../document/takes';
import { Field } from '../editor/fields';
import { clipLabel, SHOT_LABELS, silenceNote } from '../editor/labels';
import { Preview } from '../editor/Preview';
import { findElement, KINDS, nameOf } from '../elements';
import { evaluate } from '../evaluate';
import { Icon } from '../Icon';
import { smallStage, snapshot } from '../pictures';
import { Player, usePlayer } from '../player';
import { formatOf } from '../project';
import type { Stage } from '../stage';
import { plural, type StepProps } from './parts';
import { FindThings } from './Script';

interface Moment { id: string; time: number }

/** A small picture of the cartoon at each moment, redrawn shortly after a change. */
function useFrames(project: Project, moments: Moment[]): Record<string, string> {
  const [frames, setFrames] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage | null>(null);
  const { shape } = project;
  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    smallStage(shape).then((created) => {
      if (cancelled) return created.destroy();
      made = created;
      setStage(created);
    }, () => {});
    return () => { cancelled = true; made?.destroy(); setStage(null); };
  }, [shape]);
  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        await stage.setProject(project);
        if (!cancelled) setFrames(Object.fromEntries(moments.map(({ id, time }) => [id, snapshot(stage, time)])));
      } catch {
        // The words still tell the story without pictures.
      }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
    // The moments are worked out from the project.
  }, [stage, project]);
  return frames;
}

interface Seen { id: string; /** Still a labelled box, because it has not been made. */ waiting: boolean }

/** What is really in the picture at a moment. A picture over everything hides the rest. */
function seenAt(project: Project, t: number): { things: Seen[]; covered: boolean } {
  const { elements } = evaluate(project, t);
  const covered = elements.some((e) => e.layer === 'overAll' && !('alpha' in e && e.alpha < 0.5));
  const ids = new Set(elements.filter((e) => !covered || e.layer === 'overAll' || e.layer === 'words').map((e) => ('elementId' in e ? e.elementId : e.id)));
  return { covered, things: [...ids].map((id) => { const e = findElement(project, id); return { id, waiting: (e?.kind === 'thing' || e?.kind === 'picture') && !isMade(e) }; }) };
}

/** What will be painted where a ready-made background is shown for now. */
function placeAhead(project: Project, scene: Scene): string | undefined {
  const place = findElement(project, scene.placeId);
  return place?.kind === 'place' && place.base.kind !== 'image' && place.about?.trim() ? place.about.trim() : undefined;
}

/** The cheap check before anything is painted or spoken. */
export function Storyboard({ open, project, ai, onDone }: StepProps & { onDone: () => void }) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [player] = useState(() => new Player(project, (e) => setProblem(e instanceof Error ? e.message : String(e))));
  useEffect(() => {
    const stop = open.subscribe(() => player.setProject(open.getState().project));
    return () => { stop(); player.dispose(); };
  }, [open, player]);

  const layout = layoutProject(project);
  const { scenes, duration } = layout;
  const bare = new Set(bareLines(project).map((c) => c.id));
  const panels = scenes.map(({ scene, start, clips, duration: length }) => {
    const spoken = clips.flatMap((placed) => {
      const { clip } = placed;
      if (clip.type !== 'dialogue') return [];
      // What happens around the line, in a few words.
      const during = clips.flatMap(({ clip: c, start: s }) => {
        if (c.type === 'dialogue' || c.type === 'sound' || s < placed.start - 0.05 || s >= placed.end) return [];
        if (c.type === 'camera') return [`${SHOT_LABELS[c.shot]} shot${c.target ? ` of ${nameOf(project, c.target)}` : ''}`];
        return [`${nameOf(project, c.elementId)}: ${clipLabel(project, c).toLowerCase()}`];
      });
      const time = start + placed.start + Math.min(0.9, placed.duration / 2);
      return [{ id: `${scene.id}/${clip.id}`, who: nameOf(project, clip.elementId), text: clip.versions[project.activeLanguage]?.text ?? '', time, from: start + placed.start, during, sees: clip.sees ?? '', bare: bare.has(clip.id), seen: seenAt(project, time) }];
    });
    const time = start + Math.min(1, length / 2);
    return {
      scene,
      ahead: placeAhead(project, scene),
      cards: spoken.length ? spoken : [{ id: `${scene.id}/quiet`, who: 'Nobody speaks', text: '', time, from: start, during: [] as string[], sees: '', bare: false, seen: seenAt(project, time) }],
    };
  });
  const frames = useFrames(project, panels.flatMap((p) => p.cards));
  const { width, height } = formatOf(project);
  const here = usePlayer(player, () => sceneAt(layout, player.getTime()).scene.id);
  const ahead = panels.find((p) => p.scene.id === here)?.ahead;
  const unseen = unseenItems(project);
  const waiting = artToMake(project).some((e) => !isMade(e));
  const fresh = !allLines(project).some((l) => l.clip.versions[project.activeLanguage]?.take) && !artToMake(project).some(isMade) && panels.every((p) => p.ahead || !findElement(project, p.scene.placeId)?.about);
  return (
    <div className="step board-step">
      <div className="board-main">
        <h1>Check the storyboard</h1>
        <p className="lead">Check who and what is on screen, the order, the shots and the timing. {fresh ? 'Nothing has been painted or spoken yet, so changes are still cheap.' : 'Planning again keeps the voices and art that still fit.'}</p>
        <p className="note">
          {duration.toFixed(0)} seconds in {plural(scenes.length, 'scene')}. Choose a picture to watch from there. {silenceNote(project)}{waiting && ' White boxes with a name stand in for things and pictures that are made in the next step.'}
        </p>
        {project.story?.script && !project.story.script.items && <section className="missing"><FindThings open={open} project={project} ai={ai} /></section>}
        {unseen.length > 0 && (
          <section className="missing">
            <h2>Missing from the picture</h2>
            <p className="note">The script mentions these, but no scene shows them.</p>
            <ul>{unseen.map((x) => <li key={x.id}><Icon name={KINDS[x.kind].icon} /><b>{x.name}</b>{x.about && <small>{x.about}</small>}</li>)}</ul>
            <WithModel open={open} project={project} ai={ai} job="director">
              <Asking open={open} task="additions" busy="Finding a place for them…">
                <div className="buttons"><button onClick={() => void addMissing(open, unseen)}><Icon name="ai" />Ask the director to add {unseen.length === 1 ? 'it' : 'them'}</button></div>
                <Who ai={ai} project={project} job="director" />
              </Asking>
            </WithModel>
          </section>
        )}
        {bare.size > 0 && project.story?.script && (
          <section className="missing">
            <h2>Only told, not shown</h2>
            <p className="note">In {plural(bare.size, 'line')} we only see someone talk. Many people watch without sound, so they miss what is said there. The director can add things, pictures, words or movements for {bare.size === 1 ? 'it' : 'them'}.</p>
            <WithModel open={open} project={project} ai={ai} job="director">
              <Asking open={open} task="showing" busy="Looking for something to show…">
                <div className="buttons"><button onClick={() => void showLines(open)}><Icon name="ai" />Ask the director to show {bare.size === 1 ? 'it' : 'them'}</button></div>
                <Who ai={ai} project={project} job="director" />
              </Asking>
            </WithModel>
          </section>
        )}
        {panels.map(({ scene, ahead: toPaint, cards }, i) => (
          <section key={scene.id}>
            <h2>{i + 1}. {scene.title}</h2>
            {toPaint && <p className="stand-in"><em>Stand-in</em><span>This background is only for now. To be painted: {toPaint}</span></p>}
            <ol className="frames">
              {cards.map(({ id, who, text, from, during, sees, bare: told, seen }) => (
                <li key={id}>
                  <button onClick={() => player.seek(from)}>
                    <span className="thumb" style={{ aspectRatio: `${width} / ${height}` }}>
                      {frames[id] && <img src={frames[id]} alt="" />}
                      {toPaint && !seen.covered && <em title={`To be painted: ${toPaint}`}>Stand-in background</em>}
                    </span>
                    <span className="about">
                      <b>{who}</b>
                      {text && <span dir="auto">{text}</span>}
                      {seen.things.length > 0 && (
                        <span className="seen">
                          {seen.things.map((x) => {
                            const e = findElement(project, x.id);
                            return e && <span key={x.id} title={x.waiting ? 'Not made yet' : undefined}><Icon name={KINDS[e.kind].icon} />{e.name || 'No name'}</span>;
                          })}
                        </span>
                      )}
                      {sees && !told && <small>We see: {sees}</small>}
                      {told && <small className="told-only"><Icon name="hide" />Only told, not shown</small>}
                      <small>{during.join(', ')}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}
        <Asking open={open} task="storyboard" busy="Planning the scenes again…">
          <form className="ask" onSubmit={(e) => { e.preventDefault(); void makeStoryboard(open, note).then((ok) => { if (ok) setNote(''); }); }}>
            <Field label="Or ask the director to do it differently">
              <input type="text" maxLength={2000} value={note} placeholder="More close-ups, and let them walk in together" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button disabled={!note.trim()}><Icon name="ai" />Plan again</button>
            <Who ai={ai} project={project} job="director" />
          </form>
          <footer>
            <button className="primary" onClick={onDone}>Approve, then make voices and art</button>
            <small>This sends no request. You can still move, add and change everything in the timeline.</small>
          </footer>
        </Asking>
      </div>
      <div className="board-preview">
        <Preview open={open} project={project} player={player} onSelect={() => {}} onProblem={setProblem} quiet />
        {ahead && <p className="stand-in"><em>Stand-in</em><span>To be painted: {ahead}</span></p>}
        {problem && <p className="bad" role="alert">{problem}</p>}
      </div>
    </div>
  );
}
