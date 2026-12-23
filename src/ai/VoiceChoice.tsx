import { updateCharacter } from '../document/edit';
import type { AiChoice, Character, Project } from '../document/schema';
import { Toggle } from '../editor/fields';
import type { OpenProject } from '../projectStore';
import { ModelPicker, TryIt } from './ModelPicker';
import type { AiState } from './types';
import { choiceFor } from './work';

/** A character speaks with a voice of their own, or with the one chosen for the voice job. */
export function VoiceChoice({ open, project, character, ai }: { open: OpenProject; project: Project; character: Character; ai: AiState }) {
  const { id, voice } = character;
  const set = (next: AiChoice | undefined) => open.update((p) => updateCharacter(p, id, ({ voice: _, ...c }) => (next ? { ...c, voice: next } : c)));
  const sample = `Hello! My name is ${character.name.trim() || 'a secret'}.`;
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
