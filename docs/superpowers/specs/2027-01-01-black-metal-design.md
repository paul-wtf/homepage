# Black Metal as the default theme of paul.wtf

Date: 2027-01-01
Status: approved 2027-01-01

## Why

The page is a picture of Paul's desktop, and the desktop has moved from
Catppuccin to Black Metal (Bathory). linkhop and tidalwave follow at the same
time, so the three sites stay one family.

All three get the same rule: **only what gives light has a color.** Here that is
fire and windows. Snow, stone, forest and sky turn black and grey. Lit windows,
the campfire and warning lamps glow orange, and so does the note in the bar
while music plays.

## Goals

- Black Metal is the fifth entry in the color picker and the default.
- The landscape changes with it: models, sky, clouds and weather.
- Switching works while the page is open, in both directions, without a reload
  and without a stutter.
- Whoever chose a Catppuccin flavor keeps it, including Mocha.
- Text has a contrast of at least 4.5:1 at every time of day and in any weather.

## Non-goals

- The four Catppuccin flavors do not change, neither on the page nor in the
  landscape.
- No light Black Metal theme here. Latte stays the light choice. linkhop and
  tidalwave need a grey light theme because they have exactly two themes, one of
  them light.
- No new models, no change to camera, places, weather logic or texts beyond the
  ones listed.

It would be a failure if the page looked like a photo with the saturation turned
down, or if Mocha visitors found their page changed.

## Approaches

| | What | Cost |
|---|---|---|
| **A (chosen by Paul)** | All three sites change, here with Black Metal as the default | The largest change, mostly in the 3D scene |
| B | Only the homepage changes | The previews of linkhop and tidalwave stay blue and mauve in black windows |
| C | Black Metal as a choice, Mocha stays the default | Few visitors would see it |

For the models there were two ways. Giving each of several hundred materials a
second color means touching every builder and keeping both in step. Regrading the
finished pixel in one place needs a few lines and covers models added later. The
second is used.

## Theme switch

- `FLAVORS` in `src/scripts/theme.ts` becomes `black-metal`, `latte`, `frappe`,
  `macchiato`, `mocha`, and `DEFAULT` becomes `black-metal`. The default still
  has no `data-theme` attribute.
- Mocha gets its own block `:root[data-theme='mocha']`. The inline script in
  `Layout.astro` learns the name too. Until now a stored `mocha` meant "no
  attribute", so without this those visitors would land on Black Metal.
- Nothing stored, or something unknown: Black Metal.
- `theme-color` in `Layout.astro` becomes `#000000`.
- The picker marks `black-metal` as checked in the HTML. Its swatch is `#121212`
  with a `#e78a53` ring.
- The launcher shows "Bathory" as the detail for `theme black-metal` and
  "Catppuccin" for the others.
- The help text of `theme` becomes "Farbschema wechseln" and "switch the color
  scheme". The error for an unknown name lists five names.

## Colors

`:root` in `src/styles/tokens.css` gets these values. What `:root` holds today
moves to the Mocha block.

| Token | Black Metal |
|---|---|
| `--crust`, `--mantle` | `#000000` |
| `--base` | `#121212` |
| `--surface0` | `#222222` |
| `--surface1` | `#333333` |
| `--overlay0` (decoration only) | `#444444` |
| `--overlay2`, `--subtext0` | `#999999` |
| `--subtext1` | `#aaaaaa` |
| `--text`, `--teal`, `--sky` | `#c1c1c1` |
| `--red`, `--sun` | `#e78a53` |
| `--green` | `#6f9999` |
| `--hill-1` to `--hill-4` | `#1a1a1a` `#131313` `#0b0b0b` `#000000` |
| `--card-shadow` | `0 0 0 1px #222222` |

`--green` is a step lighter than the `#5f8787` of the palette. It is text on
`#222222` in the tags and the project state, where the original has 4.0:1 and
this one 5.1:1.

Frappé and Macchiato inherit `--card-shadow` from `:root` today. They and Mocha
need the old shadow spelled out, or they would change.

New tokens, set in `:root` and overridden for the four Catppuccin flavors:

