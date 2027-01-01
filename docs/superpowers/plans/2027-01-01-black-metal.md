# Black Metal as the default theme of paul.wtf: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Black Metal is the fifth theme and the default, on the page and in the 3D landscape, and can be switched live.

**Architecture:** The page follows its tokens. In the scene a single number, `grade` (0 for Catppuccin, 1 for Black Metal), travels with light and weather through `air.ts` and fades like them. Models are regraded in three's custom tone mapping with `toneMappingExposure` as the strength. Sky and weather get own light values and uniforms.

**Tech Stack:** Astro 7, TypeScript, three.js 0.188.0 (pinned), Playwright

**Spec:** `docs/superpowers/specs/2027-01-01-black-metal-design.md`

## Global Constraints

- Branch `feat/black-metal`. No new dependency, no new models, no change to camera, places or weather logic.
- The four Catppuccin flavors look exactly as before, on the page and in the landscape.
- The default theme has no `data-theme` attribute. The storage key stays `paulwtf:theme`.
- Black Metal keyframes never have `#000000` as `top`.
- Text has at least 4.5:1 at every time of day and in any weather.
- A theme switch compiles no shader.
- No comments that retell the code. New comments are English.
- Conventional Commits, signed. No tool or AI attribution anywhere.

## Local setup

`pnpm install --frozen-lockfile` once. Playwright builds and serves the site itself:

```bash
BROWSER_BIN="$CHROME_PATH" pnpm test:e2e --project=page
BROWSER_BIN="$CHROME_PATH" pnpm test:e2e --project=scene
```

`scene` draws on the CPU and takes long. Run single files during a task (`landscape-live`, for example) and the whole project at the end of Tasks 4 and 5. Before Task 1, run `pnpm astro check` and both projects once and write down the result.

## Review Focus

1. A visitor who stored `mocha` long ago: Mocha from the first paint, without a flash of black. (Task 1)
2. Frappé and Macchiato: card shadow, ink and hills as before, although `:root` has changed. (Task 1)
3. Switching the theme while the tab is hidden, the lock screen is on, or the scene is still loading: the landscape has the right colors afterwards. (Task 4)
4. Clouds, fog and a thunderstorm in Black Metal: no blue cast, and text stays readable. (Task 5)
5. Reduced motion or no GPU: a switch shows the new landscape at once instead of a half-faded one. (Task 4)

---

### Task 1: Five themes, Black Metal first

**Files:**
- Modify: `src/scripts/theme.ts`, `src/styles/tokens.css:1-150`, `src/layouts/Layout.astro:44-58`, `src/components/Nav.astro:46,274-277`, `src/scripts/site/main.ts:93-98`, `src/data/ui.ts:218,488`
- Test: `tests/e2e/theme.spec.ts`, `english.spec.ts:216-239`, `launcher.spec.ts:61-84`, and the files that pin Mocha values: `homelab.spec.ts:44`, `project-state.spec.ts:7-8`, `notfound.spec.ts:10`, `wallpaper.spec.ts:49`, `week.spec.ts:41`, `refinements.spec.ts:12`

**Interfaces:**
- Produces:

```ts
export const FLAVORS = ['black-metal', 'latte', 'frappe', 'macchiato', 'mocha'] as const;
/** 1 for the theme that takes the color out of the landscape. */
export const gradeOf = (flavor: Flavor): 0 | 1 => (flavor === 'black-metal' ? 1 : 0);
```

- [ ] **Step 1: Write the failing tests in `theme.spec.ts`**

- The default test: no attribute, `--base` is `#121212`, `theme` prints `black-metal`, `theme-color` is `#000000`.
- `` test('a stored mocha stays mocha') ``: with `paulwtf:theme` set to `mocha` by `addInitScript`, `/` and `/nope` have `data-theme="mocha"`, body background `rgb(17, 17, 27)`, `--base` `#1e1e2e`, and `theme-color` `#181825`.
- `` test('going back to black-metal removes the attribute') `` replaces "theme mocha goes back to the default", with body background `rgb(0, 0, 0)` and stored value `black-metal`.
- `` test('the dark Catppuccin flavors keep their shadow and hills') ``: for `frappe`, `macchiato` and `mocha`, `--card-shadow` is `0 10px 30px -12px rgba(0, 0, 0, 0.55)`. In `mocha`, `--hill-1` to `--hill-4` are `#1c2030`, `#181d29`, `#131622`, `#0d0d15`.
- Unknown flavor: the message lists `black-metal, latte, frappe, macchiato, mocha`.
- The picker: `black-metal` is checked at first. Choosing `mocha` there sets the attribute.

