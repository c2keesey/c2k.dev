# The design system

How things on c2k.page are put together. `docs/design-direction.md` is Chris's own record and outranks this file. The parts live in `src/components/showcases/kit.tsx`, `demo-kit.tsx`, `src/components/ui/` and `src/styles/app.css`. When this file and the code disagree, fix whichever is wrong.

It covers the project cards, which is where the site had drifted. The map, the legend and the landmarks keep their own rules in `CLAUDE.md`.

## The idea

There were two kinds of card. The newer ones were live demos: custom, animated, smooth. The older ones were spec sheets with clear tinted buttons. Chris picked what to keep from each (2027-01-01): the motion of the new ones, the flat, see-through controls of the old ones.

So every card is a **live demo behind glass controls**:

1. The demo is running when the card opens. Nobody has to press anything to see what the project does.
2. One sentence says what it is doing right now.
3. What a visitor can press is tinted glass, in the project's color.
4. It ends the same way: when it was made, and where to go next.

Each demo is built for its project and looks like nothing else on the site. The frame around it is always the same. That is the whole trick: **custom inside, identical outside.**

## A card, top to bottom

| Part | Component | Rule |
|---|---|---|
| Frame | `ShowcaseShell` | Sets `--tint`. Radius 12, padding 28. No card draws its own. |
| Name and tag | `ShowcaseHeader` | The name as it is in `projects.ts`, in the tint. Only MAIA has a logo. |
| Title and controls | `ShowcaseTitle` | What the demo shows, in a few words. Pause is always last on the right. |
| Caption | `ShowcaseCaption` | What is happening right now. It changes with the demo. Its room is reserved, so nothing below it moves. |
| The demo | yours | Drawn straight on the card. |
| Foot | `ShowcaseFacts` | "Built in 2021", or "Since 2024" for one that is still going, then up to two links as glass buttons. `note` says so when a demo is recorded or simulated and could pass for live. |

**No lists of languages or tools**, on a card or on the map. Chris took them off every project: they read like a resume. A tool can come up in a sentence when it is part of the story.

There is no fixed paragraph. If a fact matters, the demo shows it or the caption says it at the right moment.

**No boxes around a demo.** The one exception is something that makes its own light, such as LEDs, a video or a deck's display: that is a `ShowcaseScreen`, dark in both themes. A drawing of an app does what the app does. Chris's terminal follows the computer between light and dark, so the one in Dotfiles follows the page.

**Keep it to one idea.** A demo shows one thing from start to end and goes round again. Parley used to juggle three sessions, and Chris asked for "like one loop".

Flux Gauntlet keeps the card it had before this system, at Chris's request. Do not rebuild it.

Two cards are not demos of one thing. Small Projects is a list, each line opening into its own text and link. UC Berkeley ends with his classes instead of the foot.

## The demo

- **It plays by itself** and loops, with a `PauseToggle`. A `StepLoop` (`step-loop.ts`) and `useDemoCanvas` do the clock, the pausing and the theme's colors. Look at `spotify-dl.tsx` for the pattern.
- **A visitor can take over.** Pressing something acts at once, and the demo carries on from there by itself after a while.
- **It is true.** Real keymap, real songs, real numbers, the real algorithm. Say in `note` when it is a recording or a simulation.
- **Smooth at 60 frames a second.** Move with transforms, opacity or canvas. Ease with `ease-snap`. Nothing jumps, pops or resizes the card while it plays.
- **Text resolves.** Words that change are `Decoded`, not faded.
- **Reduced motion** gets a good still frame, and the controls still work.
- **It ends with the card.** A closed card is unmounted, so clear timers and listeners when it goes.

## Glass

**Glass is flat.** It is a clear tint and a hairline, like a pane seen straight on. No gradient, shine, edge light, shadow or sinking when pressed: Chris saw a version with those and found it too "3D or raised". The same goes for anything inside a demo that looks like a control, such as a keycap.

Everything that can be pressed on a card is glass, and nothing else is.

- `<Button variant="glass" size="card">` for words, `size="card-icon"` for an icon.
- `GlassTabs` to pick one of a few: one flat strip, a line between each, and a tint on the one that is picked.
- `ShowcaseFacts` draws links as glass.
- For a control of your own, such as a key on a keyboard, use the `glass` class and set `--tint` on it.

Words on glass start with a capital. Names that come from code, such as Flux's effects and Corne's layers, stay as the code has them.

The tint gets heavier when glass is pointed at, pressed or picked. It takes its color from `--tint`, so never write a color on it.

## Type

Five sizes. Inter for sentences, JetBrains Mono for names, controls and data.

| Class | Size | For |
|---|---|---|
| `text-name` | 17.6px | The project's name |
| `text-title` | 16px | The title |
| `text-body` | 12.8px | The caption, headings inside a card, names in a demo |
| `text-data` | 11.2px | Data, buttons |
| `text-label` | 10.4px | Labels. The smallest text on a card. |

Inside a drawing of a real device, such as a phone or a keycap, text may be as small as it has to be. Mark the drawing `data-device`. No letter-spaced capitals except the tag.

## Color

- One tint per project, from `projects.ts`. The frame, the name, the glass and the foot all follow it.
- A demo may have a palette of its own when the colors mean something, as Spotify Macro's folders do. Declare it once on the shell as `"r, g, b"` variables with a `warm:` value for each.
- Check both themes. A color picked to glow on black does not read on white: `calc(0.15*var(--press))` for tints and hairlines, `toInk` for text.
- Two cards keep a surface of their own, because it is somebody's brand: MAIA's teal and Berkeley's blue.

## Corners

12 the card, 8 a screen or a strip of tabs, 6 a button, 4 a tag or a key.

## Sizes

Proposed, and Chris's to settle.

| Size | Width | Which |
|---|---|---|
| Standard | 640px | Every project |
| Featured | 720px | Agent Console and Spotify Macro |
| Landmark | up to 400px | MAIA and UC Berkeley, when opened on the water |

Aim for no taller than 650px at the standard width, so a card fits a laptop without scrolling. Selecta is taller, because its list is the demo.

## Featured cards

Chris asked for a little more highlight on Agent Console and Spotify Macro, "special for each of those". A featured card is wider, and has light on its own edge that **comes from its demo**: where the request is in its orbit, or the color of the folder a song just landed in. It is never a generic glow. Two is the most there should be. The edges are drawn with `featured-edge.tsx`, and `featured-rest.tsx` has the quiet version for the map and the phone stack.

## Checking a card

```bash
C2K_ENV=production bun run build
PORT=5371 HOST=127.0.0.1 node dist/server/entry.mjs &
node scripts/cards.mjs http://127.0.0.1:5371 /tmp/cards corne
```

It photographs the card in both themes on a desktop and a phone, and lists text under the smallest size, anything that sticks out, anything cut off, and errors.
