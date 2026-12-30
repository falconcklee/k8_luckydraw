# 0xKrypton8IGHT — Lucky Draw Wheel

A weighted prize-wheel web app for live events. Runs entirely in the browser:
no server, no build step, no network calls. Your setup is saved in the
browser's local storage.

## Run it

Double-click `index.html`, or serve the folder:

```bash
python3 -m http.server 8080     # then open http://localhost:8080
```

Both work — there are no ES modules or fetch calls, so `file://` is fine.

## What it does

**Stage**
- Draw title and free-text event information, both editable and shown on stage
- Canvas wheel with even slices, tick sound, and a smooth decelerating spin
- Winner reveal with fireworks + confetti
- **Leaderboard** under the wheel: winners in the order they were drawn, first
  place at the top, with gold/silver/bronze for the podium. Stays visible in
  presentation mode

**Setup panel (below the wheel)**
- **Event details** — draw title, event information
- **Entries & weights** — add, rename, re-weight, enable/disable, delete.
  Each row shows its live win chance. Bulk import takes `Name, weight` per
  line (weight optional, defaults to 1)
- **Wheel colours** — pick **1**, **2**, **3** colours or **Rainbow**. Slices
  cycle through your chosen colours in order; rainbow spreads hues evenly and
  needs no input. Defaults to the brand pair `#21ca50` / `#14431f`
- **Draw options** — spin duration, spin intensity, remove-winner-after-draw,
  background music, sound effects, fireworks, wheel labels
- **Winners log** — export the leaderboard as CSV, or clear it
- **Data** — export/import the whole setup as JSON, or reset to defaults

**Shortcuts** — `Space` spin · `M` music on/off · `F` presentation mode ·
`Esc` close

## Background music

`assets/krypton_8_song.mp3` loops quietly under the draw. Turn it on or off
with the speaker button in the top bar, the **Background music** switch in
Draw Options, or the `M` key — all three stay in sync, and the setting is
remembered.

Browsers won't let audio start until the page has been clicked, so the track
begins on your first interaction rather than the moment the page loads. To use
a different song, drop it in `assets/` and update the path in `js/app.js`:

```js
const MUSIC = { src: 'assets/krypton_8_song.mp3', volume: 0.35 };
```

Raise or lower `volume` (0–1) if it sits too loud or too quiet under the spin
sounds. If the file is missing or unplayable the control disables itself and
everything else keeps working.

## How the weights work

**Every slice is drawn the same size, whatever its weight.** The wheel looks
even, so nobody can read the odds off it.

Weight controls probability only. The winner is drawn with
`crypto.getRandomValues` in exact proportion to the weights: weight `10` next
to weight `1` is ten times as likely, even though both slices look identical.
The **Chance** column in the setup panel is the only place the real odds are
shown — the wheel and the winner popup never reveal them.

Set a weight to `0`, or untick its row, to keep an entry in the list but off
the wheel entirely.

The winner is picked first, then the wheel is animated to land on it — so what
the pointer shows always matches the recorded result.

## Using your own logo

The two SVGs in `assets/` are recreations of the 0xKrypton8IGHT mark. To use
your own exported files, drop them in `assets/` and update the paths at the top
of `js/app.js`:

```js
const LOGO = {
  mark:     'assets/logo-mark.svg',      // square mark: tab icon, wheel hub, footer
  wordmark: 'assets/logo-wordmark.svg'   // wide lockup: top bar
};
```

PNG, JPG or SVG all work. The mark is drawn on a dark hub, so a transparent or
black-backed file looks best.

## Files

```
index.html            markup
css/styles.css        all styling
js/wheel.js           canvas renderer + spin engine
js/fireworks.js       particle system for the win animation
js/app.js             state, persistence, UI wiring
assets/               logo mark + wordmark
```

## Notes

- Everything is local. Clearing browser data clears your entries — use
  **Export setup** before an event if that matters.
- Colours are set for the whole wheel, not per entry. Label colour and the
  slice divider are derived from each fill's luminance, so any colour you pick
  stays readable — including in 1-colour mode, where the divider is the only
  cue between slices.
- Long entry names wrap to two lines on the wheel when the slice is thick
  enough, otherwise they're shortened with an ellipsis. The full name always
  shows in the winner reveal.