- [ ] **Step 2: Run them and see them fail**

Run: `BROWSER_BIN="$CHROME_PATH" pnpm test:e2e --project=page theme`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `tokens.css`: `:root` gets the Black Metal table from the spec. The color values it has today move to `:root[data-theme='mocha']`. `--card-shadow` for the three dark Catppuccin flavors goes into a shared rule. Shape, motion and type stay in `:root`. The head comment describes the new default.
- `theme.ts`: `FLAVORS`, `DEFAULT = 'black-metal'`, `gradeOf`.
- `Layout.astro`: the inline list becomes `['latte', 'frappe', 'macchiato', 'mocha']`, `theme-color` `#000000`.
- `Nav.astro`: `aria-checked` compares with `FLAVORS[0]`. New swatch: `#121212` with an inset ring in `#e78a53`.
- `main.ts`: detail "Bathory" for `black-metal`, "Catppuccin" for the rest.
- `ui.ts`: "Farbschema wechseln" and "switch the color scheme".

- [ ] **Step 4: Update the tests that pin old values**

| Old | New | Files |
|---|---|---|
| `rgb(166, 227, 161)` | `rgb(111, 153, 153)` | homelab, project-state |
| `rgb(243, 139, 168)` | `rgb(231, 138, 83)` | project-state, notfound |
| `rgb(148, 226, 213)` | `rgb(193, 193, 193)` | week, launcher |
| `rgb(28, 32, 48)` | `rgb(26, 26, 26)` | wallpaper |
| `rgb(24, 24, 37)`, `rgb(17, 17, 27)` | `rgb(0, 0, 0)` | launcher |

"labels are not teal" in `refinements.spec.ts` runs with `mocha` stored, otherwise it checks nothing. `english.spec.ts` and `launcher.spec.ts` get the new texts, and the launcher test also expects `theme black-metalBathorytheme`.

- [ ] **Step 5: Run and commit**

Run: `pnpm astro check`, then the whole `page` project
Expected: PASS. The lock screen still has its fixed colors and changes in Task 2. The `scene` project is not run here: `landscape-live.spec.ts:258` pins the red of Mocha and fails until Task 4.

```bash
git add src tests
git commit -m "feat(theme): add Black Metal and make it the default"
```

### Task 2: Light and links on the page

**Files:**
- Modify: `src/styles/tokens.css`, `src/components/HomePage.astro:62-72,103-111`, `src/components/Overlays.astro:182,311,338-341,350,382,387`, `src/components/live/LiveWidgets.astro:75-91`, `src/scripts/site/lock.ts`, `src/components/Nav.astro:112`, `src/components/places/Sidefacts.astro:229-230,248`, `Window.astro:114`, `Projects.astro:123`, `Contact.astro:88` (the last three in `src/components/places/`), `src/data/tools.ts:17-20`, `public/favicon.svg`
- Test: `tests/e2e/theme.spec.ts`, `lock.spec.ts`, `live.spec.ts`, `fit.spec.ts:234`

**Interfaces:**
- Consumes: the `:root` and Catppuccin blocks from Task 1.
- Produces: the tokens `--live`, `--link-line`, `--link-weight`, `--scene-ink`, `--scene-ink-accent`, `--scene-live`, `--scene-ground` and `--scene-shadow` with the values from the spec. Put the Catppuccin values into one rule for all four flavors.

- [ ] **Step 1: Write the failing tests**

- `live.spec.ts`: with music in state `playing` the note is `rgb(231, 138, 83)`, with `recent` it is `rgb(193, 193, 193)`. The same for the bars of the equalizer. With `mocha` stored it is `rgb(148, 226, 213)` in both states.
- `lock.spec.ts:30-31`: the clock is `rgb(193, 193, 193)`, the note `rgb(231, 138, 83)` while playing and `rgb(193, 193, 193)` for `recent`. With `mocha` stored both are `rgb(148, 226, 213)`. The readability test runs for `black-metal` too.
- `theme.spec.ts`, `` test('links show hover without relying on color') ``: in Black Metal, `.brand` and a `.release .tag` get `underline` on hover, `.repo` and a `.text-link` get a thickness of `2px`. In `mocha`, `.brand` keeps `none`.
- `fit.spec.ts`: the loop over themes gets `black-metal`, and the fallback for a missing attribute becomes `black-metal`.
- `landscape.spec.ts:841` watches the ink change while the scene loads. In Black Metal the ink is the same before and after, so the test stores `mocha` and keeps its values.

