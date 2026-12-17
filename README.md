# Star Catcher

A cozy arcade game for YouTube Playables, written in plain HTML5: no libraries, no image or audio files, about 50 KB in total.
All art is drawn with Canvas (pre-rendered to offscreen canvases for speed) and all sound is synthesized with Web Audio.

Play it: https://soncnpmk53.github.io/star-catcher/

## Run locally

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Outside YouTube the Playables SDK does nothing, so the game uses a stub SDK that keeps the best score in localStorage.
Inside YouTube it uses the real cloud save.

## How to play

Drag, move the mouse, or use ← → (A / D) to move the jar. Tap, click, Space or Enter to start.

| Item | Effect |
|---|---|
| Blue star | +1 point |
| Gold star | +5 points |
| Heart (only when a life is missing) | +1 life |
| Bomb | −1 life and the combo resets; it explodes, everything flies away, and play pauses for 1.2 seconds |

Combo: every 8 stars caught in a row raise the score multiplier by 1, up to ×5. Letting a star fall resets the combo.

## Playables certification checklist

| Requirement (MUST) | Status |
|---|---|
| Load the SDK before any game code | ✅ `index.html` |
| `firstFrameReady` while the loading screen shows; `gameReady` only once the game is interactive | ✅ |
| Cloud save: await `loadData` before any `saveData`; handle saves from older versions | ✅ `parseSave` reads v1 and v2 |
| No other mechanism for saving progress | ✅ localStorage is only used by the stub SDK outside Playables |
| `sendScore` matches the best score in the save | ✅ |
| Audio follows `isAudioEnabled` / `onAudioEnabledChange`; no global mute button in the game | ✅ |
| `onPause` stops the loop, rendering, audio and input; progress is saved | ✅ |
| No Page Visibility API | ✅ |
| No `navigator.language` | ✅ |
| English support | ✅ |
| Playable at every aspect ratio; state kept on resize | ✅ tested at 9:32, 9:16, 1:1, 16:9, 32:9 |
| No orientation lock | ✅ |
| Touch and mouse for every interaction; Esc is never blocked | ✅ |
| Crisp at every pixel density | ✅ rendered at devicePixelRatio (up to 3) |
| No external links, share prompts, exit button, ads or external payments | ✅ |
| Relative paths only; file names use only letters, digits and `_ - .` | ✅ |
| Size: initial load < 30 MiB, each file < 30 MiB (should be < 512 KiB) | ✅ ~50 KB |

### Embedding on other sites (itch.io, ...)

The SDK reports `IN_PLAYABLES_ENV = true` for any page inside an iframe, but outside YouTube `loadData` never answers.
The game waits up to 3 seconds; if the SDK has not answered and the embedding page is not YouTube, it switches to the stub SDK.

## Thumbnails

`marketing/thumbnail.html` renders a thumbnail at any size:
`marketing/thumbnail.html?w=1920&h=1080&title=1` (`title=0` renders the version without the title text).
Open it in a browser, then right-click the image and choose "Save image as".

When submitting the game, zip only `index.html` and `game.js`, not the `marketing/` folder.

## To do before release

- Test on real phones (Android and iOS) and in Firefox and Safari.
- Run the official test suite once access is granted:
  https://developers.google.com/youtube/gaming/playables/reference/test_suite_guide
- Review the Privacy & Data and Trust & Safety requirements.
- Prepare the Developer Portal listing: thumbnails in several aspect ratios (no logos or branding), description, genre.
