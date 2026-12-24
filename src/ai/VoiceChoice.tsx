import { setVoice } from '../document/edit';
import type { AiChoice, Project, Speaker } from '../document/schema';
import { Toggle } from '../editor/fields';
import type { OpenProject } from '../projectStore';
import { ModelPicker, TryIt } from './ModelPicker';
import type { AiState } from './types';
import { choiceFor } from './work';

/** A character or narrator speaks with a voice of their own, or with the one chosen for the voice job. */
export function VoiceChoice({ open, project, speaker, ai }: { open: OpenProject; project: Project; speaker: Speaker; ai: AiState }) {
  const { id, voice } = speaker;
  const set = (next: AiChoice | undefined) => open.update((p) => setVoice(p, id, next));
  const sample = `Hello! My name is ${speaker.name.trim() || 'a secret'}.`;
  const usual = choiceFor(project, ai, 'voice');
  return (
    <>
      <Toggle label="Same as the cartoon's voice" value={!voice} onChange={(same) => set(same ? undefined : usual)} />
      {voice
        ? <ModelPicker ai={ai} job="voice" value={voice} sample={sample} onChange={set} />
        : <TryIt ai={ai} job="voice" choice={usual} input={sample} />}
    </>
  );
}
