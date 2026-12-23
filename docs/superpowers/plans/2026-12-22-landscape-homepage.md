# Landscape Homepage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the scroll page and desktop mode of paul.wtf with one 3D landscape in which every section is a place and scrolling flies the camera from place to place.

**Architecture:** Astro renders all content once as places with windows and panes. A page layer (navigation, panes, overlays, keys) works without the scene. A lazily loaded three.js scene sits behind it, is told position, selected project, flavor and status, and reports label positions and clicks. The SVG wallpaper stays as first paint and fallback.

**Tech Stack:** Astro 7, TypeScript, three.js 0.188.0, FastAPI (status API), Playwright, pytest.

**Spec:** `docs/superpowers/specs/2026-12-22-landscape-homepage-design.md`

**Prototype:** `$PROTO` = `~/.cache/scratch/homepage-proto/landscape` (`world.js`, `app.js`, `style.css`). It is the reference for look, geometry, camera and gesture values. Rewrite it as typed modules, do not paste it.

## Global Constraints

- One wheel notch, one swipe or one arrow key leads to the next place.
- Places: 0 start, 1 über mich / about, 2 projekte / projects, 3 setup / setup, 4 sidefacts / sidefacts, 5 homelab / homelab, 6 kontakt / contact.
- All content is readable before the scene has loaded, without WebGL and without JavaScript. The canvas is `aria-hidden`.
- Scene code including three.js: at most 180 KB gzipped, in a chunk of its own that loads after the page is idle.
- `three` is pinned to 0.188.0 and is the only new runtime dependency. `@types/three` 0.188.0 is a dev dependency.
- Every window fits without inner scrolling at 1440 × 900. No horizontal page overflow from 320 to 1920px.
- Snapping is off below a viewport height of 560px.
- Text on the picture has a contrast of at least 4.5:1 at every time of day.
- Every new string exists in `de` and `en` in `src/data/ui.ts`. Existing texts and data files keep what they say.
- The repository is public. No place name or coordinates of Paul's home, no detail that could describe his real workplace.
- Code, comments, tests and commits in English. Default is no comment. Conventional Commits, signed, no AI attribution.
- `master` stays deployable. All work happens on `feat/landscape`.

## Working in this repo

- Site commands run through corepack: `corepack pnpm build`, `corepack pnpm astro check`, `corepack pnpm test:e2e`. Playwright needs `BROWSER_BIN` set to an installed Chromium, and the fixtures `PROJECT_META_FILE`, `CHANGELOG_FILE`, `TIL_FILE` as in `playwright.config.ts`. Run `corepack pnpm install` first: the installed `@astrojs/sitemap` is older than the lockfile and breaks one test.
- API commands run in `api/`: `.venv/bin/python -m pytest`, `.venv/bin/ruff check`, `.venv/bin/ruff format --check`.
- Pure TypeScript modules are tested with the Playwright runner without a page, as in `tests/e2e/scene.spec.ts`.
- `e2e <files>` below means: build, then `playwright test <files>` with the settings above. Every task ends with the whole suite and `astro check` green.

## File Structure

| Path | Responsibility |
|---|---|
| `src/data/places.ts` | place and pane ids, order, legacy anchors |
| `src/components/places/{Place,Window}.astro` | wrapper of one place; window with path line, tabs, panes |
| `src/components/places/{Start,About,Projects,Setup,Sidefacts,Homelab,Contact,Extras}.astro` | content of each place; `Extras` holds TIL and changelog |
| `src/components/Overlays.astro` | markup and styles of launcher, text window, terminal dock, lock |
| `src/scripts/site/navigator.ts` | scroll container, current place, `go`, `step` |
| `src/scripts/site/{gesture,anchors}.ts` | pure: wheel gesture recognition; address hash to target |
| `src/scripts/site/{panes,keys,overlays}.ts` | tabs and project selection; keyboard map; overlay stack and focus return |
| `src/scripts/site/{terminal,launcher,lock,fuzzy}.ts` | moved from `src/scripts/desktop/` and adapted |
| `src/scripts/site/main.ts` | wires everything, starts the scene loader |
| `src/scripts/scene/{daylight,mapping}.ts` | pure: clock to light; status to scene values |
| `src/scripts/scene/loader.ts` | decides whether to load, cross-fades, falls back |
| `src/scripts/scene/index.ts` | `createScene`, render loop, pixel ratio |
| `src/scripts/scene/{kit,camera,sky,weather,terrain,plant,village,workshop,yard,room,reservoir}.ts` | one subject each |
| `scripts/preview-bundle.mjs` | private preview from `dist/` with a fixed status |

