# F04 Export: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F04.6 | [ready](../../../tests/ready.test.ts) | has nothing to say about a finished cartoon<br>finds lines without a voice, with other words, and with none<br>names what is not made yet<br>notices a thing that is cut off, and moves it in<br>notices someone who has walked away and still speaks<br>knows a voice made for another language |
| F04.7 | [ready](../../../tests/ready.test.ts) | leaves alone what waits outside, glides in or is larger than the picture |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F04.1 | Export the sample in each shape, and once in 4K. | Each plays in an ordinary video player, in the right shape and size. | |
| F04.2 | Look in `exports/` afterwards, and choose “Download a copy”. | The video is there, named after the cartoon and the time. | |
| F04.3 | Open the list of checks in the window that appears. | Every check says “Pass”. | |
| F04.4 | Open the sync test at the bottom of the home page and export it. | “Flashes on time” and “Beeps match flashes” pass. | |
| F04.5 | Start an export, change a line, then export again and cancel. | The first video has the old line. The second stops and leaves no file. | |
| F04.6 | Choose a finding in the list, then a fix where one is offered. | The editor goes to the right moment, and the finding disappears after the fix. | |
| F04.8 | Export in a browser without H.264 or AAC encoding. | A message says what the browser cannot encode. | |

## Gaps

No automatic test covers F04.1, F04.2, F04.3, F04.4, F04.5 and F04.8. They rest on the checks by hand.