- [ ] **Step 2: Run them and see them fail**

Run: `BROWSER_BIN="$CHROME_PATH" pnpm test:e2e --project=page live lock theme fit`
Expected: FAIL in the new cases.

- [ ] **Step 3: Implement**

- Replace the fixed colors with the tokens. The `@property` initial values become `#c1c1c1`.
- `.live-w[data-state='playing'] :is(.note, .eq i)` uses `--live`. At rest both stay `--teal`.
- `lock.ts` copies the state of the music to `data-state` on the track line. `.lock-track .note` is `--ink-accent`, and `--scene-live` while playing.
- Hover rules as listed in the spec, with `--link-line` and `--link-weight`.
- Print colors, the fastfetch row and the favicon from the spec.

- [ ] **Step 4: Run and commit**

Run: `pnpm astro check`, the whole `page` project, then `landscape.spec.ts` in `scene`
Expected: PASS.

```bash
git add src public tests
git commit -m "feat(theme): light the note and underline links on hover"
```

### Task 3: Light values for a grey landscape

**Files:**
- Modify: `src/scripts/scene/daylight.ts:63-112`, `src/scripts/scene/mapping.ts:10-60`, `src/scripts/scene/air.ts:4-7,26-41`
- Test: `tests/e2e/daylight.spec.ts`, `mapping.spec.ts`

**Interfaces:**
- Produces:

```ts
export function lightAt(minutes: number, sun: SunTimes, grade?: 0 | 1): Light; // default 0
export function sceneValues(
  status: Status | null, projects: { name: string; live: boolean }[],
  now: Date, preview: WallpaperPreview | null, grade?: 0 | 1 // default 0
): SceneValues; // has `grade: 0 | 1`
```

`Air` gets the number `grade`, blended like the others.

- [ ] **Step 1: Write the failing tests**

- `daylight.spec.ts`: with grade 1, midnight is `{ top: '#050505', low: '#1c1c1c', key: '#d0d0d0', hemi: '#6a6a6a' }` and noon `{ top: '#3c3c3c', low: '#9a9a9a', key: '#e6e6e6', hemi: '#a4a4a4' }`. `keyPower`, `hemiPower`, `stars` and `sun` equal those of grade 0 in every minute of the day.
- `` test('the grey sky is never fully black') ``: for every minute and for `JUNE`, `DECEMBER` and `SHORTEST`, no `top` is `#000000`.
- The existing test "changes without a jump" runs for both grades.
- `mapping.spec.ts`: `sceneValues(...)` has `grade: 0` by default. With 1 it has `grade: 1`, the preset `night` has `top: '#050505'`, `golden` has `low: '#6e4a36'`, and sky, racks and houses are the same as with 0.

- [ ] **Step 2: Run them and see them fail**

Run: `BROWSER_BIN="$CHROME_PATH" pnpm test:e2e --project=page daylight mapping`
Expected: FAIL.

- [ ] **Step 3: Implement**

The second set of keyframes takes its times, powers and stars from the first, so write only the four colors per keyframe. `MORNING` and `EVENING` become one list of times with both lights.

- [ ] **Step 4: Run and commit**

Run: the command from Step 2, then `pnpm astro check`
Expected: PASS. The existing Catppuccin values have not changed.

```bash
git add src/scripts/scene tests/e2e/daylight.spec.ts tests/e2e/mapping.spec.ts
git commit -m "feat(scene): add light values for the grey landscape"
```

### Task 4: Draw the grey landscape

**Files:**
- Create: `src/scripts/scene/grade.ts`, `tests/e2e/grade.spec.ts`
- Modify: `src/scripts/scene/index.ts:42-46,126-150,215-222`, `src/scripts/scene/sky.ts:46-60,80-96,140-150,214-224,262-312`, `src/scripts/scene/kit.ts:250-268`, `src/scripts/scene/yard.ts:24,57-80,112-116`, `src/scripts/site/landscape.ts:72-90,123`
- Test: `tests/e2e/landscape-live.spec.ts`