Deleted in the end: `src/components/desktop/`, `src/scripts/desktop/`, `src/scripts/scroll-focus.ts`, `LiveDrawer`, `Hero`, `About`, `Projects`, `ProjectCard`, `Tools`, `Hardware`, `Sidefacts`, `TilSection`, `Contact`, `Email` in `src/components/`.

## Review Focus

1. **Reload in the middle of the page, or coming back from a project link:** the visitor is at the same place, and bar, window and camera agree. (Task 4, Task 6)
2. **Resizing or turning the phone while at a place:** the page stays at that place and does not end up between two. (Task 4)
3. **Find in page (Ctrl+F) for text in a pane that is not visible:** the browser finds it and the pane opens. (Task 3)
4. **A cluster with one node, eight nodes, or nodes without storage values:** racks stay inside the room, labels show no `NaN`. (Task 8)
5. **A tab left open for hours in the background:** light and weather are current on return, and nothing jumps. (Task 8)

---

### Task 1: Snow depth in the status API

**Files:**
- Modify: `api/src/homepage_api/models.py`, `api/src/homepage_api/sources/weather.py`, `src/scripts/live/status.ts`, `README.md`
- Test: `api/tests/test_weather.py`, `tests/e2e/data.spec.ts`

**Interfaces:**
- Produces: API field `weather.snow_cm: float | None`; TypeScript `Weather.snow_cm: number | null`.

- [ ] **Step 1: Write the failing tests.** In `test_weather.py` add `"snow_depth": 0.12` to `payload()` and cover:

```python
async def test_weather_snow_depth_in_cm(respx_mock, settings):
    mock(respx_mock, payload(snow_depth=0.12))
    assert (await run(settings)).snow_cm == 12.0

@pytest.mark.parametrize("value", [None, "deep", -1])
async def test_weather_unusable_snow_depth_is_null(respx_mock, settings, value):
    mock(respx_mock, payload(snow_depth=value))
    weather = await run(settings)
    assert weather.snow_cm is None
    assert weather.temp_c == 7.4
```

  Also: a response without the key gives `None`; `test_weather_request_params` expects `current == "temperature_2m,weather_code,is_day,wind_speed_10m,snow_depth"`; both full-dump assertions gain `"snow_cm": 12.0`.
- [ ] **Step 2: Run** `.venv/bin/python -m pytest tests/test_weather.py`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** `snow_cm: float | None = None` in `Weather`, metres times 100, rounded to one decimal. In `status.ts` parse with `numOrNull`.
- [ ] **Step 4: Run** the full API suite, `ruff check`, `ruff format --check`, `astro check`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(api): report the snow depth`.

### Task 2: Overlays instead of desktop mode

Desktop mode goes. Terminal, launcher, text windows and lock work on the page as it is today, so this task can be used and reviewed alone.

**Files:**
- Create: `src/components/Overlays.astro`, `src/scripts/site/{overlays,keys,navigator,main}.ts`
- Move: `src/scripts/desktop/{terminal,launcher,lock,fuzzy}.ts` to `src/scripts/site/`
- Modify: `src/components/{HomePage,Nav}.astro`, `src/data/ui.ts`, `src/scripts/live/github.ts:111`
- Delete: `src/components/desktop/`, `src/scripts/desktop/{wm,layout}.ts`
- Test: create `tests/e2e/overlays.spec.ts`; adapt `term.ts`, `terminal*.spec.ts`, `launcher.spec.ts`, `lock.spec.ts`, `cats.spec.ts`, `changelog.spec.ts`, `til.spec.ts`, `theme.spec.ts`, `english.spec.ts` and every other spec that enters desktop mode; delete `desktop.spec.ts`, `overview.spec.ts`, `scratchpad.spec.ts`, `templates.spec.ts`

**Interfaces:**
- Produces:

```ts
// overlays.ts
export type TextId = 'til' | 'changelog' | 'keys' | `cat:${string}`;
export interface Overlays {
  openLauncher(): void;
  openText(id: TextId): boolean;          // false when there is nothing to show
  openTerminal(line?: string, run?: boolean): void;
  toggleTerminal(): void;
  closeTop(): boolean;                    // true when something was closed
  readonly blocking: boolean;             // launcher, text window or lock is open
}
export function createOverlays(nav: Navigator, entries: () => LauncherEntry[]): Overlays;

