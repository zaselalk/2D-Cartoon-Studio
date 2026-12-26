# Vision

**2D Cartoon Studio is a free, open source studio that lets anyone with an idea make a short 2D cartoon worth watching. It runs on your own computer. AI does the work, and you make the decisions.**

Every spec should serve something on this page. See also the [requirements](requirements.md), the [tech stack](tech-stack.md) and the [roadmap](roadmap.md).

## The problem

A one-minute cartoon needs a writer, a director, voice actors, artists and an animator. AI can now do parts of each job, but using it directly leaves gaps:

- **Video generators give a finished clip, not a project.** To change one line or one face, you generate again and get something else.
- **Separate tools do not fit together.** Script, voices, pictures and editing live in different places, and characters change from one picture to the next.
- **Closed services own the process.** They choose the models, set the prices and keep your work on their computers.
- **Costs and claims are hard to check.** The bill comes later, and a cartoon about something real can sound right and be wrong.

## Who it is for

**People who make cartoons**

- Solo creators of short videos for YouTube Shorts, TikTok and Reels, who have ideas and taste but do not animate
- Teachers and others who explain real things, and must get the facts right
- People who publish in several languages, or in one that most tools serve poorly

**People who build on it**

- Developers who want to add an AI service, a kind of character or a new action
- Anyone who wants to see how it works, fix it or shape it to their own needs

When the two want different things, the people who make cartoons come first.

## What we promise

| Promise | How the studio keeps it |
| --- | --- |
| **Everything stays editable** | A cartoon is made of scenes, elements and clips. Any word, pose or shot can be changed by hand. |
| **You approve each step** | Idea, facts, script, models, storyboard, voices and art. You can always go back. |
| **It looks like one cartoon** | One art guide goes with every request for art, and a library keeps people and places the same from one cartoon to the next. |
| **Facts come first** | A cartoon about something real starts with facts you approve, and each line shows which ones it uses. |
| **It works without sound** | Captions, and a director who plans what each line shows. |
| **Costs are in view** | Prices before you ask, and one record afterwards. |
| **It is yours** | Your cartoons and keys stay on your computer, in ordinary files. You choose the AI service, or run one yourself. |

## What open source means here

- **Free to use, study, change and share.** The whole studio is open, not a smaller version of it.
- **No account and no tracking.** The studio contacts only the AI services you add.
- **No tie to one company.** Every AI service is a plug-in, and models on your own computer count as much as paid ones.
- **Free to try and to work on.** The offline demo and all the tests need no key and cost nothing.
- **Built in the open.** The vision, the roadmap and the specs are in the repository, so anyone can see what is planned and why, and suggest something better.
- **Made to be extended.** Services, elements and actions each have one clear place to add a new one.

## Principles

When two of these conflict, the higher one wins.

1. **Never lose someone's work, or anything they paid for.** Save at once, keep backups, make every change undoable.
2. **The person decides.** AI proposes, the person keeps or discards. The studio never spends money unasked.
3. **Private by default.** Nothing from a cartoon leaves the computer until the user asks AI to do something, and then only what that job needs.
4. **What you see is what you export.** Preview and video come from the same code, and every export is checked.
5. **Never promise what cannot be shown.** AI is told exactly what the studio can stage.
6. **Say what is not known.** An unknown price or a fact without a source is marked, never guessed.
7. **Simple first, detailed when wanted.** The steps lead to a finished cartoon. The timeline is there for those who want more.
8. **Easy to understand.** Plain words, few dependencies and clear documents, so that a newcomer can find their way.

## What it will not be

- **A text-to-video generator.** Models make parts. The studio puts them together.
- **A professional animation tool** with hand-drawn frames, free rigging and curve editors.
- **A 3D or live-action tool.**
- **A hosted service** with accounts. It is a program that people run themselves.

## What success looks like

| Goal | How to measure it |
| --- | --- |
| A newcomer exports a first video within 15 minutes of downloading the studio, without a key | Watch someone follow the readme |
| A one-minute cartoon takes less than an hour, from idea to export | Time five cartoons |
| Most storyboards need only small fixes | Count the scenes changed by hand before export |
| The price shown beforehand is close to the real one | Compare it with the AI usage page |
| A returning character looks the same in the next cartoon | Compare cartoons made with the library |
| A new contributor can make a change and test it in one evening | Ask the first contributors |

And always: every export passes its own check, and every cartoon made in an earlier version still opens.