| Token | Black Metal | Catppuccin | Used for |
|---|---|---|---|
| `--live` | `#e78a53` | `var(--teal)` | note and equalizer in the bar while music plays |
| `--link-line` | `underline` | `none` | see below |
| `--link-weight` | `2px` | `auto` | see below |
| `--scene-ink` | `#c1c1c1` | `#eef2ff` | text on the picture and on the lock screen |
| `--scene-ink-accent` | `#c1c1c1` | `#94e2d5` | name, labels and lock clock |
| `--scene-live` | `#e78a53` | `#94e2d5` | the note on the lock screen |
| `--scene-ground` | `#000000` | `#11111b` | behind the lock screen |
| `--scene-shadow` | `rgb(0 0 0 / 0.85)` | `rgb(10 22 32 / 0.85)` | behind the mail address |

These replace the fixed values in `HomePage.astro` and `Overlays.astro`. The
`@property` rules for `--ink` and `--ink-accent` get `#c1c1c1` as initial value.

`--live` applies only in the state `playing`. For a song that is over, note and
equalizer stay `--teal`. The lock screen does the same with `--scene-live`.

The accent is now the same color as the text, so a hover that turns one into the
other changes nothing. `.brand`, `.week-tracks a`, `.release .tag` and `.mail`
take `text-decoration-line: var(--link-line)` on hover. `.text-link`, `.repo` and
`.term-link` are underlined already and take
`text-decoration-thickness: var(--link-weight)`.

Also changed:

- `src/data/tools.ts`: the color row in fastfetch shows the terminal, so it
  becomes `#333333 #5f8787 #fbcb97 #e78a53 #888888 #999999 #aaaaaa #c1c1c1`, in
  every flavor as before.
- `Sidefacts.astro`: the heat map prints in `#3c3c3c` on `#e6e6e6`.
- `public/favicon.svg`: `#c1c1c1` tile with `#000000` letters.
- In Black Metal, the dot of a cluster node that is not ready is a hollow 2 px
  ring in `--red` (`--down-fill`, `--down-ring`), because a solid one would
  differ from a ready node by hue alone.
- The links in the bar popout take `--link-weight` on hover.
- The SVG wallpaper follows through its tokens. Its golden hour and twilight turn
  orange because they mix in `--sun` and `--red`.

## The landscape

### Models

three.js has one official place for a custom tone curve, `CustomToneMapping` in
`ShaderChunk.tonemapping_pars_fragment`. All its built-in materials run through
it, which covers models, glows, stars, the moon and every drawn texture. The
renderer gets `toneMapping = CustomToneMapping`, and the function becomes:

```glsl
vec3 CustomToneMapping( vec3 color ) {
  float y = dot(color, vec3(.2126, .7152, .0722));
  float warm = smoothstep(.45, .8, (color.r - color.b) / max(color.r, .0001)) * step(color.g, color.r);
  vec3 graded = mix(vec3(y) * .7, y * vec3(1.95, .62, .22), warm);
  return mix(color, graded, toneMappingExposure);
}
```

Strongly warm pixels turn orange, all others grey. `toneMappingExposure` is a
number of the renderer and serves as the strength: 0 for Catppuccin, 1 for Black
Metal.

This was tried with three 0.188.0 on a lit model, an unlit one, a sprite and a
point. At 0 every color is identical to a renderer without tone mapping. At 1
blue and teal are grey and orange stays orange. Going from 0 to 1 and back gives
the first picture again and compiles no new shader, so switching does not
stutter.

Windows, beacon and rack alarms follow `--sun` and `--red` and come out orange.
Two things have fixed colors that are too pale for that: two of the four flames
(`#f9e2af`, `#f38ba8`) and the rear lights of the car (`#f38ba8`, both in
`yard.ts`). They take `#e78a53` in Black Metal and keep their color under
Catppuccin. The threshold stays, because lowering it would color walls and roofs
as well. The glow of the sun stays pale.

### Sky, clouds and weather

These are `ShaderMaterial`s without that step and get their own values.

`daylight.ts` gets a second set of keyframes. Times, powers and stars stay.

| | `top` | `low` | `key` | `hemi` |
|---|---|---|---|---|
| Night | `#050505` | `#1c1c1c` | `#d0d0d0` | `#6a6a6a` |
| Dawn | `#0c0c0c` | `#6a5a50` | `#d8c4b4` | `#7c7c7c` |
| Day | `#3c3c3c` | `#9a9a9a` | `#e6e6e6` | `#a4a4a4` |
| Dusk | `#0a0a0a` | `#6e4a36` | `#e0b090` | `#747474` |
| Late dusk | `#040404` | `#2e2826` | `#c8c8c8` | `#6c6c6c` |