// keys.ts
export function bindKeys(nav: Navigator, overlays: Overlays): void;

// navigator.ts gets its real implementation in Task 4; here `go` scrolls to today's sections
export interface Navigator {
  go(place: number, opts?: { pane?: string; project?: string; instant?: boolean }): void;
  step(direction: 1 | -1): void;
  readonly current: number;               // 0 to 6
  onChange(cb: (place: number) => void): void;
  onScroll(cb: (position: number) => void): void;
}

// terminal.ts
export interface TerminalContext {
  go(target: string): boolean;            // place number, id or localized name, "projects/<name>"
  close(): void; clear(): void; live(): Status | null;
  open(url: string): void; photo(cat: string): void; lock(): void;
}
```

- [ ] **Step 1: Write the failing tests** in `overlays.spec.ts`:
  - `T` opens the terminal docked at the lower right with focus in its input. `Esc` closes it and focus returns to the element that had it. Opening again shows the earlier output and history.
  - `/` and the bar button (`#search-open`) open the launcher. It opens above an open terminal; `Esc` closes the launcher first, the terminal second.
  - `cat eddy` in the terminal opens the photo above it; opening the launcher closes the photo.
  - `?` opens the list of keys. A click beside the launcher or text window closes it, a click beside the terminal does not.
  - Focus stays inside the launcher and the text window while they are open (`<dialog>` with `showModal`).
  - Keys typed in an input, with Ctrl/Alt/Meta, or while `blocking` have no effect.
  - `go projects`, `go projekte`, `ws 2` reach the projects section, `go nowhere` prints an error, `overview` and `reset` are unknown commands, `help` lists `go <ort>` / `go <place>` and not `ws`.
  - `lock` locks; five idle minutes (`page.clock`) do not.
  - `D` does nothing, `#desktop-toggle` does not exist, a stored desktop mode from an earlier visit has no effect.
