# User guide

How to make a cartoon with 2D Cartoon Studio. To install and start it, see the [readme](../README.md#getting-started).

- [Start a cartoon](#start-a-cartoon)
- [From an idea to a cartoon](#from-an-idea-to-a-cartoon)
- [The editor](#the-editor)
- [Elements](#elements)
- [Languages](#languages)
- [Export](#export)
- [AI services and models](#ai-services-and-models)
- [AI and privacy](#ai-and-privacy)
- [Saving, undo and deleted cartoons](#saving-undo-and-deleted-cartoons)

## Start a cartoon

Choose **New cartoon** on the home page, then a name, a shape, a resolution and a way to start:

| Start with | What you get |
| --- | --- |
| An idea | AI writes and stages the cartoon, and you approve each step |
| A sample | Two finished scenes to change |
| An empty scene | Two characters and no clips |

You can change the resolution later, but not the shape.

## From an idea to a cartoon

You can go back to any earlier step. Undo and redo work in all of them.

1. **Idea.** Say what the cartoon is about, and pick a tone, a length (15 seconds to 2 minutes) and the language to write in.
2. **Script.** Edit the characters, places and lines yourself, or ask the writer for a change, such as "Make the ending funnier".
3. **Models.** The studio works out what the script needs and suggests a model for each job, with reasons and an estimated price. Choosing costs nothing.
4. **Storyboard.** See a picture for every line, and choose one to watch from there. You can ask the director to plan it differently. Making the storyboard again replaces the scenes, including changes you made in the editor.
5. **Voices and art.** Choose who sounds like what, then make the voices and backgrounds. The studio says how many requests it will send before it sends them.
6. **Edit.** Fine-tune everything on the timeline and export the video.

If a request fails or you cancel while voices and backgrounds are being made, whatever was finished is kept.

## The editor

- **Left:** the scenes, and the elements that are in this scene or elsewhere in the cartoon. Drag scenes to reorder them.
- **Middle:** the picture. Select an element to get a bar with its tools. Drag characters and things to move them, and drag the corners of a thing to resize it.
- **Right:** settings for whatever is selected.
- **Bottom:** the timeline. Drag clips to move them and drag their ends to trim them. Lines cannot be trimmed: they last as long as they take to say.

You can drag the edges of the settings panel and the timeline to resize them.

### Clips

| Clip | What it does |
| --- | --- |
| Line | A character or narrator speaks |
| Action | A character walks, turns, waves, points, nods, shakes their head, jumps, cheers or thinks |
| Expression | A character looks neutral, happy, sad, angry, surprised or worried |
| Show | Something is in view only during the clip. It can fade, pop or slide in and out |
| Move | A thing moves or changes size |
| Camera | A wide, medium or close-up shot, which can follow a character or thing. It holds until the next camera clip |
| Sound | Your own sound file |

Music has its own row and plays through the whole cartoon.

Under **Timing**, a clip can start at a set time, or with or after a line. A clip tied to a line moves with it, so the scene still fits when a voice is longer or shorter than expected.

### Ask AI to change a scene

Select a scene and describe the change under **Ask AI to change this scene**, such as "Add a close-up on the last line". It is applied as one step that you can undo.

### Keyboard

| Keys | What they do |
| --- | --- |
| Space | Play or pause |
| ← → | One frame back or forward |
| Shift + ← → | One second back or forward |
| Home, End | Start or end of the cartoon |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z, Ctrl + Y | Redo |
| Ctrl + D | Duplicate the selected clip |
| Delete | Delete the selected clip, or take the selected element out of the scene |
| Ctrl + wheel | Zoom the timeline |
| Alt while dragging | Move freely, without snapping |
| Esc | Leave a text box, or let go of what is selected |
| ? | Show the shortcuts |

You can also right-click an element to see what you can do with it, double-click words in the picture to change them, and double-click a track to add a clip.

## Elements

Everything in a cartoon is an element. Use **Add** next to "In this scene" to make one. The same element can be used in several scenes.

| Element | What it is |
| --- | --- |
| Character | Someone who walks, acts and speaks. You choose their hair, build, height, colours, glasses and beard |
| Narrator | A voice over the picture |
| Thing | A car, a tree, an animal: it can be placed, moved and resized |
| Picture | A picture that fills the frame, still or slowly moving |
| Text | A title, date, fact or label on screen |
| Place | A background, with things in it at different depths if you like |

**Remove from this scene** keeps the element in the cartoon. **Delete everywhere** takes it out of every scene.

You can use your own PNG, JPEG and WebP pictures, and MP3, WAV, OGG, M4A and FLAC sounds, up to 100 MB each.

### Draw a thing with AI

Give the thing a name or description and choose **Create with AI**. You see the drawing first, and it is used only if you choose **Keep**. After that you can:

- ask for a change in words, which leaves all other parts as they were
- recolour each named part yourself

AI cannot paint detailed things or full-screen pictures yet. Use a drawing or your own picture for those. This is also why the Illustrator, on the Models page, is not used for now.

## Languages

In **Voices and art**, add a language and choose **Translate**. Lines and on-screen text are translated in one request. Then make the voices for that language. Until a line is translated, the original is shown.

Once there is more than one language, a list at the top of the editor sets which one you see, hear and export. If you change a line afterwards, the studio marks its voice and translations as out of date.

Not every voice model speaks every language. The studio warns you when a model does not list yours.

## Export

Choose **Export video**. It exports the language you are viewing and saves an MP4 in the `exports/` folder. You can go on editing in the meantime.

The studio then decodes the video and checks its size, its length and its sound, and compares some of its frames with the preview. If a check fails, it says which one. Lines without a voice are silent in the video, and the studio tells you if there are any.

If you suspect that sound and picture drift apart on your computer, open the sync test at the bottom of the home page and export it. It measures the gap between flashes and beeps.

## AI services and models

Choose **AI services** on the home page and add one:

| Service | What you need |
| --- | --- |
| OpenRouter | A key from openrouter.ai/keys. It gives you models from many companies. Set a credit limit on the key |
| Google AI Studio | A key from aistudio.google.com/apikey. It has a free tier |
| OpenAI-compatible | An address, and usually a key. Ready-made choices are OpenAI, Groq, DeepSeek, Ollama and LM Studio |

**Test** checks the address and key and is free. **Try it** makes a short sample with a model, which may cost a little.

Each cartoon has its own model for each job:

| Job | What it does |
| --- | --- |
| Writer | Writes the script |
| Director | Plans the scenes, and changes a scene when you ask |
| Translator | Translates lines and on-screen text |
| Voice | Speaks the lines |
| Background artist | Paints the places |
| Drawing artist | Draws things and changes the drawings |
| Illustrator | Not used yet |

Choose **Models** in the editor to change them. Suggestions follow fixed rules, not AI. You can ask for good value, best quality or lowest cost.

### What it costs

**AI usage** on the home page adds up your requests by cartoon, model and job. It includes failed and cancelled requests, since a service may charge for those too.

When a service does not say what it charged, the studio works out the price from list prices and says "about". Your bill may be lower, for example on a free plan. If no price is known, the request is counted but left out of the total. Your service's own bill is always the one that counts.

## AI and privacy

Nothing from a cartoon leaves your computer until you ask AI to do something. The studio does contact the services you added to check your key and list their models. When you ask for something, it sends only what that job needs to the service you chose:

| Job | What is sent |
| --- | --- |
| Writer | Your idea, tone, length, language and video shape. For a rewrite, also the current script and your note |
| Director | The script, or the scene you want changed, with the characters and your note |
| Translator | The lines and on-screen text, with the names of the speakers |
| Voice | The words of the line |
| Background artist | The description of the place and the art style. With some models, also an earlier background, so that the styles match |
| Drawing artist | The name, description and art style of the thing. For a change, also its drawing |

What a service does with this is up to that service. The studio asks Google not to store requests, but on its free tier Google may still use them to improve its products. With Ollama or LM Studio on your own computer, the requests stay there.

Your keys and the record of requests are in the `.cartoon-studio` folder in your user folder. The record holds the cartoon, job, model, amounts and price, but never what was asked or answered. The keys are plain text, so do not share that folder.

## Saving, undo and deleted cartoons

Every change is saved about half a second after you make it. You can undo up to 200 steps, until you close the cartoon.

The studio also keeps up to 10 earlier copies in `projects/<cartoon>/backups/`, at least two minutes apart.

Deleting a cartoon moves it to `projects/.trash/`. Choose **Undo** in the message that appears to bring it back. Later, move its folder back into `projects/` yourself. The studio never empties the trash.