**Interfaces:**
- Consumes: `gradeOf` and `currentFlavor` from `theme.ts`, `sceneValues(…, grade)` and `Air.grade`.
- Produces:

```ts
// grade.ts
/** Puts the grading into three's custom tone mapping. Throws if three has changed the function it replaces. */
export function installGrade(renderer: Pick<WebGLRenderer, 'toneMapping' | 'toneMappingExposure'>): void;

// index.ts: null keeps the fixed colors of flames and rear lights
export type Accents = Record<'teal' | 'yellow' | 'red' | 'green' | 'sky', string> & { ember: string | null; palette: string[] };

// kit.ts
ember<M extends Material & { color: Color }>(material: M): M;
```

- [ ] **Step 1: Write the failing unit tests in `grade.spec.ts`**

- `installGrade` sets `toneMapping` to `CustomToneMapping` and `toneMappingExposure` to 0. `ShaderChunk.tonemapping_pars_fragment` then contains the new function once, also after a second call.
- With a `ShaderChunk` whose `CustomToneMapping` is worded differently, it throws. Restore the chunk afterwards.

- [ ] **Step 2: Write the failing scene tests in `landscape-live.spec.ts`**

- The test "another flavor changes the accents and not the sky" first stores `mocha`. The test "a node that is not ready turns red" stores `mocha` too, because its helper counts pixels of that red. A second one without it expects the label in `rgb(231, 138, 83)`.
- `` test('Black Metal and Mocha switch back and forth') ``: take the pictures `SKY`, `VILLAGE` and `RACKS` in Black Metal, run `theme mocha`, take them again, run `theme black-metal`, take them a third time. The first and second differ in all three (`difference` above 40 for village and racks, above 0 for the sky). The first and third are equal. `window.__scene.info.programs.length` is the same at the end as before the first switch.
- `` test('a switch on the lock screen shows after unlocking') ``: lock, set `data-theme="mocha"` on `<html>` and dispatch `paulwtf:theme` on `window`, which is what `setFlavor` does, unlock, and expect the Mocha sky.
- `` test('a switch shows at once under reduced motion') ``: with `reducedMotion: 'reduce'`, two frames after the switch the sky equals the one after a reload in that theme.
- `` test('sky and snow are grey in Black Metal') ``: at `NOON` and `NIGHT` with snow on the ground, the median of `max(r, g, b) - min(r, g, b)` over `SKY` and over `VILLAGE` is at most 4. With `mocha` stored the sky at `NOON` has more than 10, which shows that the measurement can tell the two apart.
- `` test('the campfire burns orange') ``: at the campfire in `NIGHT`, at least 30 pixels have `r > 180`, `r > 1.4 * g` and `g > b`.

- [ ] **Step 3: Run them and see them fail**

Run: `BROWSER_BIN="$CHROME_PATH" pnpm test:e2e grade landscape-live`
Expected: FAIL.

- [ ] **Step 4: Implement the grading**

`grade.ts` replaces `vec3 CustomToneMapping( vec3 color ) { return color; }` in `ShaderChunk.tonemapping_pars_fragment` with the function from the spec, copied as it stands there. `createScene` calls `installGrade(renderer)` right after it has made the renderer, before any material compiles. `change()` sets `renderer.toneMappingExposure = air.now.grade`.

- [ ] **Step 5: Implement sky and weather**

- `dull()` mixes its factors from (0.86, 1, 1.32) to (1, 1, 1) with `now.grade`.
- `SKY_GLSL` gets `uniform vec3 bolt` instead of the fixed lightning color: `(.045, .05, .08)` at 0 and `(.05, .05, .05)` at 1. It belongs to `SkyTones`, so the clouds get it with the rest.
- `BRIGHTEST` becomes a `uniform vec2 brightest` of the shade: `(0.1, 0.15)` at 0 and `(0.075, 0.075)` at 1.
- `1 / luminance(top)` becomes `1 / Math.max(luminance(top), 1e-4)`.

- [ ] **Step 6: Implement flames and rear lights**

