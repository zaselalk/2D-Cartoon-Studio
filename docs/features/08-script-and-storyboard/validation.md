# F08 Script and storyboard: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F08.1 | [ai](../../../tests/ai.test.ts) | goes from an idea to a storyboard and a translation with the demo<br>refuses scripts whose speakers do not exist |
| F08.2 | [facts](../../../tests/facts.test.ts) | has a narrator, things, pictures, words and places, and says what it needs |
| F08.3 | [story](../../../tests/story.test.ts) | keeps the ids of what a rewrite leaves alone |
|  | [facts](../../../tests/facts.test.ts) | keeps the same things when it is written again |
| F08.4 | [story](../../../tests/story.test.ts) | knows a script that came out too short |
|  | [guide](../../../tests/guide.test.ts) | is listed when nothing shows it<br>can be added or let go |
| F08.5 | [story](../../../tests/story.test.ts) | stages every line in order without overlaps<br>survives directions that make little sense |
|  | [facts](../../../tests/facts.test.ts) | shortens what would never fit and forgives names it does not know |
| F08.6 | [story](../../../tests/story.test.ts) | keeps voices, looks and paintings that still fit when staged again |
|  | [facts](../../../tests/facts.test.ts) | keeps pictures and what the user added when staged again |
| F08.7 | [watchable](../../../tests/watchable.test.ts) | finds the lines of "%s" and gives each something to see<br>forgives a director who shows what there is not |
| F08.8 | [story](../../../tests/story.test.ts) | changes nothing when AI returns the scene as it was<br>keeps sounds, camera places and other languages, and ties new clips to lines |
|  | [facts](../../../tests/facts.test.ts) | gives AI one scene with everything in it, and takes it back unchanged |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F08.1 | Make a cartoon with the demo, from idea to editor. | Every step can be finished without a key. | |
| F08.9 | Go back from the storyboard to the idea, forward again, and undo a few times. | Nothing is lost, and undoing a step leads back to the one before. | |

## Gaps

No automatic test covers F08.9. It rests on the checks by hand.
