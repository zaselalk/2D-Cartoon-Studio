# F06 Characters: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. A character is a puppet made of simple shapes. Its pose at a moment is worked out from its clips.
2. A walk places the feet by the distance covered, not by time, and bends the legs to reach them.
3. Blinking and swaying use repeatable noise, so that every frame can be drawn again exactly.
4. What AI draws to be worn is a drawing in the space of the head or the body, within limits taken from the measurements of the puppet.

## Decisions

| Decision | Why |
| --- | --- |
| Poses are worked out, not recorded | They fit every build, height and length of clip |
| Clothes are drawn as shapes | They can be recoloured, and move with the puppet |

## Where it is

| File | What it does |
| --- | --- |
| [src/elements/character.ts](../../../src/elements/character.ts) | Poses from clips |
| [src/elements/puppet.ts](../../../src/elements/puppet.ts) | The view from the side |
| [src/elements/front.ts](../../../src/elements/front.ts) | The view from the front |
| [src/document/parts.ts](../../../src/document/parts.ts) | What can be worn |
| [src/editor/WearSettings.tsx](../../../src/editor/WearSettings.tsx) | Drawing and keeping it |

## Main commits

- `74cec54` Add cartoon studio with data-driven scenes and MP4 export (2026-12-23)
- `e775c2b` Draw hair, hats and tops for characters (2026-12-24)
- `80e4b18` Let characters look at us (2026-12-24)
- `419b746` Let characters and backgrounds move in every direction (2026-12-24)

## Known limits

- Six faces and nine actions make characters look alike ([R17](../../requirements.md#r17-more-ways-to-move-and-to-feel)).
- Two characters can come out of a script in the same clothes ([R16](../../requirements.md#r16-no-silences-and-nobody-hidden)).
