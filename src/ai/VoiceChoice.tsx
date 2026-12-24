import { useMemo } from 'react';
import { setSounds, setVoice } from '../document/edit';
import type { AiChoice, Project, Speaker } from '../document/schema';
import { Toggle } from '../editor/fields';
import type { OpenProject } from '../projectStore';
import { choiceFor } from './choices';
import { ModelPicker } from './ModelPicker';
import { useModels } from './store';
import { speakersOf } from '../elements';
import { Hear, Hearing } from './VoicePicker';
import type { AiState } from './types';
import { type Gender, GENDERS, suggestVoices, voiceFacts, type VoiceIdea } from './voices';

/** A fitting voice for each speaker, among those of the cartoon's voice model. */
export function useVoiceIdeas(project: Project): Map<string, VoiceIdea> {
  const { connection, model } = choiceFor(project, 'voice');
  const { value: models } = useModels(connection, 'speech');
  const voices = models?.find((m) => m.id === model)?.voices;
  return useMemo(() => suggestVoices(speakersOf(project), voices ?? [], project.activeLanguage), [project, voices]);
}

/** A character or narrator speaks with a voice of their own, or with the one chosen for the voice job. */
export function VoiceChoice({ open, project, speaker, ai }: { open: OpenProject; project: Project; speaker: Speaker; ai: AiState }) {
  const { id, voice, sounds = {} } = speaker;
  const set = (next: AiChoice | undefined) => open.update((p) => setVoice(p, id, next));
  const usual = choiceFor(project, 'voice');
  const idea = useVoiceIdeas(project).get(id);
  const best: AiChoice | undefined = idea && { connection: usual.connection, model: usual.model, voice: idea.voice.id };
  const has = voice ?? usual;
  const uses = !!best && has.connection === best.connection && has.model === best.model && has.voice === best.voice;
  return (
    <Hearing>
      <div className="sounds">
        <select aria-label={`Should ${speaker.name || 'this one'} sound female or male`} value={sounds.gender ?? ''} onChange={(e) => open.update((p) => setSounds(p, id, { ...sounds, gender: (e.target.value || undefined) as Gender | undefined }))}>
          <option value="">Any voice</option>
          {Object.entries(GENDERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <input type="text" aria-label={`How ${speaker.name || 'this one'} should sound`} placeholder="Warm, calm…" maxLength={80} value={sounds.tone ?? ''} onChange={(e) => open.update((p) => setSounds(p, id, { ...sounds, tone: e.target.value }), `sounds/${id}`)} />
      </div>
      {best && !uses && (
        <div className="idea">
          <Hear ai={ai} choice={best} language={project.activeLanguage} />
          <span><small>Suggested</small><b>{idea!.voice.name ?? idea!.voice.id}</b><small>{voiceFacts(idea!.voice)}</small><small>{idea!.why}</small></span>
          <button onClick={() => set(best)}>Use it</button>
        </div>
      )}
      <div className="usual-voice">
        <Toggle label="Same as the cartoon's voice" value={!voice} onChange={(same) => set(same ? undefined : usual)} />
        {!voice && <Hear ai={ai} choice={usual} language={project.activeLanguage} />}
      </div>
      {voice && <ModelPicker ai={ai} job="voice" value={voice} language={project.activeLanguage} idea={best && voice.connection === best.connection && voice.model === best.model ? best.voice : undefined} onChange={set} />}
    </Hearing>
  );
}
