# The landscape homepage

**Status:** approved on 2026-12-22
**Date:** 2026-12-22
**Prototype:** private artifact "paul.wtf: Querschnitt" (third round of the design review)
**Replaces:** desktop mode from `2026-10-27-desktop-mode-live-bar-design.md`. The live bar from that design stays.

## Why

Paul likes the look of the homepage and the way it sits in a frame like a
viewport. He dislikes desktop mode and the overall structure: a long scroll
page, with a second copy of the same content behind a toggle.

He tried three other structures as clickable prototypes (workspaces, a
horizontal band, a launcher). None convinced him, and he asked for something
that would really blow him away. The fourth prototype did. It turns the
wallpaper into a real 3D landscape, cut open so that you can see below the
ground. Every section of the site is a place in it, and scrolling flies the
camera from one place to the next.

## Goals

- The landscape is the homepage. There is one structure to use and to maintain.
- One wheel notch, one swipe or one arrow key leads to the next place.
- The landscape shows real data: time of day, weather at home, server load,
  cluster nodes, and which projects are up.
- All content is readable before the 3D code has loaded, and stays usable
  without WebGL or JavaScript.
- The zen frame, the bar, the Catppuccin look and JetBrains Mono stay.

## Non-goals

- Free movement through the landscape. The camera only knows its places.
- Sound.
- Pax as a character in the scene. That waits until sprites exist.
- New content. Texts and data files keep what they say today.
- A model of the real gas storage facility (see Anti-goals).

## Anti-goals

These would count as failure even if the features work:

- Having to scroll for a long time before the next place appears.
- Content that exists only in the 3D scene.
- A blank or frozen page while the scene loads, or when it fails.
- A phone that gets hot or stutters because of the scene.
- Anything in the scene that could be read as a plan of Paul's workplace. The
  plant, the pipes and the reservoir are invented, and no text claims
  otherwise.
- The place where Paul lives appearing in this public repository or on the
  site. The weather is labeled "zuhause" / "at home".

## Approaches

**What happens to desktop mode**