- `kit.ember(material)` remembers the own color of the material. `paint` sets `colors.ember`, or the own color if that is `null`.
- `yard.ts`: the second and the fourth flame use it. The rear lights leave the shared pile and become a pile of their own with `k.ember(k.glow('#f38ba8'))`. Do not change the order of calls to `k.random()`.

- [ ] **Step 7: Connect the page**

In `landscape.ts`, `show()` passes `gradeOf(currentFlavor())`, `paint()` passes `ember: gradeOf(currentFlavor()) ? color('red') : null`, and `THEME_EVENT` calls both. `show()` does nothing in a hidden tab and runs again when it becomes visible, so nothing else is needed there.

- [ ] **Step 8: Run and commit**

Run: `pnpm astro check`, the command from Step 3, then the whole `scene` project
Expected: PASS for the new tests. Contrast failures in `landscape`, `landscape-lock` or `places` belong to Task 5. Name them in the report.

```bash
git add src tests
git commit -m "feat(scene): take the color out of the landscape in Black Metal"
```

### Task 5: Readable at any time and in any weather

**Files:**
- Modify: `tests/e2e/landscape.spec.ts:713-733`, `landscape-labels.spec.ts:394`, `landscape-lock.spec.ts:23`, and, if a value has to move, `src/scripts/scene/daylight.ts` or `sky.ts`
- Test: the same files, and `places.spec.ts:696-716`, which already loops over `FLAVORS`

- [ ] **Step 1: Add Black Metal to the contrast tests**

- `landscape.spec.ts`: the loop becomes `['black-metal', 'mocha', 'latte']`, with a timeout of 270 s. On hover of the mail address, Black Metal expects `text-decoration-line: underline`, the others a different color as today.
- `landscape-labels.spec.ts`: all five flavors. It sets `data-theme` by hand, as `places.spec.ts` does. `data-theme="black-metal"` matches no block and so gives the values of `:root`, which is what both need.
- `landscape-lock.spec.ts`: both times for `black-metal` as well.

- [ ] **Step 2: Run them**

Run: `BROWSER_BIN="$CHROME_PATH" pnpm test:e2e landscape landscape-labels landscape-lock places`
Expected: PASS. If a case fails, move the Black Metal value it depends on (`top`, `low` or the second pair of `brightest`), never a threshold and never a Catppuccin value. Update the spec's table with it.

- [ ] **Step 3: Show that the tests can fail**

In a throwaway worktree, set the Black Metal pair of `brightest` back to `(0.1, 0.15)` and run `landscape.spec.ts`. Write down which cases fail. If none does, say so in the report, because then the changed limit is not covered.

- [ ] **Step 4: Run both projects and commit**

Run: both commands from "Local setup"
Expected: PASS.

```bash
git add src tests docs
git commit -m "test(scene): check contrast in Black Metal"
```

### Task 6: Pictures, README and a look at the result

**Files:**
- Modify: `README.md:3,98`, `public/og-image.png`, `public/og-image-en.png`

- [ ] **Step 1: Update the README**

Line 3 names Black Metal as the default and the four Catppuccin flavors. The table row becomes `| theme | accent colors; Black Metal also takes the color out of light, sky and models | |`.

- [ ] **Step 2: Make the pictures for social media**

Run: `pnpm build && BROWSER_BIN="$CHROME_PATH" pnpm capture-og`
Expected: two changed files. Open both: grey landscape, orange windows, name and tagline readable.

- [ ] **Step 3: Look at the site in a browser with a GPU**

All seven places at night, dawn, noon and dusk, then rain, snow, fog and storm through `weather --preview`. Switch between Black Metal and Mocha while the page is open, in both directions. Look for a blue cast, pale flames, lost edges between mountain and sky, and a stutter on the switch. Take screenshots of the places at night and at noon, and of the 390 px page.

- [ ] **Step 4: Check that nothing of the old default is left**

Run: `git grep -nE '#(1e1e2e|181825|11111b|94e2d5|cdd6f4)' -- src public`
Expected: only the Mocha and Catppuccin rules in `tokens.css`, the swatches in `Nav.astro` and fixed colors of the scene, which the grading covers.

- [ ] **Step 5: Run everything and commit**

Run: `pnpm astro check`, both Playwright projects
Expected: PASS.

```bash
git add README.md public
git commit -m "docs: show the Black Metal theme in README and previews"
```
