# Architecture

How the studio works inside, for people who change the code. For using it, see the [user guide](user-guide.md).

The diagrams are written in [Mermaid](https://mermaid.js.org). GitHub shows them as pictures. In an editor you may need a Mermaid extension for the Markdown preview.

**The whole picture**
1. [Overview](#1-overview)
2. [Code map](#2-code-map)
3. [Rules the code relies on](#3-rules-the-code-relies-on)

**The cartoon**

4. [The project document](#4-the-project-document)
5. [Editing, undo and saving](#5-editing-undo-and-saving)
6. [From document to picture](#6-from-document-to-picture)
7. [Playback and sound](#7-playback-and-sound)
8. [Export and its check](#8-export-and-its-check)

**AI**

9. [From idea to cartoon](#9-from-idea-to-cartoon)
10. [How an AI request runs](#10-how-an-ai-request-runs)
11. [Voices and lip-sync](#11-voices-and-lip-sync)
12. [Drawings](#12-drawings)
13. [Choosing models](#13-choosing-models)
14. [Usage and prices](#14-usage-and-prices)

**Reference**

15. [Server and API](#15-server-and-api)
16. [Files on disk](#16-files-on-disk)
17. [Security](#17-security)
18. [Limits and timings](#18-limits-and-timings)
19. [Extending the studio](#19-extending-the-studio)
20. [Tests](#20-tests)

## 1. Overview

The studio is a React page and a small local server. The page does all the heavy work: drawing, sound mixing and video encoding. The server stores files, holds the AI keys and talks to AI services.

```mermaid
flowchart LR
    user(["You"])
    subgraph pc["Your computer"]
        subgraph browser["Browser"]
            page["Studio page<br/>React, PixiJS, Mediabunny"]
        end
        subgraph dev["Vite dev server, localhost:5173"]
            api["Local API<br/>server/"]
        end
        rhubarb["Rhubarb Lip Sync<br/>separate program, optional"]
        repo[("projects/<br/>exports/")]
        home[("User folder<br/>.cartoon-studio/")]
        localai["Ollama, LM Studio<br/>optional"]
    end
    cloud["AI services<br/>OpenRouter, Google AI Studio,<br/>OpenAI and compatible"]

    user --> page
    page -->|"HTTP under /api"| api
    api --> repo
    api -->|"keys, usage record"| home
    api -->|"runs"| rhubarb
    api -->|"with your key"| cloud
    api --> localai
```

A small plug-in in [vite.config.ts](../vite.config.ts) mounts the API under `/api`, so one command starts everything. There is no production server: `npm run build` makes only the page.

| Part | Built with |
| --- | --- |
| Page | React 19 and TypeScript |
| Drawing | PixiJS, preferring WebGL |
| Sound | Web Audio |
| Video | Mediabunny, using the browser's own H.264 and AAC encoders |
| Checking data | Zod, on both sides |
| Server | Node.js, with no web framework |

## 2. Code map

Arrows mean "uses". Only the main ones are shown.

```mermaid
flowchart TB
    subgraph screens["Screens"]
        app["App.tsx"]
        homePage["Home.tsx<br/>NewCartoon.tsx"]
        story["story/<br/>idea to voices"]
        studio["Studio.tsx<br/>editor/"]
        usagePage["ai/UsagePage.tsx"]
    end
    subgraph state["State of the open cartoon"]
        open["projectStore.ts<br/>OpenProject"]
        tasks["ai/tasks.ts<br/>running AI work"]
        player["player.ts<br/>playhead"]
    end
    subgraph core["Core: pure functions, no React"]
        document["document/<br/>schema, edits, layout"]
        elements["elements/<br/>abilities and poses"]
        evaluate["evaluate.ts"]
    end
    subgraph output["Output"]
        stage["stage.ts"]
        sound["soundtrack.ts"]
        exporter["exportVideo.ts<br/>checkExport.ts"]
    end
    aiwork["ai/work.ts<br/>AI jobs"]
    apits["api.ts"]
    server["server/"]

    app --> homePage & story & studio & usagePage
    story & studio --> open & player & aiwork
    aiwork --> tasks & open & apits
    open --> apits
    player --> sound
    studio --> exporter
    story & studio --> stage
    exporter --> stage & sound
    stage --> evaluate
    evaluate --> elements & document
    sound --> document
    aiwork --> document
    apits -->|"/api"| server
    server -->|"shares schema and types"| document
```

| Folder | What is in it |
| --- | --- |
| `src/` | The screens, playback, drawing, sound and export |
| `src/document/` | The project file: schema, timing, edits, upgrades, drawings, and turning AI answers into scenes |
| `src/elements/` | What each kind of element can do, how it is posed and how it is drawn |
| `src/editor/` | The panels of the editor: scene list, preview, timeline and settings |
| `src/story/` | The steps from an idea to a storyboard, and Voices and art |
| `src/ai/` | AI in the page: services, model suggestions, running work, usage |
| `server/` | The local API |
| `server/providers/` | One plug-in for each kind of AI service |
| `tests/` | Vitest tests |
| `scripts/` | The Rhubarb download, the start of the tests, and the check before a release |

The server imports code from `src/document/` and `src/ai/`, so both sides check data with the same schemas. Code it imports must not depend on the browser.

### Screens

The address says what is open, so reloading and bookmarks work.

```mermaid
stateDiagram-v2
    state "Home" as Home
    state "Story steps" as Story
    state "Editor" as Editor
    state "AI usage" as Usage
    [*] --> Home
    Home --> Story: open a cartoon still being made from an idea
    Home --> Editor: open any other cartoon
    Story --> Editor: Edit
    Editor --> Story: Story
    Home --> Usage: AI usage
    Story --> Usage: See all AI usage
    Editor --> Usage: See all AI usage
    Usage --> Home: back, if no cartoon is open
    Usage --> Story: back
    Usage --> Editor: back
    Story --> Home: All cartoons
    Editor --> Home: All cartoons
```

The addresses are `#/project/<id>` for a cartoon and `#/usage` for AI usage. A cartoon stays open while you look at the usage, so AI work on it goes on.

## 3. Rules the code relies on

- **The project is one document.** Everything shown or exported comes from one JSON file. The editor and AI both work by changing it.
- **Projects are never changed in place.** An edit is a pure function that takes a project and returns a new one. Undo, cached layouts and cached sound mixes all depend on this.
- **A picture depends only on the project and the time.** `evaluate(project, t)` must not read clocks, true randomness or earlier frames. Blinking and swaying use repeatable noise instead. This is why preview, scrubbing and export match.
- **AI answers are never trusted.** Each one is checked against a schema, then turned into project content by code that corrects or drops what does not fit.
- **Paid work is not thrown away.** Voices and pictures are saved as soon as they arrive, and requests that may have been charged are not repeated automatically.
- **Keys stay on the server.** The page only learns whether a key is set.

## 4. The project document

The schema in [schema.ts](../src/document/schema.ts) is the definition of a project. This is its shape, with the most important fields:

```mermaid
erDiagram
    PROJECT ||--o{ ELEMENT : "is made of"
    PROJECT ||--|{ SCENE : "plays in order"
    PROJECT ||--o{ ASSET : "stores"
    PROJECT ||--o| STORY : "may come from"
    SCENE }o--|| ELEMENT : "is set in a place"
    SCENE ||--o{ PLACED : "starts with"
    SCENE ||--o{ CLIP : "contains"
    PLACED }o--|| ELEMENT : "puts in the scene"
    CLIP }o--o| ELEMENT : "is about"
    CLIP |o--o{ CLIP : "a line times"
    CLIP ||--o{ LINE_VERSION : "has, if a line"
    LINE_VERSION ||--o| TAKE : "may have"
    TAKE }o--|| ASSET : "plays"

    PROJECT {
        int version "format, now 2"
        int revision "up by 1 on every save"
        string shape "vertical, widescreen, square"
        string activeLanguage
        object ai "model for each job"
    }
    ELEMENT {
        string id
        string kind "one of six"
        string name
        string about "used by AI"
    }
    SCENE {
        string id
        string placeId
        float duration "or null for automatic"
        string transition "cut or fade"
    }
    PLACED {
        string elementId
        float x
        string facing
    }
    CLIP {
        string id
        string type "one of seven"
        object start "at, line, edge"
    }
    LINE_VERSION {
        string language
        string text
        string source "what was translated"
    }
    TAKE {
        string text "what was spoken"
        float duration
        list mouth "shapes with times"
    }
    ASSET {
        string id
        string kind "image or audio"
        string file
    }
    STORY {
        string step
        object script
    }
```

### Elements

What an element can do decides which clips and timeline rows it gets. Each kind says so in its module in `src/elements/`.

| Kind | Speak | Act | Feel | Show | Move | In the scene as |
| --- | :-: | :-: | :-: | :-: | :-: | --- |
| Character | ✓ | ✓ | ✓ | | | Placed |
| Narrator | ✓ | | | | | Only heard |
| Thing | | | | ✓ | ✓ | Placed, or a piece of a place |
| Picture | | | | ✓ | | Placed |
| Text | | | | ✓ | | Placed |
| Place | | | | | | The background |

Camera and sound clips belong to the scene, not to an element.

### Timing

A clip starts at a time in its scene, or relative to the start or end of a line. A line lasts as long as its recording, or an estimate until it has one. [layout.ts](../src/document/layout.ts) works out the real seconds.

```mermaid
flowchart LR
    a["Line A<br/>at 0.6 s"]
    b["Line B<br/>0.4 s after A ends"]
    c["Cheer<br/>1.2 s after A starts"]
    d["Close-up<br/>as B starts"]
    a -->|"end + 0.4"| b
    a -->|"start + 1.2"| c
    b -->|"start + 0"| d
```

When line A gets a longer recording, B, the cheer and the close-up all move by themselves. This also lets each language have its own timing. If a line that others wait for is missing, or lines wait for each other in a circle, plain scene time is used.

### Knowing what is out of date

Nothing is marked as stale. Instead, each result keeps the words it was made from:

- A take whose `text` differs from the line needs a new recording.
- A translation whose `source` differs from the original needs translating again.

### Upgrades

Projects are upgraded when they are read, by [migrate.ts](../src/document/migrate.ts), before the schema check. The original file is set aside before the first save in the new format.

## 5. Editing, undo and saving

Every change, by hand or by AI, goes through `OpenProject.update()` in [projectStore.ts](../src/projectStore.ts).

```mermaid
sequenceDiagram
    actor User
    participant UI as Editor panel
    participant Open as OpenProject
    participant Edit as document/edit.ts
    participant API as Server
    participant Disk

    User->>UI: drags a clip
    UI->>Open: update(change, "drag:…")
    Open->>Edit: change(project)
    Edit-->>Open: new project
    Open->>Open: remember the old one for undo
    Open-->>UI: redraw
    Note over Open: waits until 0.6 s pass<br/>without another change
    Open->>API: PUT /projects/:id with revision 7
    API->>API: check the schema and revision
    API->>Disk: back up, write a temporary file, rename it
    API-->>Open: revision 8
```

- **Undo** keeps earlier projects whole, up to 200. This is cheap, because unchanged parts are shared between them.
- **Merging.** Edits with the same `merge` key within 1.5 seconds become one undo step. Keys that start with `drag:` have no time limit.
- **Failed saves** are tried again every 5 seconds, except when the project was changed in another window. Then the server answers 409 and the user has to reload.

```mermaid
stateDiagram-v2
    [*] --> saved
    saved --> unsaved: edit
    unsaved --> saving: 0.6 s later
    saving --> saved: written
    saving --> unsaved: edited meanwhile
    saving --> error: failed
    error --> saving: 5 s later, unless it is a conflict
```

## 6. From document to picture

Drawing a frame has two halves. The first works out **where everything is** and is pure. The second **puts it on the screen**.

```mermaid
flowchart TB
    project["Project"] --> layout
    time["Time t"] --> evaluate
    subgraph pure["Pure: same input, same result"]
        layout["layoutProject()<br/>clips in real seconds"] --> evaluate["evaluate()<br/>finds the scene at t"]
        evaluate --> pose["poseOf() for each element<br/>position, limbs, face, visibility"]
        evaluate --> pieces["piecePoses()<br/>things in the background"]
        pose --> camera["cameraPose()<br/>shot, target, zoom"]
        pose --> scenepose["ScenePose"]
        pieces --> scenepose
        camera --> scenepose
        evaluate --> fade["fadeAt()"] --> scenepose
    end
    subgraph pixi["Stage: PixiJS"]
        scenepose --> views["Views<br/>built once per look, posed every frame"]
        views --> canvas["Canvas"]
    end
    canvas --> preview["Preview"]
    canvas --> thumbs["Thumbnails and posters"]
    canvas --> video["Video frames"]
```

- A character's pose is worked out from its clips. Walking places the feet by distance covered, not time, so they do not slide.
- The mouth follows the shapes in the take. Lines without a take get a rough, repeatable mouth movement.
- A **view** is rebuilt only when its look changes, such as a new hair colour. Otherwise it only gets a new pose.
- Thumbnails, posters and the storyboard use the same `Stage`, just smaller.

### Layers

From back to front:

| Layer | What is in it | Moves with the camera |
| --- | --- | :-: |
| Backdrop | The base of the background | ✓ |
| `far` | Background pieces level with the characters or farther away | ✓ |
| `behindAll` | Full-screen pictures behind the characters | |
| `behind` | Things behind the characters | ✓ |
| `cast` | Characters | ✓ |
| `front` | Things in front of the characters | ✓ |
| `near` | Background pieces nearer than the characters | ✓ |
| `overAll` | Full-screen pictures in front | |
| `words` | On-screen text | |
| Fade | Black, when a scene fades in or out | |

Background pieces shift less with the camera the farther away they are, which gives a sense of depth.

### Coordinates

There are three spaces:

| Space | Size | Used for |
| --- | --- | --- |
| World | 960 is the middle, 890 is the ground, and an adult is 500 tall | Placing elements |
| Design frame | The short side is always 1080 | What the camera sees, text |
| Output | 720, 1080 or 2160 on the short side | Pixels of the video |

Because of the design frame, changing the resolution never changes the composition.

## 7. Playback and sound

[soundtrack.ts](../src/soundtrack.ts) mixes voices, sounds and music into one buffer that is exactly as long as the cartoon. The preview plays that buffer and the export encodes it.

```mermaid
sequenceDiagram
    actor User
    participant Player
    participant Mix as mixSoundtrack()
    participant Audio as Web Audio clock
    participant Preview
    participant Stage

    User->>Player: Play
    Player->>Mix: project
    Mix-->>Player: one finished buffer
    Player->>Audio: start at the playhead
    loop every screen refresh
        Player->>Audio: what time is it?
        Audio-->>Player: t
        Player-->>Preview: the time changed
        Preview->>Stage: render(t)
    end
```

The picture follows the sound's clock, so the two cannot drift apart. The player lives outside React state, so that playing redraws only what depends on the time. An edit stops playback, because the sound was mixed for the version before it.

## 8. Export and its check

```mermaid
sequenceDiagram
    participant Studio as Studio.tsx
    participant Export as exportVideo()
    participant Stage
    participant Encoder as Mediabunny
    participant Check as checkExport()
    participant API as Server

    Studio->>Export: a snapshot of the project
    Export->>Encoder: the whole soundtrack, as AAC
    loop every frame, 30 a second
        Export->>Stage: render(frame / 30)
        Export->>Encoder: canvas, as H.264
    end
    Encoder-->>Export: MP4 in memory
    Export-->>Studio: the video
    par
        Studio->>API: POST /save-export
        API-->>Studio: exports/name-date.mp4
    and
        Studio->>Check: the video and the same project
        Check->>Check: decode it again
        Check->>Stage: draw the same moments
        Check-->>Studio: pass or fail for each check
    end
```

The check in [checkExport.ts](../src/checkExport.ts) compares size, length and sound length. It also compares about 60 frames at most with the preview. Each must look more like its own moment than like the moments just before and after it, which would reveal a frame out of place.

The **sync test** on the home page adds a flash and a beep every second. The check then also measures the gap between sound and picture.

## 9. From idea to cartoon

`story.step` in the project records how far a cartoon has come. Steps that were reached stay open, so the user can go back.

```mermaid
stateDiagram-v2
    [*] --> idea
    idea --> script: Writer answers
    script --> script: rewrite with a note
    script --> models: approved
    models --> storyboard: Director answers
    storyboard --> storyboard: plan again
    storyboard --> voices: approved
    voices --> done: Open in the timeline
    done --> [*]
```

AI fills in simple forms, defined in [replies.ts](../src/ai/replies.ts). It never writes project data itself. For example, the Director says "left" or "far right", not coordinates. [storyboard.ts](../src/document/storyboard.ts) turns the forms into a valid project:

```mermaid
flowchart TB
    idea["Idea, tone,<br/>length, language"] --> writer{{"Writer"}}
    writer --> script["Script<br/>characters, places, lines"]
    script -->|"applyScript()"| p1["Project with a script"]
    p1 --> director{{"Director"}}
    director --> board["Storyboard<br/>positions, moves, faces, shots"]
    board -->|"applyStoryboard()"| p2["Scenes with clips"]
    p2 --> make{{"Voice,<br/>Background artist"}}
    make -->|"setTake()<br/>setPainting()"| p3["Finished cartoon"]
```

`applyStoryboard()` corrects common slips. It adds speakers the Director forgot, moves apart people who stand on the same spot, and gives walks enough time.

Ids carry over from the script to the scenes. This is how voices and paintings that still fit survive when the storyboard is made again. Things, pictures and text in a scene are kept too, since AI is not told about them.

**Ask AI to change this scene** works the same way. `describeScene()` writes the scene as a form, the Director returns it changed, and `applyScene()` puts it back, along with everything AI was not shown.

## 10. How an AI request runs

This is a text job, such as writing a script:

```mermaid
sequenceDiagram
    participant Page as ai/work.ts
    participant Tasks as ai/tasks.ts
    participant Story as server/story.ts
    participant Ai as server/ai.ts
    participant Provider as providers/
    participant Service as AI service
    participant Log as usage.jsonl

    Page->>Tasks: run("script", work)
    Tasks->>Story: POST /api/ai/story
    Story->>Story: check the input, build the prompt and schema
    Story->>Ai: structured(choice, ask)
    Ai->>Provider: generateText()
    Provider->>Service: request with the key
    Service-->>Provider: answer
    Provider-->>Ai: text and what it used
    Ai->>Log: note the request
    Ai->>Ai: check the answer against the schema
    opt it does not fit
        Ai->>Service: say what is wrong, once, through the provider
        Service-->>Ai: corrected answer
        Ai->>Log: note this request too
    end
    Ai-->>Page: checked value and price
    Page->>Page: apply as one undoable change
```

- **Schemas.** If a service refuses a schema, the request is sent again with the schema described in words.
- **Tasks** belong to the open cartoon, not to a screen, so work goes on while the user looks at something else.
- **Cancel** aborts the page's request. The server notices the closed connection and stops its own request to the service.
- **Retries.** Only answers 429 and 503 are tried again, up to three attempts in all, because they mean that the work was not done. Anything else could charge twice.

### Provider plug-ins

Every service is reached through the same interface, `ProviderAdapter`:

```mermaid
classDiagram
    class ProviderAdapter {
        <<interface>>
        info
        test()
        listModels()
        generateText()
        generateSpeech()
        generateImage()
    }
    ProviderAdapter <|.. OpenRouter
    ProviderAdapter <|.. GoogleAiStudio
    ProviderAdapter <|.. OpenAiCompatible
    ProviderAdapter <|.. Demo
    class OpenRouter {
        prices and test scores in its model list
    }
    class GoogleAiStudio {
        prices from knownModels.ts
    }
    class OpenAiCompatible {
        any address
        OpenAI, Groq, DeepSeek, Ollama, LM Studio
    }
    class Demo {
        offline and free
        same answer every time
    }
```

The three real services share [http.ts](../server/providers/http.ts), which handles time limits, retries, size limits and clear error messages.

## 11. Voices and lip-sync

`make()` in [work.ts](../src/ai/work.ts) makes everything that is missing. It runs three voices at a time, but only one painting, so that each painting can be matched to an earlier one. After a failure nothing new is started, and what is finished is kept.

```mermaid
sequenceDiagram
    participant Page as ai/work.ts
    participant API as Server
    participant Service as AI service
    participant Disk as assets/
    participant Rhubarb

    Page->>API: POST /projects/:id/ai, job "voice"
    API->>Service: the words and the voice
    Service-->>API: sound
    API->>Disk: save it at once
    API-->>Page: file name and price
    Page->>API: fetch the file
    Page->>Page: decode, find where the talking ends
    Page->>API: POST /ai/lipsync, 16 kHz WAV
    alt Rhubarb is set up
        API->>Rhubarb: run on the WAV
        Rhubarb-->>API: mouth shapes with times
        API-->>Page: shapes
    else missing, or it fails
        API-->>Page: null
        Page->>Page: open the mouth by loudness
    end
    Page->>Page: setTake()
```

Rhubarb recognises words only in English. For other languages it goes by the sounds alone.

The mouth uses nine shapes, named A to H and X like in Rhubarb. The user can correct them in the timeline.

## 12. Drawings

Things can be drawn from simple shapes by a text model. A drawing is stored inside the project as numbers, colours and curves, never as SVG text, so it cannot run or load anything.

```mermaid
flowchart TB
    ask["Create with AI<br/>or Change with AI"] --> server["server/drawings.ts<br/>prompt and schema"]
    server --> reply["Answer: colours and shapes.<br/>For a change, only what is different"]
    reply --> check{"Passes the checks in<br/>document/drawing.ts?"}
    check -->|"no, first time"| server
    check -->|"no, second time"| fail["Error message"]
    check -->|"yes"| proposal["Proposal<br/>kept in sessionStorage"]
    proposal --> user{"User decides"}
    user -->|"Keep"| project["Saved in the project,<br/>one undo step"]
    user -->|"Discard"| gone["Dropped"]
```

For a change, `changedDrawing()` applies the difference to the old drawing, so every shape the AI does not mention stays exactly the same. Proposals survive reloading the page, because they have been paid for.

[path.ts](../src/document/path.ts) reads path data once for the preview, the export and the page, so holes and curves look the same everywhere.

## 13. Choosing models

Each cartoon stores one model per job. Suggestions follow fixed rules, not AI:

```mermaid
flowchart TB
    project["Project"] --> needs["needsOf()<br/>lines, speakers, languages, places"]
    services["Your services"] --> models["Model lists<br/>prices, scores, abilities"]
    needs --> fit["fitOf()"]
    models --> fit
    fit --> able{"Can it do the job?"}
    able -->|"no"| out["Left out, with the reason"]
    able -->|"yes"| scored{"Is any of them rated?"}
    scored -->|"yes"| aim["Best quality: highest score<br/>Good value: cheapest that is nearly as good as the best<br/>Lowest cost: cheapest that is good enough"]
    scored -->|"no"| cheapest["Cheapest with a known price,<br/>with a warning"]
    aim --> suggestion["Suggestion with reasons<br/>and estimated price"]
    cheapest --> suggestion
```

| Job | Kind of model | Compared by |
| --- | --- | --- |
| Writer, Director, Translator | Text | Artificial Analysis intelligence index |
| Drawing artist | Text | Design Arena, SVG |
| Voice | Speech | Design Arena, voices |
| Background artist, Illustrator | Image | Design Arena, pictures |

In `ModelInfo`, a missing value means "not known", never "no". Unknown facts are shown as warnings and never count in a model's favour. Nothing uses the Illustrator yet.

## 14. Usage and prices

```mermaid
flowchart LR
    request["A request that may<br/>have cost something"] --> gave{"Did the service<br/>say what it charged?"}
    gave -->|"yes"| exact["Exact price"]
    gave -->|"no"| free{"Is the model free?"}
    free -->|"yes"| zero["$0"]
    free -->|"no"| rates{"Are the amounts and<br/>list prices known?"}
    rates -->|"yes"| estimate["Estimate,<br/>marked as such"]
    rates -->|"no"| unknown["Not known"]
    exact & zero & estimate & unknown --> log[("usage.jsonl")]
    log --> page["AI usage page"]
    log --> cost["Cost of this cartoon"]
```

- Failed and cancelled requests are noted too, since they may be charged. The demo is not.
- The record holds the cartoon, job, model, amounts and price, but never what was asked or answered.
- Cartoons from before this record hold their own costs in `spending`. The server adds them in when it lists usage.
- Google's list of models has no prices, so they are written down in [knownModels.ts](../server/providers/knownModels.ts), with the date they were last checked. **Update that file when Google changes its models or prices.**

## 15. Server and API

```mermaid
flowchart LR
    page["Page"] --> guard{"Own page<br/>on localhost?"}
    guard -->|"no"| refuse["403"]
    guard -->|"yes"| routes["index.ts<br/>routes"]
    routes --> projects["projects.ts<br/>ProjectStore"]
    routes --> settings["settings.ts<br/>SettingsStore"]
    routes --> story["story.ts<br/>drawings.ts"]
    routes --> ai["ai.ts<br/>Ai"]
    routes --> lipsync["lipsync.ts"]
    routes --> usage["usage.ts<br/>UsageLog"]
    story --> ai
    ai --> settings
    ai --> projects
    ai --> usage
    ai --> providers["providers/"]
```

All addresses are under `/api`. Errors are JSON with an `error` message meant for the user.

| Address | What it does |
| --- | --- |
| `GET /projects`, `POST /projects` | List or create cartoons |
| `GET`, `PUT`, `DELETE /projects/:id` | Read, save or move to the trash |
| `POST /projects/:id/restore`, `POST /projects/:id/duplicate` | Bring back or copy |
| `POST /projects/:id/assets`, `GET /projects/:id/assets/:file` | Store or read a picture or sound |
| `POST /projects/:id/ai` | Make a voice or picture for a cartoon |
| `POST /save-export?name=` | Save an MP4 in `exports/` |
| `GET /ai` | Services and settings, without keys |
| `POST /ai/connections`, `PUT`, `DELETE /ai/connections/:id` | Add, change or remove a service |
| `POST /ai/connections/:id/test` | Check a service for free |
| `GET /ai/connections/:id/models?kind=` | List `text`, `speech` or `image` models |
| `PUT /ai/last-writer` | Remember the writer for the next cartoon |
| `GET /ai/usage?project=` | The record of requests, for one cartoon or all |
| `POST /ai/story?project=` | Scripts, storyboards, scenes, translations and drawings |
| `POST /ai/lipsync` | Mouth shapes for a recording |
| `POST /ai/try` | A sample from a model, not saved |

## 16. Files on disk

```text
<repository>/
  projects/
    <id>/
      project.json        the document
      project.v1.json     only if it was upgraded from version 1
      assets/             pictures and sounds, under random names
      backups/            earlier copies, named by time
    .trash/               deleted cartoons
  exports/                finished videos
  tools/rhubarb/          lip-sync program

<user folder>/.cartoon-studio/
  settings.json           AI services and keys
  usage.jsonl             one line for each AI request
```

- Projects and settings are written to a temporary file and then renamed, so a crash never leaves half a file.
- Saves to one project run one after another, so the revision check cannot race.
- A damaged settings file is reported, not replaced, because starting afresh would wipe the keys.

The browser keeps only small things: panel sizes in `localStorage`, and drawings that wait for an answer in `sessionStorage`.

## 17. Security

The server has no login. It is meant for one person on one computer, and protects itself like this:

- **Only the studio's own page may use the API.** The server checks the `Host`, `Origin` and `Sec-Fetch-Site` headers, so other websites open in the same browser are refused.
- **Paths are limited.** Project ids and file names must match strict patterns, so they cannot point outside the projects folder.
- **Uploads** must be one of the known picture and sound types.
- **Keys** are stored as plain text in the user folder and never sent to the page. They are removed from error messages.
- **A key belongs to one address.** Changing a service's address forgets its key. A key is not accepted for an unencrypted address outside this computer or the home network.

Do not expose the dev server to a network. These checks do not replace a login.

## 18. Limits and timings

| What | Value | Where |
| --- | --- | --- |
| Frame rate | 30 per second | [layout.ts](../src/document/layout.ts) |
| Sound | 48 kHz stereo | [soundtrack.ts](../src/soundtrack.ts) |
| Undo steps | 200 | [projectStore.ts](../src/projectStore.ts) |
| Save after an edit | 0.6 s | [projectStore.ts](../src/projectStore.ts) |
| Backups | 10, at least 2 minutes apart | [projects.ts](../server/projects.ts) |
| Largest upload | 100 MB | [index.ts](../server/index.ts) |
| Largest project | 20 MB of JSON | [index.ts](../server/index.ts) |
| Model lists remembered | 10 minutes | [ai.ts](../server/ai.ts) |
| Attempts at a rate-limited request | 3, waiting at most 30 s each time | [http.ts](../server/providers/http.ts) |
| Voices made at once | 3 | [work.ts](../src/ai/work.ts) |
| Longest lip-sync | 3 minutes | [lipsync.ts](../server/lipsync.ts) |
| Shapes and colours in a drawing | 150 and 16 | [drawing.ts](../src/document/drawing.ts) |

## 19. Extending the studio

**An AI service.** Services that work like OpenAI need no code: add them as an OpenAI-compatible service. For others, write a `ProviderAdapter` (see [types.ts](../server/providers/types.ts)) and list it in [index.ts](../server/providers/index.ts). The settings form is built from its `info.fields`. Use `call` or `callJson` from [http.ts](../server/providers/http.ts), and `charged` from [used.ts](../server/providers/used.ts), so that unusable answers are still counted.

**A kind of element.**

1. Add it to the schema in [schema.ts](../src/document/schema.ts).
2. Write its module in `src/elements/` and list it in [index.ts](../src/elements/index.ts).
3. If it can be seen, add a way to draw it in [views.ts](../src/elements/views.ts).
4. Add its settings to [ElementSettings.tsx](../src/editor/ElementSettings.tsx).
5. Add its starting values to `makeElement` in [templates.ts](../src/document/templates.ts).

The type checker points out most of what is missing.

**An action on an element.** Add it to [elementActions.ts](../src/editor/elementActions.ts). The bar in the picture and all the menus use that list.

**A change to the project format.** An optional new field needs no upgrade. For any other change:

1. Raise `SCHEMA_VERSION` in [schema.ts](../src/document/schema.ts).
2. Add a step to [migrate.ts](../src/document/migrate.ts) that turns the previous version into the new one.
3. Add a test with a project in the old format.

## 20. Tests

```sh
npm run typecheck
npm test
```

| Tests | What they cover |
| --- | --- |
| `document`, `edit`, `drawing` | The project file, edits and drawings |
| `elements`, `evaluate` | Poses and pictures at a given time |
| `story` | Turning AI answers into scenes |
| `ai`, `models`, `usage` | Providers, suggestions and prices |
| `server` | Saving, backups, the trash and assets |
| `lipsync` | Rhubarb. Skipped if it is not set up, except on GitHub |
| `start` | Starting the tests from a small drive letter |
| `documents` | Links, totals, IDs and test names in the documents |
| `releases` | What a version needs before it can be released |

The tests use temporary folders and stand-ins for the AI services, so they need no keys and cost nothing. Drawing and exporting need a browser and are not covered. The check after each export and the sync test help there.

GitHub runs all of this after every push and for pull requests. See [Automatic checks](features/19-automatic-checks/plan.md).
