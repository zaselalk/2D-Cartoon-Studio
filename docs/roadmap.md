# Roadmap

**The whole path works today, from an idea to a checked video. Next, the studio gets a safe base, then cartoons that are better to watch, and then it opens to everyone.**

Every item here serves something in the [vision](vision.md) and follows the rules in the [tech stack](tech-stack.md#rules-for-every-spec). The [requirements](requirements.md) list everything that is implemented and everything still to come.

## At a glance

| Milestone | What it gives | Items, in order |
| --- | --- | --- |
| [Done](#done) | From idea to checked video, with a library to reuse | |
| [1. A safe base](#1-a-safe-base) | Changes that break something are noticed, and the documents can be trusted | R1, R2, R3, R4, R5 |
| [2. Better cartoons](#2-better-cartoons) | People who act, light that changes, shots that tell the story, and sound | R16, R6, R17, R18, R19, R8, R20, R7, R9 |
| [3. Public release](#3-public-release) | Anyone can run the studio, change it and add to it | R10, R14, R21 |
| [Later](#later) | Cartoons that can be moved and restored, all languages at once, a spending limit, and help with publishing | R11, R12, R13, R15 |

Milestone 1 comes first. After R1 to R4, milestones 2 and 3 can go on side by side.

An item keeps its number when it moves, so the numbers are names and not an order.

## Done

What each finished feature does, how it was built and how it is checked is in its folder, listed in the [requirements](requirements.md#implemented).

| Phase | What it gave |
| --- | --- |
| **1. Core** | Cartoon as one document, preview, MP4 export that checks itself, autosave and backups, timeline editor with undo |
| **2. AI from idea to video** | Service plug-ins and keys, script, storyboard, voices, backgrounds, translation, lip-sync |
| **3. Elements** | Narrators, things, pictures, text and layered places beside characters. Upgrade from the first format |
| **4. Drawings** | Things, hair, hats and tops drawn from shapes and changed in words. Things and full-screen pictures painted by AI and cut out |
| **5. Models and costs** | A model for each job, suggestions with reasons, one record of usage, prices taken from earlier requests |
| **6. Better stories** | Facts with sources, four ways of telling, one art guide, captions, even sound, a check before export |
| **7. Movement** | Characters face the viewer, move nearer and farther, and climb. Background pieces move |
| **8. Reliable AI work** | A queue where one failure does not stop the rest, answers followed as they are written, free limits respected |
| **9. Library** | Reuse characters, things, places, pictures and art guides. The writer picks from it. Search by meaning when it is large |

## 1. A safe base

Specs are only useful if the documents are right and a broken change is noticed.

### R1. Keep the code safe

**Why:** The code and its history are on one computer, and some work is not committed yet.

**Done when**

- The repository has a remote, private until the release, and `main` is pushed.
- The documents, the licence and the unfinished editor redesign are committed.
- It is written down how `projects/` and `library/` are backed up, since Git ignores both.

### R2. Bring the documents up to date

**Why:** The architecture and the user guide describe the studio as it was on 24 December. A spec written from them would start from wrong facts.

**Known to be wrong or missing**

- The library, the facts step, the Researcher, captions, the art guide and the work queue are missing.
- Both say that nothing uses the Illustrator. It paints things and full-screen pictures.
- The architecture says that one painting is made at a time and that a failure stops the rest. Now up to three are made at once, and the rest goes on.
- The list of API addresses and the list of files on disk are incomplete.

**Done when** each of these is corrected, and a change that alters behaviour also changes the documents.

### R3. Check every change automatically

**Why:** The type check and 415 tests exist, but run only when someone remembers. Needs R1.

**Done when**

- Every push runs the type check, the tests and the build, on Windows.
- Starting from a folder path with a small drive letter no longer breaks the tests, or gives a clear message.

### R4. Test drawing and export

**Why:** The most important promise, that the video matches the preview, has no automatic test. The studio already has a check for each export and a sync test, so most of the work is running them without a person.

**Done when** one command opens a real browser, exports the sample and the sync test, and fails if any check fails.

### R5. Decide on the editor redesign

**Why:** An unfinished redesign of the editor is on the `editor-redesign` branch. Much of what it changes has been changed on `main` since, so the longer it waits, the harder it is to merge.

**Done when** it is either brought up to date, reviewed and merged, or dropped with a note saying why.

## 2. Better cartoons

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

### R16. No silences and nobody hidden

**Why:** Small faults that spoil a finished cartoon, and that the check before export does not notice. Shots and faces get their length from a guess at how long a line takes to say. When the voice is quicker, they hold the scene open in silence.

**Done when**

- A shot or a face never makes a scene last longer than its voices, actions and pauses do.
- The check before export finds long silences, and someone or something important hidden behind a person.
- Two characters never come out of the script in the same clothes. The studio sees to that itself, without another request.
- Cartoons made before keep their timing until the user accepts the change.

**In the yardstick:** the gaps at 8 and 15 seconds are gone, and the boat can be seen.

### R6. Characters that sit and hold things

**Why:** The largest limit on stories. Characters cannot sit, lie down, hold or touch things, so the writer is told to avoid it. A cup of tea, a phone or a chair cannot be used.

**Done when**

- A character can sit on a thing, and hold a thing that moves with the hand, also while walking and climbing.
- A character can pick a thing up, put it down, and reach out to touch one.
- The Director can ask for all of these, and all can be set by hand.
- Cartoons made before look the same.

**In the yardstick:** Nila carries the lantern up the stairs, and Grandfather sits in his chair.

### R17. More ways to move and to feel

**Why:** Six faces and nine actions make everyone look alike. Much of a joke is in the face: sleepy, proud, not impressed.

**Done when**

- Characters can run, kneel and sleep, from the side and facing the viewer wherever it makes sense.
- There are faces for sleepy, proud, determined, unimpressed, scared and laughing. Each can be told apart on a phone.
- The Director can ask for them, and the Writer knows they exist.

**In the yardstick:** Nila runs, Grandfather is clearly asleep, and her last look is the joke.

### R18. Light, weather and things that switch on

**Why:** Light is painted into the background, so it cannot change. A thing has only one drawing, so a lamp is always on or always off. A story about a light going out cannot be shown.

**Done when**

- A scene can be darkened, and things can glow and light up what is near them.
- Rain, snow and lightning can be turned on in a scene, and stay outside when the scene is inside.
- A thing can have a second state, such as on and off, and change at a chosen moment.
- Preview and export show the same, and the export takes no more than a quarter longer.

**In the yardstick:** the lamp dies, the room is dark around the lantern, and the light comes back.

### R19. Direct in shots, not only in lines

**Why:** The Director answers line by line, so nothing can happen without words. It cannot cut away to the boat, hold on a face after the last line, or let a look tell the joke. Every scene also opens on the same wide shot.

**Done when**

- The Director plans a list of shots, each with what we see and how long it takes. Lines are spoken over them.
- A shot can have no words, and can cut away to another place and back.
- The first two seconds show something happening, and a story can end on a silent reaction.
- The camera can follow, push in slowly and shake.
- Storyboards made before still open, and can be changed as they are now.

**Best after** R6, R17 and R18, so that it can use them.

**In the yardstick:** we cut to the boat while Nila climbs, and end on her face.

### R8. Music and sound effects

**Why:** Music and sounds can only be uploaded, and AI does not suggest any. Many cartoons end up with voices alone.

**Done when**

- The studio makes common effects itself, at no cost and without a licence to check: footsteps, rain, wind, thunder, clicks, doors and snoring.
- Footsteps fall when the feet do.
- The Director can say where a sound or music belongs.
- The user can fill it from their own files or from a source whose licence allows publishing.
- Where a sound came from, and its licence, stay with the cartoon.

**In the yardstick:** we hear the storm, her steps on the stairs, and the plug.

### R20. People and places in one style

**Why:** Characters are simple shapes, and backgrounds are detailed paintings. Even with one art guide, they look like two different cartoons.

**Done when**

- A new cartoon can choose one style for everything, and flat and simple is the usual one.
- Backgrounds in it use the same outlines, flat colours and amount of detail as the characters.
- The user sees a small sample of a person in a place before paying for all the art.
- Paintings with more detail can still be chosen.

### R7. Characters that are not people

**Why:** Animals and robots are common in cartoons, but only people can speak, act and show feelings. Anything else is a thing that moves as one stiff picture.

**Done when** at least one kind of non-human character can speak with lip-sync, show feelings and move, and the Writer can choose it.

### R9. Captions that follow each word

**Why:** Some voice services send the time of every word. The server passes it on, but the page does not use it. Captions go by pauses in the mouth movement instead.

**Done when**

- Word times are kept with the recording and used for captions when there are any.
- Without them, captions work as they do today.
- Captions can also be saved as a subtitle file.

## 3. Public release

The studio becomes open source under the [MIT licence](../LICENSE).

### R10. Start without the source code

**Why:** The studio runs only through the Vite dev server, so a user needs the source code and the tools for changing it.

**Done when**

- One command or one download starts the page and the server together, without Vite.
- It accepts requests only from its own page on the same computer, as now.
- Cartoons made before are found, and a new version of the studio leaves them alone.

### R14. Lip-sync on Mac and Linux

**Why:** `npm run setup:lipsync` only works on Windows. Elsewhere, Rhubarb has to be downloaded and set up by hand.

**Done when** the same command sets it up on all three systems and checks the download, or says clearly how to do it where there is no ready version.

### R21. Open the project to others

**Why:** The [vision](vision.md#what-open-source-means-here) is a studio that anyone can run, change and add to. So far it has been used only on Windows, and nothing tells a newcomer how to take part.

**Done when**

- R10 and R14 are done.
- The readme takes a newcomer on Windows, Mac or Linux from download to a first exported video without a key, in 15 minutes. Someone has followed it on each of the three.
- The automatic checks run on all three.
- A contributor guide says how to set up, test and suggest a change, how specs work, and where to add a service, an element or an action.
- There is a code of conduct, a private way to report security problems, and forms for faults and ideas.
- The licences of everything the studio uses or downloads are listed, and allow it.
- The whole Git history has been checked for keys and private data, and what becomes public is agreed, including the email address in the commits.
- The repository is public, with a first numbered release and notes on what works and what does not.

**Not included:** a website, and packages for app stores.

## Later

These make a good studio more convenient. None of them holds up a milestone, so any of them can be picked up sooner if someone wants to build it.

### R11. Move and restore cartoons

**Why:** Cartoons are kept only on one computer, and Git ignores them. Moving one, going back to a backup or emptying the trash means handling folders by hand, which few people will dare to do.

**Done when**

- A cartoon or a library item can be saved as one file, with its pictures and sounds, and opened on another computer.
- The file holds no keys and no record of costs. Where a cartoon uses an AI service that the other computer does not have, the studio asks for another model.
- Opening a file never replaces a cartoon that is already there. A file that is damaged, unsafe or from a newer version is refused with a clear message, and nothing is changed.
- Backups are listed with their dates, can be looked at first, and can be restored. What was there before is kept as a backup too.
- The trash can be seen, restored from and emptied. Emptying says what will be lost, and asks first.

**Not included:** syncing between computers, and working on a cartoon together.

### R12. Export all languages at once

**Why:** Each language has its own voices and timing, so each needs its own video. Today every one is chosen, checked and exported by hand, and the file name does not say which language it is.

**Done when**

- The user ticks the languages to export, and they are made one after another.
- The check before export runs for each language first, and shows what is missing in which.
- Every video goes through its own check afterwards. If one fails, the others still finish.
- File names say the language.
- It can be cancelled, and videos that are finished are kept.

**Works well with** R9, which would add a subtitle file for each language.

### R13. A spending limit

**Why:** Prices are shown before and after, but nothing stops them from adding up. A long queue of voices and paintings can cost more than someone meant to spend.

**Done when**

- A cartoon can have a limit in dollars, and there can be a usual one for new cartoons. Without one, everything works as it does today.
- The studio adds up what was spent, what is still being made and what the next request should cost. If that goes over the limit, it asks before sending anything.
- The user can go over it once, raise it or stop. The rest of the queue waits meanwhile, and nothing finished is lost.
- Where a price is not known, the studio says that the limit cannot be relied on, and does not count it as free.

**Not included:** a guarantee. Prices are partly estimates, so a limit set at the service itself is still the safest.

### R15. Ready to publish

**Why:** After the export, someone still has to write a title and a description and find a cover picture, although the studio already knows the story, the facts and their sources.

**Done when**

- The Writer suggests a few titles, a description and tags, in the language of the video, with one request that shows its price first.
- For a cartoon about something real, the description uses only the approved facts and can list their sources.
- Credits that a sound or a picture asks for are added.
- The user can choose any moment as the cover, put a few words on it, and save it as a picture in the size of the video.
- Everything can be edited, copied with one click, and written by hand without AI.

**Works well with** R8, which keeps the licence of every sound.

**Not included:** uploading.

## Not planned

- Anything on the list of [what the studio will not be](vision.md#what-it-will-not-be)
- Uploading to video services
- Training models

## From idea to finished work

1. **Suggest.** Say what someone could do afterwards, and which promise in the [vision](vision.md#what-we-promise) it serves. An accepted idea gets a number and a place on this page.
2. **Pick** the first item that is not waiting for another.
3. **Write the spec** in a new folder in `docs/features/`, with the next free number, such as `19-sit-and-hold`. It is agreed on before any code is written.
4. **Build** in small commits, with tests that show each requirement is met.
5. **Finish** by filling in the validation, moving the requirements to [Implemented](requirements.md#implemented), and updating the architecture, the user guide and this page.

A spec is three short documents:

| Document | What it answers |
| --- | --- |
| `requirement.md` | What can the user do afterwards, and which promise in the vision does it serve? What happens when something fails? What is not included? |
| `plan.md` | Which parts change? Does the project format change? Which [rules](tech-stack.md#rules-for-every-spec) are affected? What must be decided first? |
| `validation.md` | How is each requirement checked, by a test or by hand? What is not covered? |

[Work queue](features/15-work-queue/requirement.md) is a good example to follow.

Small fixes need no spec. Anything that changes the project format, what is sent to AI services, or what the user pays for always does.

## Regular upkeep

| What | When |
| --- | --- |
| Google's models and prices in [knownModels.ts](../server/providers/knownModels.ts), last checked on 24 December 2026 | Monthly, and when Google announces a change |
| Dependencies | Monthly, with the type check, the tests and one checked export |
| This page | When a spec is finished, or an idea is accepted |
