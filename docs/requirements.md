# Requirements

Everything the studio does and everything it is going to do, in one list.

- The [vision](vision.md) says why, and the [roadmap](roadmap.md) says in which order.
- Rules that every feature follows are in the [tech stack](tech-stack.md#rules-for-every-spec).

| Mark | Meaning | Requirements |
| --- | --- | --- |
| ✅ | **Implemented.** It is in the code | 146, in 19 features |
| ⬜ | **To be implemented.** It is planned | 69, in 21 items. Five more, in R1 and R21, are done |

Implemented does not always mean tested. Of the 146, 120 have at least one automatic test, and 26 can only be checked by hand so far. The **Checked by** column says which. A test may cover only part of a requirement, and none of them looks at the screen or runs an export.

## Implemented

| Feature | Folder |
| --- | --- |
| ✅ [F01 Cartoon files](#f01-cartoon-files) | [Requirement](features/01-cartoon-files/requirement.md) · [Plan](features/01-cartoon-files/plan.md) · [Validation](features/01-cartoon-files/validation.md) |
| ✅ [F02 Timeline editor](#f02-timeline-editor) | [Requirement](features/02-timeline-editor/requirement.md) · [Plan](features/02-timeline-editor/plan.md) · [Validation](features/02-timeline-editor/validation.md) |
| ✅ [F03 Preview and playback](#f03-preview-and-playback) | [Requirement](features/03-preview-and-playback/requirement.md) · [Plan](features/03-preview-and-playback/plan.md) · [Validation](features/03-preview-and-playback/validation.md) |
| ✅ [F04 Export](#f04-export) | [Requirement](features/04-export/requirement.md) · [Plan](features/04-export/plan.md) · [Validation](features/04-export/validation.md) |
| ✅ [F05 Elements](#f05-elements) | [Requirement](features/05-elements/requirement.md) · [Plan](features/05-elements/plan.md) · [Validation](features/05-elements/validation.md) |
| ✅ [F06 Characters](#f06-characters) | [Requirement](features/06-characters/requirement.md) · [Plan](features/06-characters/plan.md) · [Validation](features/06-characters/validation.md) |
| ✅ [F07 AI services](#f07-ai-services) | [Requirement](features/07-ai-services/requirement.md) · [Plan](features/07-ai-services/plan.md) · [Validation](features/07-ai-services/validation.md) |
| ✅ [F08 Script and storyboard](#f08-script-and-storyboard) | [Requirement](features/08-script-and-storyboard/requirement.md) · [Plan](features/08-script-and-storyboard/plan.md) · [Validation](features/08-script-and-storyboard/validation.md) |
| ✅ [F09 Facts](#f09-facts) | [Requirement](features/09-facts/requirement.md) · [Plan](features/09-facts/plan.md) · [Validation](features/09-facts/validation.md) |
| ✅ [F10 Voices and lip-sync](#f10-voices-and-lip-sync) | [Requirement](features/10-voices-and-lip-sync/requirement.md) · [Plan](features/10-voices-and-lip-sync/plan.md) · [Validation](features/10-voices-and-lip-sync/validation.md) |
| ✅ [F11 Languages](#f11-languages) | [Requirement](features/11-languages/requirement.md) · [Plan](features/11-languages/plan.md) · [Validation](features/11-languages/validation.md) |
| ✅ [F12 Drawings](#f12-drawings) | [Requirement](features/12-drawings/requirement.md) · [Plan](features/12-drawings/plan.md) · [Validation](features/12-drawings/validation.md) |
| ✅ [F13 Paintings and art guide](#f13-paintings-and-art-guide) | [Requirement](features/13-paintings-and-art-guide/requirement.md) · [Plan](features/13-paintings-and-art-guide/plan.md) · [Validation](features/13-paintings-and-art-guide/validation.md) |
| ✅ [F14 Captions and sound](#f14-captions-and-sound) | [Requirement](features/14-captions-and-sound/requirement.md) · [Plan](features/14-captions-and-sound/plan.md) · [Validation](features/14-captions-and-sound/validation.md) |
| ✅ [F15 Work queue](#f15-work-queue) | [Requirement](features/15-work-queue/requirement.md) · [Plan](features/15-work-queue/plan.md) · [Validation](features/15-work-queue/validation.md) |
| ✅ [F16 Model choice](#f16-model-choice) | [Requirement](features/16-model-choice/requirement.md) · [Plan](features/16-model-choice/plan.md) · [Validation](features/16-model-choice/validation.md) |
| ✅ [F17 Costs](#f17-costs) | [Requirement](features/17-costs/requirement.md) · [Plan](features/17-costs/plan.md) · [Validation](features/17-costs/validation.md) |
| ✅ [F18 Library](#f18-library) | [Requirement](features/18-library/requirement.md) · [Plan](features/18-library/plan.md) · [Validation](features/18-library/validation.md) |
| ✅ [F19 Automatic checks](#f19-automatic-checks) | [Requirement](features/19-automatic-checks/requirement.md) · [Plan](features/19-automatic-checks/plan.md) · [Validation](features/19-automatic-checks/validation.md) |

### F01 Cartoon files

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F01.1 | Every change is saved shortly after it is made, without a save button. A save that failed is tried again. | Hand |
| ✅ | F01.2 | A crash never leaves half a file, and a window with an older version never overwrites a newer one. | Tests |
| ✅ | F01.3 | Up to 10 earlier copies are kept, at least two minutes apart. | Tests |
| ✅ | F01.4 | Up to 200 steps can be undone and redone. A drag or a run of typing is one step. | Tests |
| ✅ | F01.5 | A cartoon can be duplicated with its files. A deleted one goes to a trash and can be brought back. | Tests |
| ✅ | F01.6 | A cartoon in an older format is upgraded when it is opened, and the original file is kept. | Tests |
| ✅ | F01.7 | A damaged cartoon is reported and does not hide the others. | Tests |
| ✅ | F01.8 | The user can add their own pictures and sounds of known types, up to 100 MB each. | Tests |
| ✅ | F01.9 | Only the studio page can use the local server, and nothing can reach outside the folders of the cartoons. | Tests |

### F02 Timeline editor

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F02.1 | Clips can be added, moved, trimmed, copied and deleted. New ones take the first free time on their track. | Tests |
| ✅ | F02.2 | A clip can start with or after a line and then moves with it. Two lines can never wait for each other. | Tests |
| ✅ | F02.3 | Scenes can be added, copied, reordered and removed. One always remains. | Tests |
| ✅ | F02.4 | Elements can be dragged and resized in the picture. This changes the start, or where a walk or move ends, whichever is on screen. | Tests |
| ✅ | F02.5 | The timeline shows a row only where there is something, and new clips go to whoever is selected. | Tests |
| ✅ | F02.6 | Dragging lines up with the playhead, scenes and other clips. Alt turns that off. The timeline can be zoomed. | Hand |
| ✅ | F02.7 | Everything common has a keyboard shortcut, and the shortcuts can be looked up. | Hand |
| ✅ | F02.8 | What is selected is marked in the picture and the timeline, with its tools beside it and in a right-click menu. | Hand |
| ✅ | F02.9 | Words on screen can be changed by double-clicking them. | Hand |

### F03 Preview and playback

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F03.1 | The same moment of the same cartoon always gives the same picture. | Tests |
| ✅ | F03.2 | Every scene covers whole frames, and each frame belongs to exactly one scene. | Tests |
| ✅ | F03.3 | A cartoon never opens on black. Later scenes can fade in. | Tests |
| ✅ | F03.4 | The camera has a wide, full, medium and close shot, keeps in view whoever it looks at, and never shows past the background. | Tests |
| ✅ | F03.5 | Sound and picture stay together while playing. | Hand |
| ✅ | F03.6 | Cartoons can be vertical, widescreen or square. Changing the resolution never changes the composition. | Hand |

### F04 Export

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F04.1 | A cartoon is exported as an MP4 with H.264 video and AAC sound, at 30 frames a second, in 720p, 1080p or 4K. | Hand |
| ✅ | F04.2 | The video is saved in `exports/`, can be watched at once and downloaded. | Hand |
| ✅ | F04.3 | Every video is decoded again and checked: size, length, sound, and frames compared with the preview. | Hand |
| ✅ | F04.4 | A sync test measures the gap between flashes and beeps. | Hand |
| ✅ | F04.5 | An export shows how far it is and can be cancelled, and editing can go on meanwhile. | Hand |
| ✅ | F04.6 | Before an export, the studio lists what is worth a look: missing voices, empty lines, art not made, things cut off, people who speak out of view, and voices for another language. | Tests |
| ✅ | F04.7 | Nothing on that list stops an export, and what may be on purpose is left alone. | Tests |
| ✅ | F04.8 | A browser that cannot encode the video is told so in plain words before the work begins. | Hand |

### F05 Elements

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F05.1 | There are six kinds: character, narrator, thing, picture, text and place. The editor offers each only what it can do. | Tests |
| ✅ | F05.2 | Things, pictures and words are in view for the whole scene or only at set times, and can fade, pop or slide in. | Tests |
| ✅ | F05.3 | Things can move, grow and be filmed. | Tests |
| ✅ | F05.4 | Pictures fill the frame and can zoom or glide slowly. | Tests |
| ✅ | F05.5 | Words on screen have a version for each language. | Tests |
| ✅ | F05.6 | A place can be built from pieces at different depths. A piece can be changed everywhere or in one scene. | Tests |
| ✅ | F05.7 | An element can be used in several scenes, taken out of one, or deleted everywhere. | Tests |
| ✅ | F05.8 | A new element is put where it covers the least. | Tests |

### F06 Characters

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F06.1 | Characters can walk, turn, wave, point, nod, shake their head, jump, cheer and think. | Tests |
| ✅ | F06.2 | They can look neutral, happy, sad, angry, surprised or worried. | Hand |
| ✅ | F06.3 | Feet stay where they are put down, also on stairs and slopes. | Tests |
| ✅ | F06.4 | They can face the viewer. Hosts do so from the start. | Tests |
| ✅ | F06.5 | They can stand and walk nearer or farther, and on top of something. | Tests |
| ✅ | F06.6 | Hair, build, height, colours, glasses and beard can be chosen. | Hand |
| ✅ | F06.7 | AI can draw hair, a hat or a top. It is shown on the character before it is kept, and its colours still follow the look. | Tests |
| ✅ | F06.8 | Something drawn only from the side can get its view from the front. | Tests |

### F07 AI services

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F07.1 | OpenRouter, Google AI Studio and any OpenAI-compatible service can write, speak and make pictures. | Tests |
| ✅ | F07.2 | A free offline demo can do every job. | Tests |
| ✅ | F07.3 | Keys stay on the server, outside the cartoons, and belong to one address. | Tests |
| ✅ | F07.4 | A service can be tested without spending anything. | Tests |
| ✅ | F07.5 | Every written answer is checked. One that does not fit is sent back once to be corrected. | Tests |
| ✅ | F07.6 | A request that may have been charged is not repeated. Only “too many requests” and “not available” are tried again. | Tests |
| ✅ | F07.7 | Cancelling also stops the request at the service. | Tests |
| ✅ | F07.8 | Written answers are followed as they come. A slow model may take its time as long as something arrives. | Tests |
| ✅ | F07.9 | The daily and minute limits of free models are looked at before asking, and the user can choose to wait. | Tests |
| ✅ | F07.10 | Where a model allows it, it can be told to think less. | Tests |

### F08 Script and storyboard

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F08.1 | From an idea, a tone, a length, a way of telling and a language, the Writer makes a script. | Tests |
| ✅ | F08.2 | The script also lists places, things, pictures and words on screen, and a narrator if there is one. | Tests |
| ✅ | F08.3 | The script can be edited by hand or rewritten with a note. What a rewrite leaves alone keeps its voices and art. | Tests |
| ✅ | F08.4 | The studio says when a script is much too short, and lists what the idea asked for but the script lacks. | Tests |
| ✅ | F08.5 | The Director stages every line in order. Directions that make no sense are corrected or dropped. | Tests |
| ✅ | F08.6 | Planning again keeps voices, looks and paintings that still fit, and what the user added. | Tests |
| ✅ | F08.7 | The studio finds lines during which nothing is shown, and can have the Director add something to see. | Tests |
| ✅ | F08.8 | The user can ask AI to change one scene in words. All else in it stays as it was. | Tests |
| ✅ | F08.9 | The user can go back to any step that was reached, and undo works in all of them. | Hand |

### F09 Facts

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F09.1 | The studio suggests the facts step for ideas about something real, and the user decides. | Tests |
| ✅ | F09.2 | Facts come from the user’s notes, from the web or from the user. | Tests |
| ✅ | F09.3 | The web is searched only with services that can do it and whose rules allow keeping the results. | Tests |
| ✅ | F09.4 | Each fact names its source, or says that it has none. | Tests |
| ✅ | F09.5 | The Writer gets only the facts that are ticked, and each line shows which ones it uses. | Tests |
| ✅ | F09.6 | A number in a line that is in none of its facts is marked. | Tests |
| ✅ | F09.7 | Facts added by the user survive another search. | Tests |

### F10 Voices and lip-sync

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F10.1 | AI speaks each line, and the sound is saved as soon as it arrives. | Tests |
| ✅ | F10.2 | Each speaker can have their own voice. Fitting ones are suggested from how they should sound, and nobody gets the voice of another unless there are too few. | Tests |
| ✅ | F10.3 | A voice can be heard before it is chosen, and each sample is paid for only once. | Tests |
| ✅ | F10.4 | The mouth follows the recording through Rhubarb, or its loudness where Rhubarb is not set up. | Tests |
| ✅ | F10.5 | Mouth shapes can be corrected in the timeline. | Tests |
| ✅ | F10.6 | When a line is rewritten, its old recording stays and is marked as out of date. | Tests |
| ✅ | F10.7 | Silence at the end of a recording does not slow the scene down. | Tests |

### F11 Languages

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F11.1 | A language can be added at any time. All lines and words on screen are translated in one request. | Tests |
| ✅ | F11.2 | Until a line is translated, the original is shown. | Tests |
| ✅ | F11.3 | When the original changes, its translations are marked as out of date. | Tests |
| ✅ | F11.4 | Each language has its own voices, and the timing of the scenes follows them. | Tests |
| ✅ | F11.5 | One list sets which language is seen, heard and exported. | Hand |
| ✅ | F11.6 | The studio warns when a model or a voice is not made for the language. | Tests |

### F12 Drawings

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F12.1 | AI can draw a thing from its description. The answer holds only numbers, colours and curves, so it cannot run or load anything. | Tests |
| ✅ | F12.2 | A change asked for in words leaves every other shape exactly as it was. | Tests |
| ✅ | F12.3 | When asked for one thing, a drawing is shown first and used only when the user keeps it. Keeping it is one undo step. | Tests |
| ✅ | F12.4 | Each named colour can be changed by hand. | Hand |
| ✅ | F12.5 | A drawing looks the same in the preview, the video and the page. | Tests |
| ✅ | F12.6 | Up to four things can be drawn in one request, so that they match. | Tests |

### F13 Paintings and art guide

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F13.1 | AI paints backgrounds in the shape of the cartoon, with room to stand in front. | Tests |
| ✅ | F13.2 | AI paints things, which are cut out of their background, and pictures that fill the frame. | Tests |
| ✅ | F13.3 | One art guide says the setting, look, light, colours and what to avoid. It goes with every request for art. | Tests |
| ✅ | F13.4 | Every place has a landmark that is painted in, and near copies of another place are pointed out. | Tests |
| ✅ | F13.5 | Something can be made again with a wish, and the last few versions can be compared and brought back. | Tests |
| ✅ | F13.6 | The studio suggests whether a thing is drawn or painted, and the user can change that. | Tests |
| ✅ | F13.7 | A picture is saved as soon as it arrives. | Tests |

### F14 Captions and sound

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F14.1 | Spoken words can be shown as captions, in three looks or not at all. | Tests |
| ✅ | F14.2 | Captions show a few words at a time, in every script, and lose nothing. | Tests |
| ✅ | F14.3 | They change in the pauses of the voice, or by the letters when there is no voice yet. | Tests |
| ✅ | F14.4 | New Shorts have captions and even sound from the start. Older cartoons are offered both before export. | Tests |
| ✅ | F14.5 | All voices are brought to one loudness, and peaks are kept from breaking up. | Tests |
| ✅ | F14.6 | Music goes down while someone speaks, and does not come back between lines that follow each other. | Tests |
| ✅ | F14.7 | The user can add their own music and sounds, and set how loud they are. | Hand |

### F15 Work queue

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F15.1 | Any number of voices, paintings and drawings can be asked for. Only what is missing is made, and nothing twice. | Tests |
| ✅ | F15.2 | A few are made side by side, without getting in the way of saving. | Tests |
| ✅ | F15.3 | A place is painted before the things seen in it. | Tests |
| ✅ | F15.4 | After a failure the rest goes on, and the failed one can be tried again. | Tests |
| ✅ | F15.5 | When there were too many requests, it waits and goes on by itself. A long wait is left to the user. | Tests |
| ✅ | F15.6 | A wrong key or no credit stops only that service. | Tests |
| ✅ | F15.7 | Work can be paused, cleared or cancelled one by one. | Tests |
| ✅ | F15.8 | What was waiting when the page closed is offered the next time, and nothing is sent before the user agrees. | Tests |
| ✅ | F15.9 | Everything asked for with one press is undone together. | Tests |
| ✅ | F15.10 | The number of requests is shown before they are sent, with the price where it is known. | Hand |

### F16 Model choice

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F16.1 | Each cartoon has its own model for each of eight jobs. | Tests |
| ✅ | F16.2 | Suggestions follow fixed rules for good value, best quality or lowest cost, and say why. | Tests |
| ✅ | F16.3 | A model that cannot do the job is never suggested, and the reason is given. | Tests |
| ✅ | F16.4 | What is not known about a model is said, and never counts in its favour. | Tests |
| ✅ | F16.5 | Needs are read from the script, and later from the scenes. | Tests |
| ✅ | F16.6 | Once a real service is set up, the demo no longer steps in unasked. | Tests |
| ✅ | F16.7 | The model for one job can be changed in one click, right where it is used. | Hand |

### F17 Costs

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F17.1 | Every request that may have cost something is noted, also when it failed or was cancelled. The demo is not. | Tests |
| ✅ | F17.2 | The record never holds what was asked or answered. | Tests |
| ✅ | F17.3 | The price given by the service comes first. Otherwise it is estimated from list prices and marked as such. | Tests |
| ✅ | F17.4 | A price that is not known is never made up, and is counted apart. | Tests |
| ✅ | F17.5 | One page adds up all requests by cartoon, model and job. | Tests |
| ✅ | F17.6 | Prices shown beforehand use what earlier requests really cost, once there are enough of them. | Tests |
| ✅ | F17.7 | The record outlives damage to it, and the renaming and deleting of cartoons. | Tests |

### F18 Library

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F18.1 | Characters, things, places, pictures and art guides can be saved to a library, with everything they need. | Tests |
| ✅ | F18.2 | A cartoon gets a copy. Changing the library never changes a cartoon. | Tests |
| ✅ | F18.3 | The studio says when a newer version is there, and the user can take it or go back. | Tests |
| ✅ | F18.4 | An item can be changed on its own page, or extended into a new one that remembers where it came from. | Tests |
| ✅ | F18.5 | The Writer gets a short list from the library and says what to use, extend or make new. The user decides for each. | Tests |
| ✅ | F18.6 | Items can be searched by words. From 200 items on, they can also be searched by meaning, once the user turns that on. | Tests |
| ✅ | F18.7 | Items in another art style are marked. | Tests |
| ✅ | F18.8 | Library items and cartoons are kept apart on disk. | Tests |

### F19 Automatic checks

| | ID | Requirement | Checked by |
| :-: | --- | --- | --- |
| ✅ | F19.1 | Every push to GitHub, on any branch, and every pull request from someone else’s copy runs the type check, the build and all tests on Windows. | Hand |
| ✅ | F19.2 | GitHub shows beside the commit whether it passed, and a failure names the step and the test. | Hand |
| ✅ | F19.3 | The lip-sync tests run too. If Rhubarb cannot be set up, the check fails instead of skipping them. | Hand |
| ✅ | F19.4 | The checks need no key, send nothing to an AI service, and can only read the repository. | Hand |
| ✅ | F19.5 | A newer push to the same branch stops the older check, and a check that hangs is stopped after 15 minutes. | Hand |
| ✅ | F19.6 | `npm test` works from a folder path with a small drive letter. Starting the tests another way from there gives a message that says what to do. | Tests |
| ✅ | F19.7 | The tests also check the documents: links and headings exist, the totals in the requirements are right, IDs match the feature folders, and every test named in a validation exists. | Tests |

## To be implemented

Each item says why it matters and what must be true when it is finished. The [roadmap](roadmap.md) says the same for people who use the studio, in short.

- **The order** is that of this page. Milestone 1 comes first. After R1, R2 and R4, milestones 2 and 3 can go on side by side.
- **Numbers are names,** not an order. An item keeps its number when it moves.
- **A feature folder** is made when work on an item starts.

### 1. A safe base

Specs are only useful if the documents are right and a broken change is noticed.

#### R1 Keep the code safe

**Why:** Losing one computer must not mean losing the studio, or anyone’s cartoons. The code is on GitHub since 26 December 2026, and public since the same day. The `editor-redesign` branch is not pushed yet, and the cartoons have no backup.

| | ID | Requirement |
| :-: | --- | --- |
| ✅ | R1.1 | The repository has a remote, private until the release, and `main` is pushed. |
| ✅ | R1.2 | The documents, the licence and the unfinished editor redesign are committed. |
| ⬜ | R1.3 | It is written down how `projects/` and `library/` are backed up, since Git ignores both. |

#### R2 Bring the documents up to date

**Why:** The architecture and the user guide describe the studio as it was on 24 December. A spec written from them would start from wrong facts.

**Known to be wrong or missing**

- The library, the facts step, the Researcher, captions, the art guide and the work queue are missing.
- Both say that nothing uses the Illustrator. It paints things and full-screen pictures.
- The architecture says that one painting is made at a time and that a failure stops the rest. Now up to three are made at once, and the rest goes on.
- The list of API addresses and the list of files on disk are incomplete.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R2.1 | Everything listed above as wrong or missing is corrected. |
| ⬜ | R2.2 | A change that alters behaviour also changes the documents. |

#### R4 Test drawing and export

**Why:** The most important promise, that the video matches the preview, has no automatic test. The studio already has a check for each export and a sync test, so most of the work is running them without a person.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R4.1 | One command opens a real browser, exports the sample and the sync test, and fails if any check fails. |

#### R5 Decide on the editor redesign

**Why:** An unfinished redesign of the editor is on the `editor-redesign` branch. Much of what it changes has been changed on `main` since, so the longer it waits, the harder it is to merge.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R5.1 | It is either brought up to date, reviewed and merged, or dropped with a note saying why. |

### 2. Better cartoons

The aim is a cartoon that people want to watch to the end, and that can still be edited in every part.

To find the gaps, the same story about a lighthouse was made twice: in the studio, and by Claude as a web page written in code. The studio's version has real voices and stays editable. The other was clearly better to watch:

| | Claude's version | The studio's version |
| --- | --- | --- |
| Acting | 15 faces. The girl runs, kneels, grabs and plugs in | 6 faces, 9 actions. People mostly stand |
| Holding | The lantern hangs from her hand | The lantern floats beside her |
| Light | Dark rooms, glowing lamps, a burst when the light returns | Painted light that never changes |
| Shots | 14 in 30 seconds | About 12 in 34 seconds |
| Sound | Weather, footsteps, clicks, snoring, music | Voices only |

This milestone closes that gap in what the studio can show. AI still fills in forms, and never writes whole cartoons as code.

**The yardstick** is the lighthouse story. Items name the moment in it that should then work. After R19, the story is made again as a new cartoon and compared with both versions.

#### R16 No silences and nobody hidden

**Why:** Small faults that spoil a finished cartoon, and that the check before export does not notice. Shots and faces get their length from a guess at how long a line takes to say. When the voice is quicker, they hold the scene open in silence.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R16.1 | A shot or a face never makes a scene last longer than its voices, actions and pauses do. |
| ⬜ | R16.2 | The check before export finds long silences, and someone or something important hidden behind a person. |
| ⬜ | R16.3 | Two characters never come out of the script in the same clothes. The studio sees to that itself, without another request. |
| ⬜ | R16.4 | Cartoons made before keep their timing until the user accepts the change. |

**In the yardstick:** the gaps at 8 and 15 seconds are gone, and the boat can be seen.

#### R6 Characters that sit and hold things

**Why:** The largest limit on stories. Characters cannot sit, lie down, hold or touch things, so the writer is told to avoid it. A cup of tea, a phone or a chair cannot be used.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R6.1 | A character can sit on a thing, and hold a thing that moves with the hand, also while walking and climbing. |
| ⬜ | R6.2 | A character can pick a thing up, put it down, and reach out to touch one. |
| ⬜ | R6.3 | The Director can ask for all of these, and all can be set by hand. |
| ⬜ | R6.4 | Cartoons made before look the same. |

**In the yardstick:** Nila carries the lantern up the stairs, and Grandfather sits in his chair.

#### R17 More ways to move and to feel

**Why:** Six faces and nine actions make everyone look alike. Much of a joke is in the face: sleepy, proud, not impressed.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R17.1 | Characters can run, kneel and sleep, from the side and facing the viewer wherever it makes sense. |
| ⬜ | R17.2 | There are faces for sleepy, proud, determined, unimpressed, scared and laughing. Each can be told apart on a phone. |
| ⬜ | R17.3 | The Director can ask for them, and the Writer knows they exist. |

**In the yardstick:** Nila runs, Grandfather is clearly asleep, and her last look is the joke.

#### R18 Light, weather and things that switch on

**Why:** Light is painted into the background, so it cannot change. A thing has only one drawing, so a lamp is always on or always off. A story about a light going out cannot be shown.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R18.1 | A scene can be darkened, and things can glow and light up what is near them. |
| ⬜ | R18.2 | Rain, snow and lightning can be turned on in a scene, and stay outside when the scene is inside. |
| ⬜ | R18.3 | A thing can have a second state, such as on and off, and change at a chosen moment. |
| ⬜ | R18.4 | Preview and export show the same, and the export takes no more than a quarter longer. |

**In the yardstick:** the lamp dies, the room is dark around the lantern, and the light comes back.

#### R19 Direct in shots, not only in lines

**Why:** The Director answers line by line, so nothing can happen without words. It cannot cut away to the boat, hold on a face after the last line, or let a look tell the joke. Every scene also opens on the same wide shot.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R19.1 | The Director plans a list of shots, each with what we see and how long it takes. Lines are spoken over them. |
| ⬜ | R19.2 | A shot can have no words, and can cut away to another place and back. |
| ⬜ | R19.3 | The first two seconds show something happening, and a story can end on a silent reaction. |
| ⬜ | R19.4 | The camera can follow, push in slowly and shake. |
| ⬜ | R19.5 | Storyboards made before still open, and can be changed as they are now. |

**Best after** R6, R17 and R18, so that it can use them.

**In the yardstick:** we cut to the boat while Nila climbs, and end on her face.

#### R8 Music and sound effects

**Why:** Music and sounds can only be uploaded, and AI does not suggest any. Many cartoons end up with voices alone.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R8.1 | The studio makes common effects itself, at no cost and without a licence to check: footsteps, rain, wind, thunder, clicks, doors and snoring. |
| ⬜ | R8.2 | Footsteps fall when the feet do. |
| ⬜ | R8.3 | The Director can say where a sound or music belongs. |
| ⬜ | R8.4 | The user can fill it from their own files or from a source whose licence allows publishing. |
| ⬜ | R8.5 | Where a sound came from, and its licence, stay with the cartoon. |

**In the yardstick:** we hear the storm, her steps on the stairs, and the plug.

#### R20 People and places in one style

**Why:** Characters are simple shapes, and backgrounds are detailed paintings. Even with one art guide, they look like two different cartoons.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R20.1 | A new cartoon can choose one style for everything, and flat and simple is the usual one. |
| ⬜ | R20.2 | Backgrounds in it use the same outlines, flat colours and amount of detail as the characters. |
| ⬜ | R20.3 | The user sees a small sample of a person in a place before paying for all the art. |
| ⬜ | R20.4 | Paintings with more detail can still be chosen. |

#### R7 Characters that are not people

**Why:** Animals and robots are common in cartoons, but only people can speak, act and show feelings. Anything else is a thing that moves as one stiff picture.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R7.1 | At least one kind of non-human character can speak with lip-sync, show feelings and move, and the Writer can choose it. |

#### R9 Captions that follow each word

**Why:** Some voice services send the time of every word. The server passes it on, but the page does not use it. Captions go by pauses in the mouth movement instead.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R9.1 | Word times are kept with the recording and used for captions when there are any. |
| ⬜ | R9.2 | Without them, captions work as they do today. |
| ⬜ | R9.3 | Captions can also be saved as a subtitle file. |

### 3. Public release

The studio becomes open source under the [MIT licence](../LICENSE).

#### R22 Release numbered versions

**Why:** The repository is public, but there is no version to point at. People get whatever is on `main` that day, and cannot see what is new or how to update without losing cartoons.

**Spec:** [F20 Releases](features/20-releases/requirement.md). It is built, and waiting for its first try on GitHub.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R22.1 | A version tag makes a draft release with its notes, and a person publishes it. |
| ⬜ | R22.2 | There is a draft only if the code passed all checks, and the tag, the version and the notes fit together. The maintainer can check this before pushing anything. |
| ⬜ | R22.3 | The notes say what is new, what does not work yet, what is needed, and how to update without losing cartoons. |
| ⬜ | R22.4 | A released version is never made twice or changed. |

#### R10 Start without the source code

**Why:** The studio runs only through the Vite dev server, so a user needs the source code and the tools for changing it.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R10.1 | One command or one download starts the page and the server together, without Vite. |
| ⬜ | R10.2 | It accepts requests only from its own page on the same computer, as now. |
| ⬜ | R10.3 | Cartoons made before are found, and a new version of the studio leaves them alone. |

#### R14 Lip-sync on Mac and Linux

**Why:** `npm run setup:lipsync` only works on Windows. Elsewhere, Rhubarb has to be downloaded and set up by hand.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R14.1 | The same command sets it up on all three systems and checks the download, or says clearly how to do it where there is no ready version. |

#### R21 Open the project to others

**Why:** The [vision](vision.md#what-open-source-means-here) is a studio that anyone can run, change and add to. So far it has been used only on Windows, and nothing tells a newcomer how to take part.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R21.2 | The readme takes a newcomer on Windows, Mac or Linux from download to a first exported video without a key, in 15 minutes. Someone has followed it on each of the three. |
| ⬜ | R21.3 | The automatic checks run on all three. |
| ✅ | R21.4 | A contributor guide says how to set up, test and suggest a change, how specs work, and where to add a service, an element or an action. |
| ✅ | R21.5 | There is a code of conduct, a private way to report security problems, and forms for faults and ideas. |
| ⬜ | R21.6 | The licences of everything the studio uses or downloads are listed, and allow it. |
| ✅ | R21.7 | The whole Git history has been checked for keys and private data, and what becomes public is agreed, including the email address in the commits. |
| ⬜ | R21.8 | The repository is public, with a first numbered release and notes on what works and what does not. |

The [contributor guide](../CONTRIBUTING.md), the [code of conduct](../CODE_OF_CONDUCT.md), the [security page](../SECURITY.md) and the forms are written, and private reports are turned on at GitHub. The history was searched on 26 December 2026: it holds no keys or private files, and the email address in the commits may be public. For R21.8, the repository is public since that day. The first release is still missing.

**Changed on 26 December 2026:** R21.1 said that R10 and R14 had to be done first. It was dropped, because the studio is public as a very early version. Both are still planned, and come later. Its number is not used again.

**Not included:** a website, and packages for app stores.

### Later

These make a good studio more convenient. None of them holds up a milestone, so any of them can be picked up sooner if someone wants to build it.

#### R11 Move and restore cartoons

**Why:** Cartoons are kept only on one computer, and Git ignores them. Moving one, going back to a backup or emptying the trash means handling folders by hand, which few people will dare to do.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R11.1 | A cartoon or a library item can be saved as one file, with its pictures and sounds, and opened on another computer. |
| ⬜ | R11.2 | The file holds no keys and no record of costs. Where a cartoon uses an AI service that the other computer does not have, the studio asks for another model. |
| ⬜ | R11.3 | Opening a file never replaces a cartoon that is already there. A file that is damaged, unsafe or from a newer version is refused with a clear message, and nothing is changed. |
| ⬜ | R11.4 | Backups are listed with their dates, can be looked at first, and can be restored. What was there before is kept as a backup too. |
| ⬜ | R11.5 | The trash can be seen, restored from and emptied. Emptying says what will be lost, and asks first. |

**Not included:** syncing between computers, and working on a cartoon together.

#### R12 Export all languages at once

**Why:** Each language has its own voices and timing, so each needs its own video. Today every one is chosen, checked and exported by hand, and the file name does not say which language it is.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R12.1 | The user ticks the languages to export, and they are made one after another. |
| ⬜ | R12.2 | The check before export runs for each language first, and shows what is missing in which. |
| ⬜ | R12.3 | Every video goes through its own check afterwards. If one fails, the others still finish. |
| ⬜ | R12.4 | File names say the language. |
| ⬜ | R12.5 | It can be cancelled, and videos that are finished are kept. |

**Works well with** R9, which would add a subtitle file for each language.

#### R13 A spending limit

**Why:** Prices are shown before and after, but nothing stops them from adding up. A long queue of voices and paintings can cost more than someone meant to spend.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R13.1 | A cartoon can have a limit in dollars, and there can be a usual one for new cartoons. Without one, everything works as it does today. |
| ⬜ | R13.2 | The studio adds up what was spent, what is still being made and what the next request should cost. If that goes over the limit, it asks before sending anything. |
| ⬜ | R13.3 | The user can go over it once, raise it or stop. The rest of the queue waits meanwhile, and nothing finished is lost. |
| ⬜ | R13.4 | Where a price is not known, the studio says that the limit cannot be relied on, and does not count it as free. |

**Not included:** a guarantee. Prices are partly estimates, so a limit set at the service itself is still the safest.

#### R15 Ready to publish

**Why:** After the export, someone still has to write a title and a description and find a cover picture, although the studio already knows the story, the facts and their sources.

| | ID | Requirement |
| :-: | --- | --- |
| ⬜ | R15.1 | The Writer suggests a few titles, a description and tags, in the language of the video, with one request that shows its price first. |
| ⬜ | R15.2 | For a cartoon about something real, the description uses only the approved facts and can list their sources. |
| ⬜ | R15.3 | Credits that a sound or a picture asks for are added. |
| ⬜ | R15.4 | The user can choose any moment as the cover, put a few words on it, and save it as a picture in the size of the video. |
| ⬜ | R15.5 | Everything can be edited, copied with one click, and written by hand without AI. |

**Works well with** R8, which keeps the licence of every sound.

**Not included:** uploading.

## Not planned

- Anything on the list of [what the studio will not be](vision.md#what-it-will-not-be)
- Uploading to video services
- Training models

## Keeping this list right

- **Numbers stay.** An ID is never used again for something else.
- **When an item is finished,** its requirements move up to Implemented under a new feature number, and the feature folder names the roadmap item it came from.
- **When behaviour changes,** the requirement changes here and in the feature folder, in the same commit as the code.