- [ ] **Step 2: Run** `e2e overlays.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Text windows are `<dialog>`s that show the server-rendered content. Until Task 3 the content of `til`, `changelog` and cats comes from templates moved out of `WindowTemplates.astro` into `Overlays.astro`. Launcher entries: places, panes, projects, TIL, changelog, cats, keys, contacts, themes, commands, lock.
- [ ] **Step 4: Adapt the listed specs.** Keep each assertion that is about content or a command; drop only what tested tiling, workspaces, overview or scratchpad. `term.ts` loses `enterDesktop`; `openTerminal` presses `t`.
- [ ] **Step 5: Run** the whole suite and `astro check`. Expected: PASS. `git grep -n "desktop-on\|data-window\|initDesktop" src tests` finds nothing.
- [ ] **Step 6: Commit** `feat(site)!: replace desktop mode with overlays`.

### Task 3: Places, windows and panes

**Files:**
- Create: `src/data/places.ts`, `src/components/places/*.astro`, `src/scripts/site/panes.ts`
- Modify: `src/components/{HomePage,Nav,Overlays}.astro`, `src/data/ui.ts`, `src/scripts/contact-actions.ts`, `src/scripts/live/{projects,github,week,cluster}.ts`, `src/styles/tokens.css`
- Delete: the old section components and `LiveDrawer.astro`
- Test: create `tests/e2e/places.spec.ts`, `tests/e2e/nojs.spec.ts`; adapt `english`, `homelab`, `week`, `project-state`, `gpg`, `til`, `changelog`, `live`, `refinements`, `smoke`

**Interfaces:**
- Consumes: `Navigator`, `Overlays` from Task 2.
- Produces:

```ts
// places.ts
export const PLACES = ['start', 'about', 'projects', 'setup', 'sidefacts', 'homelab', 'contact'] as const;
export type PlaceId = (typeof PLACES)[number];
export const PANES = { setup: ['hardware', 'tools'], sidefacts: ['car', 'pax', 'cats', 'music'] } as const;

// panes.ts
export interface Panes {
  show(place: PlaceId, pane: string): boolean;
  selectProject(name: string, opts?: { focus?: boolean }): boolean;
  nextProject(): void;
  readonly project: string;
  readonly projectChosen: boolean;        // false until a visitor picks one; the camera only leans in then
  onChange(cb: (state: { place: PlaceId; pane: string }) => void): void;
}
export function createPanes(root: ParentNode): Panes;
```

  Markup: `<section id="<PlaceId>" data-place="<0-6>">`, `[data-win]` for the window, `[role=tablist]`, `[role=tabpanel][data-pane]`, `[data-project-pane="<name>"]`, `[data-house]` for project buttons.

- [ ] **Step 1: Write the failing tests** in `places.spec.ts`:
  - The seven sections exist in order. The bar shows `1` to `6` with the names from the constraints, in both languages.
  - Every project from `projects.ts` has a pane; one is visible. "nächstes Haus" / "next house" goes through all of them and wraps around; focus stays on the button. Project buttons are visible while there is no scene.
  - Tabs follow the ARIA pattern: arrow keys move, only the active tab is in the tab order, `aria-selected` and `aria-controls` are right.
  - The `music` tab exists only when the status has a week; when the week disappears while it is open, `car` is shown.
  - Homelab shows the static server text always; cluster, load, memory, uptime and CPU history only with data.
  - About has a TIL link only with entries (fixture and empty file); the text window has the RSS link. The tools pane has a changelog link.
  - The contact place shows the full address without a click once it is reached, and `page.content()` before that and the built HTML do not contain it.
  - At 390 × 844 the start shows one weather line (`4°, bewölkt, zuhause`), hidden without weather.
  - Review Focus 3: hidden panes use `hidden="until-found"`; a `beforematch` event on the cats pane selects its tab.
- [ ] **Step 2: Write `nojs.spec.ts`** (`javaScriptEnabled: false`): every pane, every project, TIL and changelog are visible, no tab row and no dead button is shown, the document scrolls normally, both languages.
- [ ] **Step 3: Run** both. Expected: FAIL.
- [ ] **Step 4: Implement.** Content moves over from the old components, each piece once. Window size and look from `$PROTO/style.css` (`.win`: `min(520px, 42cqw)`). Panes are hidden by script, never by the server. In this task the places still sit in a normal document scroll.
- [ ] **Step 5: Run** the whole suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(site): arrange the content as places`.

### Task 4: Moving between places

**Files:**
- Create: `src/scripts/site/{gesture,anchors}.ts`
- Modify: `src/scripts/site/{navigator,keys,main}.ts`, `src/components/{HomePage,Nav}.astro`, `src/layouts/Layout.astro`
- Delete: `src/scripts/scroll-focus.ts` and its spec (`NotFoundPage.astro` sets `is-focus` on its window directly)
- Test: `tests/e2e/gesture.spec.ts`, `tests/e2e/navigation.spec.ts`

**Interfaces:**
- Produces: `createNavigator(view: HTMLElement): Navigator`, and

```ts
// gesture.ts
export interface WheelSample { delta: number; time: number; canScroll: boolean }  // delta in px, canScroll: the window under the pointer has more to show that way
export function createGesture(): { feed(s: WheelSample): 'inside' | 'ignore' | 1 | -1 };

// anchors.ts
export interface Target { place: number; pane?: string; project?: string; text?: 'til' }
export function parseHash(hash: string): Target | null;

// navigator.ts
export function positionAt(scrollTop: number, tops: number[]): number;  // 2.5 = halfway between place 2 and 3
```

- [ ] **Step 1: Write the failing unit tests** in `gesture.spec.ts`:
  - One notch of 100 gives `1`; seven notches 800 ms apart give seven steps; five notches within 300 ms give one.
  - A touchpad swipe (deltas rising to 60, then fading over 900 ms) gives exactly one step; a second push while the first fades gives a second one.
  - `canScroll: true` gives `inside`; the fading rest right after the window reached its end is ignored, a new notch 300 ms later steps.
  - `parseHash`: `#about` 1, `#projects/tidalwave` 2 with project, `#projects/nope` 2 without, `#tools` 3 `tools`, `#hardware` 3 `hardware`, `#til` text, `#homelab` 5, `#contact` 6, `#top` 0, `#<unknown>` and broken percent encoding `null`.
  - `positionAt` with places of unequal height, before the first and after the last.
- [ ] **Step 2: Write the failing browser tests** in `navigation.spec.ts`:
  - Wheel, `ArrowDown`/`ArrowUp`, `PageDown`/`PageUp`, `Home`/`End`, `1` to `6`, bar and brand reach the right place; `aria-current` follows. Three quick arrow presses move three places.
  - At 1000 × 600 a wheel over the setup window scrolls it to its end first; the same with `ArrowDown` while focus is inside it.
  - Every anchor above works on load and on `hashchange`; moving by hand leaves the address alone.
  - Tab into the next place scrolls there.
  - Snapping is off at 1000 × 500 and the page scrolls freely.
  - Review Focus 1: reload at place 4 and going back from another page stay at place 4. Review Focus 2: resizing 1440 × 900 to 900 × 700 to 390 × 844 at place 4 stays at place 4.
  - With the terminal open, wheel over the page and the bar still move.
  - No horizontal overflow at 320, 390, 768, 1024, 1440 and 1920px at every place.
- [ ] **Step 3: Run** both. Expected: FAIL.
- [ ] **Step 4: Implement.** `html.js` makes `#view` the scroll container with `scroll-snap-type: y mandatory` and `scroll-snap-stop: always`, places `min-height: 100cqh`, so there is no jump at start and no container without JavaScript. Thresholds from the wheel handler in `$PROTO/app.js`. Under reduced motion `go` jumps.
- [ ] **Step 5: Run** the whole suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(site): move from place to place with one gesture`.

### Task 5: Light and scene values

Pure functions, no three.js.

**Files:**
- Create: `src/scripts/scene/{daylight,mapping}.ts`
- Test: `tests/e2e/daylight.spec.ts`, `tests/e2e/mapping.spec.ts`

**Interfaces:**
- Consumes: `Status`, `Weather` from `live/status.ts`; `Scene`, `sceneFor`, `WallpaperPreview` from `wallpaper/scene.ts`; `moonPhase`.
- Produces:

```ts
// daylight.ts
export interface Light { top: string; low: string; key: string; keyPower: number; hemi: string; hemiPower: number; stars: number; sun: number | null }  // sun: 0 at sunrise to 1 at sunset, null at night
export function sunTimes(weather: Weather | null, now: Date): { rise: number; set: number };   // minutes of the Berlin day
export function lightAt(minutes: number, sun: { rise: number; set: number }): Light;

// mapping.ts
export interface Rack { name: string | null; share: number | null; ready: boolean }
export interface SceneValues {
  light: Light; moon: number;
  sky: { clouds: 0 | 1; fog: boolean; rain: 0 | 1 | 2 | 3; snow: 0 | 1 | 2 | 3; storm: boolean };
  ground: boolean;                       // snow on the ground
  load: number;                          // 0 to 1
  racks: Rack[];
  houses: Record<string, 'lit' | 'dark' | 'faint'>;
}
export function sceneValues(status: Status | null, projects: { name: string; live: boolean }[], now: Date, preview: WallpaperPreview | null): SceneValues;
```

- [ ] **Step 1: Write the failing tests:**
  - `sunTimes` uses the API values; without them a table per month (June 05:15 / 21:15, December 07:55 / 16:20, others in between), also for a visitor in another time zone.
  - `lightAt` interpolates the rows of `HOURS` in `$PROTO/world.js`, stretched to the real sunrise and sunset: noon in June and in December is full day, 21:00 in June is not night, midnight is night with `stars` 1, the value is continuous over midnight.
  - `ground` is true for `snow_cm >= 1`; for `snow_cm: null` only while a snow code is reported; false for `snow_cm: 0`.
  - `load` is `cpu_pct / 100` clamped, `0.15` without data. No cluster gives three racks with `name: null`; a node without storage has `share: null`; `ready: null` counts as ready.
  - A project with a site is `lit` when up or unknown and `dark` when down; without a site `faint`.
  - Every entry of `PREVIEW_PRESETS` gives a matching light and sky, whatever the real time is; the preview moon wins.
- [ ] **Step 2: Run**, expected FAIL. **Step 3: Implement. Step 4: Run**, expected PASS.
- [ ] **Step 5: Commit** `feat(scene): map time, weather and status to scene values`.

### Task 6: The scene: sky, land, camera and fallback

**Files:**
- Create: `src/scripts/scene/{index,loader,kit,camera,sky,terrain}.ts`
- Modify: `package.json`, `pnpm-lock.yaml`, `src/scripts/site/main.ts`, `src/components/HomePage.astro`, `src/components/Wallpaper.astro`
- Test: `tests/e2e/landscape.spec.ts`

**Interfaces:**
- Consumes: `SceneValues`, `Navigator`, `Panes`.
- Produces:

```ts
// index.ts
export interface SceneInput { projects: { name: string; live: boolean }[]; tools: { label: string; value: string }[]; logo: string; palette: string[]; reduced: boolean }
export interface Label { id: string; x: number; y: number; visible: boolean }   // id: "project:<name>" or "node:<name>"
export type Hit = { kind: 'project'; name: string } | { kind: 'terminal' } | null;
export interface SceneHandle {
  position(p: number): void;
  lean(target: { project: string } | { pane: string } | null): void;
  apply(v: SceneValues): void;
  accents(colors: Record<'teal' | 'yellow' | 'red' | 'green' | 'sky', string>): void;
  pick(x: number, y: number): Hit;
  onFrame(cb: (labels: Label[]) => void): void;
  skyLuminance(y: number): number;       // 0 = top edge of the first screen
  dispose(): void;
}
export function createScene(canvas: HTMLCanvasElement, input: SceneInput): SceneHandle;

// kit.ts: seeded random, noise, height(x, z), materials, sprites, point clouds
// every subject module: export function buildX(k: Kit, input: SceneInput): Part
export interface Part { group: Object3D; apply?(v: SceneValues): void; tick?(dt: number, position: number): void; labels?(): { id: string; at: Vector3 }[]; hits?(): { object: Object3D; hit: Hit }[] }

// loader.ts
export function loadScene(input: SceneInput, onReady: (s: SceneHandle) => void, onLost: () => void): void;
```

  State for tests and styles: `html[data-scene="off" | "loading" | "on"]`.

- [ ] **Step 1: Write the failing tests** in `landscape.spec.ts`:
  - `data-scene` becomes `on`, the canvas covers the frame and is `aria-hidden`, no console errors. The scene chunk is requested only after `load`.
  - It stays `off`, the chunk is not requested and the wallpaper is visible when `getContext('webgl2')` returns null, or with `navigator.connection.saveData`.
  - An exception while building, and `WEBGL_lose_context`, both lead to `off` with the wallpaper back; navigation and overlays still work; project buttons are visible again.
  - The camera position follows navigation: `window.__scene` exists only when the page is opened with `?debug` and exposes position and render info. After `go(3)` the position settles at 3; after a reload at place 4 it starts at 4 (Review Focus 1).
  - Reduced motion: position changes at once, no frames are drawn while nothing changes. A hidden tab draws no frames.
  - The 404 page does not load the scene.
- [ ] **Step 2: Run**, expected FAIL.
- [ ] **Step 3: Install** `three@0.188.0` and `@types/three@0.188.0`, exact versions.
- [ ] **Step 4: Implement.** Named imports from `three` only. Camera stops and smoothing from `STOPS` and `aim()`, the render loop with the adaptive pixel ratio from `pace()` (cap 1.75, floor 0.75), dome, stars, moon, sun, terrain, trees and cut from `$PROTO/world.js`. The moon uses `moonPhase` and `moonPath`. When the scene is on, the wallpaper's particles stop.
- [ ] **Step 5: Check the size:** `gzip -9c dist/_astro/<scene chunk> | wc -c` is at most 184320. Add this as a test in `landscape.spec.ts` that sums all chunks loaded because of the scene.
- [ ] **Step 6: Run** the whole suite, expected PASS. Look at places 0 and 6 at night and at noon.
- [ ] **Step 7: Commit** `feat(scene): draw the landscape behind the page`.

### Task 7: The places in the scene

**Files:**
- Create: `src/scripts/scene/{plant,village,workshop,yard,room,reservoir}.ts`, `src/scripts/site/labels.ts`
- Modify: `src/scripts/scene/index.ts`, `src/scripts/site/main.ts`
- Test: `tests/e2e/landscape.spec.ts`, `tests/e2e/labels.spec.ts`

**Interfaces:**
- Consumes: `Part`, `Kit`, `SceneHandle`, `Panes`, `Overlays`.
- Produces:

```ts
// village.ts
export const PLOTS: readonly [x: number, z: number, scale: number, turn: number][];   // twelve
// room.ts
export function rackLayout(count: number): { x: number; scale: number }[];            // inside x -17..17
// labels.ts
export function layoutLabels(labels: { id: string; x: number; y: number; w: number }[], free: { left: number; right: number }): { id: string; x: number; y: number; visible: boolean }[];
```

- [ ] **Step 1: Write the failing tests:**
  - `PLOTS` has twelve entries, the first seven are those of the prototype, no two houses overlap, and none stands in the way of plant or workshop.
  - `rackLayout` for 1, 3, 4 and 8 stays inside the room without overlap.
  - `layoutLabels` keeps labels inside the free area and apart from each other; all seven project labels are visible at 1440 × 900 and at 390 × 844.
  - In the browser at place 2: clicking the label of studyrun shows its pane; clicking a house (screen position from `?debug`) does the same; clicking or selecting text in the window does not. Labels are buttons, reachable with Tab, `aria-pressed` on the selected one. Clicking the monitor at place 3 opens the terminal.
  - With the scene on, the plain project buttons are hidden, and labels are hidden from places other than 2 and 5.
- [ ] **Step 2: Run**, expected FAIL.
- [ ] **Step 3: Implement** from the matching blocks of `$PROTO/world.js` (houses, plant and pipe, room and racks, cables, workshop, yard, gas). Label clamping from the frame callback in `$PROTO/app.js`. The camera leans to the chosen house, and at place 4 a little to the car (`car`) or the campfire (`pax`, `cats`).
- [ ] **Step 4: Run** the whole suite, expected PASS. Look at every place next to the prototype.
- [ ] **Step 5: Commit** `feat(scene): build the places`.

### Task 8: Real data, weather and themes in the scene

**Files:**
- Create: `src/scripts/scene/weather.ts`
- Modify: `src/scripts/scene/*.ts`, `src/scripts/site/main.ts`, `src/data/ui.ts`
- Test: `tests/e2e/landscape-live.spec.ts`

**Interfaces:**
- Consumes: `sceneValues`, `SceneHandle.apply`, `accents`, `subscribe`/`latest`, `THEME_EVENT`, `WALLPAPER_PREVIEW_EVENT`.
- Produces: with `?debug`, `window.__scene.values` is the last applied `SceneValues`.

- [ ] **Step 1: Write the failing tests:**
  - Values arrive whether the status comes before or after the scene is ready. `weather --preview snow` in the terminal changes them while the terminal stays open, `--preview off` returns to the real weather.
  - API down from the start: light by the clock, three racks without labels, no console errors.
  - Review Focus 4: clusters with 1, 4 and 8 nodes and with `storage_total: null` or `0` build, labels contain no `NaN`, a node that is not ready turns red. A changed node list rebuilds the racks without leaking geometries (`info.memory.geometries` is the same after five changes back and forth).
  - Review Focus 5: with `page.clock`, a tab hidden at 12:00 and shown at 22:00 has night light in the first frame, and no moving part jumps more than 50 ms worth of motion.
  - Changing the flavor changes the accents and not the sky.
  - Reduced motion: no lightning, no falling particles in motion; snow on the ground still shows.
  - The tagline and other text on the picture reach 4.5:1 against `skyLuminance` for every full hour, clear and overcast.
- [ ] **Step 2: Run**, expected FAIL.
- [ ] **Step 3: Implement.** Clouds, fog, rain, snowfall and lightning in `weather.ts`; ground snow as `paintLand` and `setSnow` in the prototype. Light is recomputed once a minute and when the tab becomes visible.
- [ ] **Step 4: Run** the whole suite, expected PASS.
- [ ] **Step 5: Look at** every place at night, noon, dusk, in rain, fog, storm and snow, in mocha and latte (contact sheets, not committed), and fix what looks wrong.
- [ ] **Step 6: Commit** `feat(scene): show time, weather and the homelab`.

### Task 9: Phones, speed and accessibility

**Files:**
- Modify: as findings require in `src/components/places/`, `src/components/{Nav,Overlays}.astro`, `src/scripts/scene/`
- Test: `tests/e2e/fit.spec.ts`

- [ ] **Step 1: Write the tests** in `fit.spec.ts`:
  - At 1440 × 900 and 1920 × 1080 no window scrolls inside, for every pane and every project, in both languages.
  - At 390 × 844 the window lies in the lower part, scrolls inside, and the scene stays visible above it; touch targets in the bar and tabs are at least 44px high; the terminal takes the lower half; the start shows name, tagline and weather line without overlap.
  - With `hasTouch`, a swipe moves one place, and a swipe inside an overflowing window scrolls the window first.
  - Tab order runs through bar, place, labels, overlays without a trap, and focus is visible on each stop.
- [ ] **Step 2: Run**, fix the findings, run again. Expected: PASS.
- [ ] **Step 3: Measure** Lighthouse (mobile) on builds of `master` and this branch, three runs each on the same machine, and record LCP, CLS and total blocking time in the pull request. LCP must not be worse. If blocking time suffers, build the scene in slices between idle callbacks.
- [ ] **Step 4: Commit** `feat(site): fit phones and keep the page fast`.

### Task 10: Preview, pictures and documentation

**Files:**
- Create: `scripts/preview-bundle.mjs`
- Modify: `astro.config.mjs`, `README.md`, `public/og-image.png`, `public/og-image-en.png`, `package.json`
- Test: `tests/e2e/preview-bundle.spec.ts`

**Interfaces:**
- Produces: `node scripts/preview-bundle.mjs --status <file.json> --out <dir>` writes a copy of `dist/` with relative asset paths that answers `/api/status` and `/api/github` from the file, without any change to product code.

- [ ] **Step 1: Write the failing test:** the bundle, served from a subfolder, shows the weather from the file, the scene turns `on`, and no request leaves the folder.
- [ ] **Step 2: Run**, expected FAIL. **Step 3: Implement. Step 4: Run**, expected PASS.
- [ ] **Step 5: Dev proxy:** `vite.server.proxy` in `astro.config.mjs` passes `/api` to `https://paul.wtf`, overridable with `API_PROXY`. Check that `corepack pnpm dev` shows live data.
- [ ] **Step 6: New social pictures** from the start place at night, 1200 × 630, German and English.
- [ ] **Step 7: README:** replace the parts on desktop mode and the live drawer, describe places, keys, the scene modules, fallbacks, `?debug`, preview and proxy.
- [ ] **Step 8: Clean up:** remove unused strings, styles and files. `git grep -in "desktop mode\|scratchpad\|workspace" src README.md` finds only what still exists.
- [ ] **Step 9: Run** API suite, whole browser suite and `astro check`. Expected: PASS.
- [ ] **Step 10: Commit** `docs: describe the landscape homepage`.

## After the last task

1. Review of the whole branch, fix the findings.
2. Private preview page for Paul with a current status snapshot. He tries smoothness and swiping on his desktop (target 60 frames per second) and phone (at least 30).
3. Pull request with the Lighthouse numbers. Merge and release only when Paul says so.