- **A, the landscape replaces it (Paul's choice).** Window management and
  workspaces go. The terminal and the launcher stay as overlays. More
  has to be rebuilt, but afterwards there is only one structure.
- **B, the landscape replaces only the wallpaper and the scroll page.** Desktop
  mode stays on `D`. This is quicker, but it keeps the part Paul dislikes, and
  every piece of content still has to work in two places.

**How the landscape is drawn** (Paul has seen the first way in the prototype,
the choice is the designer's)

- **three.js, loaded after the page (chosen).** The scene is built from code at
  runtime, so it can react to live data. three.js 0.188 with only the classes
  the prototype uses comes to about 140 KB gzipped. It is the first runtime
  library on the site, which the desktop-mode design had ruled out.
- **Pre-rendered camera flights as image sequences.** No 3D library and the same
  picture everywhere, but several megabytes, and every combination of daytime
  and weather would need its own set. Live data could not show.
- **Plain WebGL without a library.** Saves most of the 140 KB. Shadows,
  picking, curves and lights would have to be written and maintained by hand.

## The places

The page has a start and six places. Numbers, order and names in the bar
follow this table. Places 1 to 4 lie next to each other from left to right, 5
and 6 lie below the ground.

| # | Bar (de / en) | Place in the scene | Content |
|---|---|---|---|
| 0 | none, reached with the brand link | night or day sky above the land | name, tagline |
| 1 | über mich / about | gas storage plant | about texts, portrait |
| 2 | projekte / projects | village, one house per project | one project at a time |
| 3 | setup / setup | workshop | hardware, tools |
| 4 | sidefacts / sidefacts | barn with car and campfire | BMW, Pax, cats, music week |
| 5 | homelab / homelab | server room underground, one rack per cluster node | cluster, server load |
| 6 | kontakt / contact | gas reservoir at the bottom | all contacts |

A sketch of place 2 at 1440 × 900:

```
┌ paul.wtf  1 2[2 projekte]3 4 5 6      ♪ Track   ▁▃▂ 38%  ☁ 1°   / ○ de en 21:40 ┐
│ ╭─────────────────────────╮                                                      │
│ │ ~/projekte              │            [tidalwave]        [luna-plugins]         │
│ │ [preview image]         │        [linkhop] ⌂      ⌂              ⌂              │
│ │ tidalwave        ● live │           ⌂    ⌂  [studyrun]     ⌂                    │
│ │ text, stack, links      │   ─────────────────────────────────────────────────  │
│ │ nächstes Haus           │        ║ cables down to the server room               │
│ ╰─────────────────────────╯                                                      │
└──────────────────────────────────────────────────────────────────────────────────┘
```

### Windows

- Each of the places 1 to 5 has one window, on the left on wide screens. Start
  and contact have no window. Their content stands freely in the picture, as in
  the prototype.
- The window keeps today's surface, radius, focus border and path line
  (`~/projekte`).
- A window can hold several panes, of which one is visible. A row of tabs under
  the path line switches between them:
  - setup: `hardware`, `tools` (the fastfetch view)
  - sidefacts: `auto` / `car`, `pax`, `katzen` / `cats`, `musik` / `music`. The
    prototype showed the first three in one window, but only with shortened
    texts. The camera turns a little towards the car or the campfire. Without
    data for the week there is no music tab.
- Projects use the same pane mechanism without tabs: a click on a house, its
  label or the button "nächstes Haus" / "next house" changes the project, and
  the camera moves a little towards that house. All projects from
  `src/data/projects.ts` get a house, not only the featured ones. A project
  added there later gets a plot without a change to the scene code, up to
  twelve plots.
- The homelab window contains today's cluster view, plus load, CPU history,
  memory and uptime of the server, plus the static description from
  `hardware.ts`. If the API gives no data, only the static description shows.
- The contact place shows the email address large, as in the prototype. It is
  still not in the HTML as plain text: a script puts it together when the
  visitor first reaches the place, so the extra click goes away.

At 1440 × 900 every window fits without scrolling inside. On smaller screens a
window scrolls first, then the page moves on.

### Overlays

- **Launcher**, with `/` or the search button in the bar, centered. It finds
  places, panes, projects, TIL, changelog, contacts, themes and terminal
  commands.
- **Text window**, centered, for TIL, changelog, a large cat photo and the list
  of keys (`?`).
- **Terminal**, with `T`, from the launcher, or by clicking the monitor in the
  workshop. It is today's terminal, docked at the lower right (on phones in the
  lower half). The scene stays visible, so `go projects` and
  `weather --preview snow` show their effect while it is open. The session
  (output and history) survives closing until the page is reloaded.

Launcher and text window open above an open terminal, and opening one closes
the other. `Esc` closes the topmost one, a click beside the launcher or the
text window closes that one, and focus returns to where it was. The wheel and
the bar keep working while the terminal is open.

TIL and changelog are also reachable without knowing the launcher: a link in
the about window opens TIL (with the RSS link inside, and only when there are
entries), and a link in the tools pane opens the changelog. Both are part of
the HTML, after the contact place, so they are readable without JavaScript.

The lock screen stays too: `lock` in the terminal or the launcher. It no longer
starts by itself after five minutes, because a visitor who is reading should
not be interrupted.

## Moving around

| Input | Effect |
|---|---|
| wheel, touchpad | one gesture leads to the next or previous place |
| swipe | the same, using the browser's own scroll snapping |
| `↓` `↑`, `Page Down` `Page Up` | next or previous place |
| `Space`, `Shift` `Space` | inside a window the same as `Page Down` `Page Up`, except on a focused button |
| `Home` `End` | start, contact |
| `1` to `6` | that place |
| `/`, `T`, `?`, `Esc` | launcher, terminal, keys, close |
| bar entries, brand link | that place, start |

- The page scrolls inside one container with one screen height per place and
  mandatory snapping. The camera follows the scroll position, so the scrollbar,
  touch and assistive technology keep working.
- The wheel handler of the prototype moves over: it recognizes a gesture,
  ignores the fading events a touchpad sends afterwards, and lets a window with
  more content scroll first. The keys follow the same rule when focus is inside
  such a window.
- Keys do nothing while the visitor types in a field, while the launcher or a
  text window is open (except `Esc`), or together with Ctrl, Alt or Meta.
- Existing anchors keep working. `#about`, `#projects`, `#sidefacts` and
  `#contact` lead to their place, `#tools` and `#hardware` to the matching pane
  in setup, `#til` opens the TIL window. `#homelab` is new, and
  `#projects/<name>` selects a project. Moving around by hand does not change
  the address.
- Moving focus with Tab into another place scrolls there.
- Below a height of 560px, and with the browser zoomed in so far that windows
  would get smaller than that, snapping is off and the page scrolls normally.

## The scene

The prototype's scene is the reference for look, camera positions and motion.
It is rewritten as typed modules, not pasted.

### Real data in the picture

| Data | In the scene | Without data |
|---|---|---|
| time, sunrise, sunset | sky, light, stars, lit windows | clock of the visitor in the Berlin time zone and a built-in table of sunrise and sunset per month |
| weather code | clouds, fog, rain, snowfall, lightning | clear |
| `snow_cm` (new) | snow on the ground, roofs and trees | snow on the ground only while it is snowing |
| date | phase of the moon, as today | not affected |
| server CPU | speed of the light pulses in the cables, flicker of the racks | slow, steady pulses |
| cluster nodes | one rack per node with name and storage used, red light when a node is not ready | three racks without labels |
| project up or down | windows of the house are lit or dark. Projects without a site of their own always have a faint light | lit |

`snow_cm` is a small addition to the status API. Open-Meteo offers the snow
depth in the request the API already sends. The field is `null` when it is
missing.

The terminal command `weather --preview <scene>` keeps working and now changes
the landscape.

### Themes

All four Catppuccin flavors stay. Bar, frame, windows and labels follow the
flavor as today. In the scene the flavor sets the accent colors (lit windows,
cables, beacon, labels). Daylight comes from the clock and not from the flavor,
so latte at night is a light bar above a night landscape.

### Loading and fallbacks

1. The server sends the full content as HTML. The first picture is today's SVG
   wallpaper. It stays as the background until the scene is ready, and for good
   where there is no scene. The 404 page keeps using it too.
2. After the page has loaded and is idle, the scene code is fetched, built and
   faded in over the wallpaper.
3. The scene is not loaded without WebGL 2 or with the browser's data saver on.
   If building it fails or the graphics context is lost, the wallpaper comes
   back. All places, windows and overlays work the same on the wallpaper. House
   labels then become a plain row of project buttons in the window.
4. Without JavaScript the page is a normal scroll page with all places, all
   panes, TIL and the changelog below each other. Only the email address and
   the live data are missing, as today.
5. With `prefers-reduced-motion` the camera does not fly. The picture changes
   with the place, and nothing moves by itself. There is no lightning.

### Phones

- Scene in the upper part, window in the lower part, as in the prototype. The
  window scrolls inside.
- The bar shows the numbers, the search button and what fits today. The
  weather has no widget there, so the start shows it as one line under the
  tagline.
- The live drawer goes, because its content now has places of its own.

## Quality targets

- The scene code (three.js included) is at most 180 KB gzipped, in its own
  file that loads later.
- Largest Contentful Paint does not get worse compared to today's page,
  measured with the same Lighthouse run before and after.
- 60 frames per second on Paul's desktop, at least 30 on his phone. The
  resolution is lowered automatically when frames take too long. Nothing is
  drawn while the tab is hidden.
- Text on the picture reaches a contrast of 4.5:1 at every time of day.
- Everything can be reached with the keyboard, focus is always visible, and
  the canvas is hidden from screen readers.

## What goes and what stays

**Removed:** desktop mode with its window manager, layout code, overview,
scratchpad and window templates, its toggle, reset and help buttons in the bar,
the live drawer, and the tests for all of these. The terminal commands
`overview` and `reset` go. `ws <1-6>` becomes `go <place>`, and `ws` keeps
working as an unlisted alias.

**Kept:** all data files, the status API, polling, the live widgets with their
popouts, the song notification, launcher search, terminal commands, lock
screen, theme picker, languages, RSS feed, SVG wallpaper, 404 page and Discord
copy.

**Needs a follow-up in the same work:** the preview images for social media and
the README show and describe the old page.

## Structure of the code

- The existing section components are rebuilt as places and stay plain Astro.
  Each piece of content is rendered once.
- The page logic (places, panes, overlays, keys, wheel) and the scene are
  separate. The page logic works alone. It tells the scene the position, the
  selected project, the flavor and the status. The scene reports back clicks
  and the screen positions for labels.
- The scene is split by subject (terrain, sky and weather, each place, camera)
  so that a place can be changed without reading the others.
- Mapping of time, weather and status to scene values lives in pure functions
  without three.js, which can be tested without a browser.

## Checks

- Playwright: navigation with wheel, keys, bar and anchors, overflowing
  windows, panes, projects, overlays and focus, terminal commands, both
  languages, all fallbacks (no WebGL, lost context, no JavaScript, reduced
  motion, API down), and no horizontal overflow from 320 to 1920px.
- The mapping functions and `snow_cm` get unit tests.
- Screenshots of every place at night, by day, in rain and with snow are looked
  at by a person. There is no automated picture comparison.
- The test machine has no graphics card, so Paul tries smoothness and swiping
  on his desktop and his phone before the release.

## Rollout

The change that takes the weather from home (pull request 34, together with the
coordinates in the private infrastructure repository) goes in first. The
landscape branch starts from there.

Then one feature branch and one pull request. The current page stays live until
Paul has tried the new one and merges. He tries it as a private preview page on
his desktop and his phone. The preview is the built page with a fixed snapshot
of the status, so it needs no extra deployment. For work with live data, the
local dev server passes `/api` on to the real API.

If something goes wrong afterwards, the image tag goes back to the previous
version.

## Left to the builder

Exact camera curves and timing, module and file names, how the tab row looks,
the wording of small labels in both languages, how the wallpaper and scene are
cross-faded, and the values in the sunrise table.