Night and day are neutral. Dawn and dusk are warm on purpose: the sun is a light
source too. Walls that face it may take on some orange, as in the dusk picture
of the concept.

- `lightAt` and `sceneValues` take the flavor. `SceneValues` gets `grade`, 0 or
  1, and `air.ts` blends it like the weather, so a switch fades with the sky.
  `index.ts` passes it on as `toneMappingExposure`.
- `landscape.ts` applies new scene values when the flavor changes. Today it only
  repaints the accents.
- `dull()` in `sky.ts` tints clouded light blue (0.86, 1, 1.32). With `grade` it
  goes to neutral (1, 1, 1).
- The lightning in `SKY_GLSL` is slightly blue and becomes neutral the same way.
- Rain, snow and clouds take their color from the sky and need nothing.

### Text in front of the sky

`sky.ts` darkens the sky behind the text down to a fixed brightness
(`BRIGHTEST`, 0.1 and 0.15). That limit was made for the lighter Mocha ink.
`#c1c1c1` needs 0.08 or less for 4.5:1, so Black Metal uses 0.075 for both. The
numbers are written into the shader text today and become a uniform, or a switch
would need a new shader.

## Error cases

- **A sky that is fully black breaks the picture.** `sky.ts` divides by the
  brightness of `top`, and with `#000000` the whole canvas stays black. The
  keyframes avoid it, and the division gets a lower bound as well.
- A new version of three.js that words the placeholder function differently would
  silently leave the landscape colored. The code throws if the text to replace
  is missing, and the page falls back to the wallpaper as it does for any failed
  scene. A test catches it before that.
- `localStorage` blocked: Black Metal, and switching works until the reload.
- No WebGL: the SVG wallpaper with the new tokens.

## Pictures

- `og-image.png` and `og-image-en.png` are made again with
  `scripts/capture-og.mjs` in this pull request.
- The project previews come from the running linkhop and from tidalwave's default
  branch. They turn grey once those two are merged and deployed, through the
  weekly workflow or a manual start of it. They are not part of this pull request.

## Tests

- `theme.spec.ts`: Black Metal is the default and has no attribute. A stored
  `mocha` survives a reload and shows `#1e1e2e`. The other flavors as before,
  plus the card shadow of Frappé and Macchiato.
- `mapping.spec.ts` and `daylight.spec.ts`: the existing values for Catppuccin,
  the new ones for Black Metal, and no `top` with a brightness of 0.
- `landscape-live.spec.ts`: "another flavor changes the accents and not the sky"
  stays and compares Mocha with Latte. A new test goes from Black Metal to Mocha
  and back. Sky and village have to differ, and the last picture has to match
  the first.
- A new test reads pixels of the sky and the snow in Black Metal and expects red,
  green and blue to be nearly equal at night and at noon.
- The contrast tests in `landscape`, `landscape-labels`, `landscape-lock`, `lock`,
  `fit` and `places` run for Black Metal as well.
- `landscape.spec.ts` expects the mail address to change its color on hover. In
  Black Metal it expects the underline instead.
- `english.spec.ts` and `launcher.spec.ts`: the new names and texts.
- These pin Mocha values as the default and get the new ones: `homelab`,
  `project-state`, `notfound`, `wallpaper`, `week`, `landscape-live`, `launcher`
  and `lock`. `refinements.spec.ts` would still pass but check nothing, so it is
  adapted too.
- A test sets the music to `playing` and then to `recent` and compares the color
  of the note.
- Looked at in a real browser with a GPU: all seven places at night, dawn, noon
  and dusk, with rain, snow and fog, and a live switch in both directions.

`README.md` names the five themes, and its table says that the theme changes
accent colors, light and sky.

## Order

Last, after linkhop and tidalwave. Each repo gets one pull request.

## Left to the builder

How the flavor reaches `sky.ts` and the flames, how the lower bound is written,
and how commits are split. The keyframes may be adjusted by eye, as long as the
contrast tests pass and night and day stay neutral.
