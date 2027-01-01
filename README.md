# homepage

Personal homepage for [paul.wtf](https://paul.wtf), in German and English. The page is one 3D landscape with seven places, and scrolling moves the camera from one to the next. Time of day, weather and the state of my homelab change what you see. Text sits in windows styled after my quickshell/Hyprland desktop theme ([dotfiles](https://github.com/paul-wtf/dotfiles)): JetBrains Mono, a screen frame with concave corners, and five themes to choose from: Black Metal, the default, and the four Catppuccin flavors. In Black Metal the landscape is black and grey, and only what gives light has a color.

## Stack

Astro 7 (static), TypeScript, three.js for the landscape, no UI framework. nginx for serving, plain Kubernetes manifests for deployment, and a small FastAPI service for live data.

Design spec: [`docs/superpowers/specs/2026-12-22-landscape-homepage-design.md`](docs/superpowers/specs/2026-12-22-landscape-homepage-design.md)
Implementation plan: [`docs/superpowers/plans/2026-12-22-landscape-homepage.md`](docs/superpowers/plans/2026-12-22-landscape-homepage.md)

The older files next to them describe earlier versions of the page.

## Places and keys

The places are listed in `src/data/places.ts`. Two of their windows have tabs, here called panes.

| Key | Place | Panes | In the picture |
| --- | --- | --- | --- |
| `Home` | `start` | | the sky with sun or moon, and the hills |
| `1` | `about` | | an invented gas storage plant |
| `2` | `projects` | | a village with one house per project |
| `3` | `setup` | `hardware`, `tools` | a workshop with monitors |
| `4` | `sidefacts` | `car`, `pax`, `cats`, `music` | a barn, a car and a campfire |
| `5` | `homelab` | | server racks below ground |
| `6`, `End` | `contact` | | the reservoir at the bottom |

| Key | Action |
| --- | --- |
| `↓` `↑`, `PageDown` `PageUp` | next or previous place |
| `Space`, `Shift+Space` | one page down or up in the focused window |
| `/` | launcher: search places, projects, contacts, themes and commands |
| `T` | terminal; `help` lists its commands |
| `?` | all keys |
| `Esc` | close what is on top |

A window with more content than fits scrolls first, then the keys and the wheel lead on. Every place and pane has an anchor of the same name (`/#homelab`, `/#cats`), `#top` is the start, `#projects/<name>` opens one project, and `#til` and `#changelog` open their windows. Below a viewport height of 560 px the page scrolls freely instead of place by place.

## Develop

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm astro check  # type-check
pnpm build        # outputs dist/
pnpm preview      # serves dist/ locally
```

`pnpm dev` passes `/api` on to `https://paul.wtf`, so the page shows live data without a local API. `API_PROXY` names another target, for example an API running on your machine:

```bash
API_PROXY=http://localhost:8080 pnpm dev
```

`pnpm preview` has no proxy. The page then shows what it shows when the API is down.

### Code layout

| Path | Content |
| --- | --- |
| `src/components/places/` | one component per place, plus the shared window and the hidden texts (TIL, changelog) |
| `src/data/` | all texts and data, and the loaders that run at build time |
| `src/scripts/site/` | navigation, keys, panes, launcher, terminal, lock screen, labels over the picture |
| `src/scripts/live/` | polls the API and updates the page |
| `src/scripts/scene/` | the 3D landscape |
| `src/scripts/wallpaper/` | the SVG wallpaper below the landscape, and the mapping from weather code to scene that both share |

### The scene

Only `src/scripts/site/landscape.ts` connects the page with the scene. It hands over the scroll position, live data and theme, and gets back where labels and houses are on the screen.

| Module | Job |
| --- | --- |
| `loader` | decides whether there is a scene, and loads it when the page is idle |
| `index` | builds the scene, draws the frames |
| `camera`, `pace` | the camera's path; at most 60 frames a second at rest, lower resolution when frames take too long |
| `mapping` | turns the API's answer into the values the scene draws |
| `daylight`, `orbit`, `air` | light by time of day; path of sun and moon; soft changes of light and weather |
| `sky`, `weather`, `terrain` | sky, clouds and stars; rain, snow, fog and lightning; the ground and its layers |
| `plant`, `village`, `workshop`, `yard`, `room`, `reservoir` | the places 1 to 6 |
| `kit` | shared shapes, materials and helpers |

The scene with three.js is a chunk of its own, about 163 KB gzipped at the level set in `nginx.conf`. A test measures it at that level and fails above 180 KB.

Every frame is drawn while the camera moves. Behind the lock screen nothing is drawn, except once when the window changes its size.

What is drawn from which data:

| Data | In the picture | Without it |
| --- | --- | --- |
| clock in Berlin, sunrise and sunset | light, position of sun and moon | a table with sunrise and sunset per month |
| date | phase of the moon | |
| weather code | clouds, fog, rain, snow, lightning | clear sky |
| snow depth, from 1 cm | snow on the ground | snow lies while it is snowing |
| CPU load of the server | speed of the pulses in the cables, flicker of the racks | a low idle value |
| nodes of the cluster | one rack per node with its name and storage in use, a red light when it is not ready | three racks without names |
| project up or down | lit or dark house; a project without a live site has a faint one | lit |
| theme | accent colors; Black Metal also takes the color out of light, sky and models | |

`weather --preview <scene>` in the terminal shows any weather, `--moon <0-1>` a phase of the moon.

`?debug` in the address puts `window.__scene` into the console: camera position, pixel ratio, the values drawn and the renderer's counters. `labels` holds the positions of the project and node labels on the screen. `spot(id)` returns the position of a house (`project:<name>`), of what a pane is about (`pane:car`, for example) or of the `terminal`. The tests use it too.

### Fallbacks

- No WebGL 2, or the browser asks to save data: the SVG wallpaper stays, and no scene code is fetched. The wallpaper follows time and weather as well.
- The scene fails to build or the browser takes the WebGL context away: back to the wallpaper.
- No hardware acceleration: the scene is a still picture, and the camera cuts from place to place.
- Reduced motion: likewise a still picture, and no lightning.
- No JavaScript: a normal page with all places, panes, notes and the changelog below each other. Only the email address and the live data are missing.
- The main script cannot be loaded, for example during a rollout: the same normal page, with whatever live data the other scripts bring. If only another script is missing, the page still leads from place to place.
- On paper: all places, panes, notes and the changelog below each other, without buttons.

### Languages

German is served at `/`, English at `/en` and `/en/404`. Both are built from the same components. Every text lives in `src/data/`: content as a field with a `de` and an `en` value, interface strings in the dictionary `src/data/ui.ts`. The terminal reads the same files, so a text changes in one place for the windows and the commands. `tests/e2e/i18n.spec.ts` fails when a text or a key exists in only one language.

The page never redirects by browser language. The switch in the bar leads to the same place in the other language; without JavaScript it leads to the start. The theme is stored per origin and therefore applies to both languages. `nginx.conf` serves `/en` and `/en/404` without a redirect and answers unknown paths below `/en/` with the English 404 page.

### Tests

```bash
pnpm test:e2e
```

This builds the site with the fixtures from `tests/fixtures/`, serves it on port 4322 and runs the browser tests. A server that already listens on that port is used as it is, whatever it was built with.

Playwright needs a Chromium-family browser. On NixOS the bundled Chromium won't run, so point `BROWSER_BIN` at one instead of `playwright install chromium`. The scripts that take pictures read the same variable.

### Project data from GitHub

`astro build` asks the GitHub API for the latest release tag and the date of the last commit of every project and renders them in the project's entry. A request that fails or runs into the rate limit leaves those fields out; the build still succeeds. Environment variables change this:

| Variable | Purpose |
| --- | --- |
| `GITHUB_TOKEN` | Sent as a bearer token, which lifts the limit of 60 unauthenticated requests per hour. The release workflow passes it to the image build as the secret `github_token`. |
| `PROJECT_META_FILE` | Path to a JSON file used in place of the API (`{"<project name>": {"release": "…", "lastCommit": "…"}}`). The e2e tests and CI build with `tests/fixtures/project-meta.json` so they never touch the network. |
| `CHANGELOG_FILE` | Path to a JSON file used in place of the API for the changelog (a list of `{"tag", "base", "date", "changes": [{"type", "scope", "subject"}]}`). The e2e tests and CI use `tests/fixtures/changelog.json`. |

The same build also writes the changelog, which opens from the `tools` pane. It lists the tags of `paul-wtf/homepage`, sorts them by version and compares each of the newest eight with the tag before it (`/repos/…/compare/<previous>...<tag>`). Of each range it keeps the `feat`, `fix` and `perf` commits and shows their subjects without the type, with the scope as a small tag; the date is that of the tagged commit. The first tag ever has nothing to compare with and is left out. That makes nine requests per build. They run one after another and stop at the first failure or when `x-ratelimit-remaining` reaches 0, so the list ends early instead of showing a gap, and without any release the changelog is left out. The site image build reads `GITHUB_TOKEN` from the build secret as described above and needs to reach `api.github.com`.

In the browser the page asks `/api/github` for the same data once and replaces what the build wrote, so a release shows up without a new build.

### Today I learned

Short entries go into `src/data/til.ts`. The page shows the twelve newest in a window linked from `about`, the terminal prints them with `til`, and `/til.xml` offers them as RSS. While the list is empty there is no window and no link. An entry has a date, a text and an optional link:

```ts
export const til: TilEntry[] = [
  {
    date: '2026-11-12',
    text: {
      de: '`kubectl get --raw` spricht jeden Service über den API-Server an, auch **Prometheus**.',
      en: '`kubectl get --raw` reaches any service through the API server, **Prometheus** included.',
    },
    link: 'https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/',
  },
];
```

`text` is a string, or an object with `de`, `en` or both; a page without its language shows the other one. It may use inline Markdown: `` `code` ``, `**bold**`, `*emphasis*` and `[text](https://…)`. Anything else, HTML included, shows as written. `link` must be an https URL and appears under the entry with its host name. An entry with a malformed date, an empty text or a link that is not https stops the build with a message that names it. `TIL_FILE` points the build at a JSON list of entries instead; the e2e tests and CI use `tests/fixtures/til.json`.

### Preview bundle

A copy of the built site that works below any path and without an API, for example in a sandboxed frame:

```bash
pnpm build
pnpm preview-bundle --status status.json --out /path/to/new-folder
```

`status.json` holds an answer of `/api/status`; `tests/fixtures/preview-status.json` is an invented one. The files of `dist/_astro` end up in `assets/`, because some hosts refuse names that start with an underscore. The script stops when `dist/_astro` contains a folder, as it copies only files from there. The page in the bundle gets this answer whenever it asks for the status. An answer of `/api/github` can stand in the same file under the key `github`. Without it the release and commit data stay as built.

German is `index.html`, English `en.html`. The bundle requests nothing outside its own folder, so album covers are missing. In the terminal, `linkhop` with a link reports that the service cannot be reached. Without one it takes the track from the status file, if one is playing, and prints it with a web link. Links to the feed and the public key lead to `https://paul.wtf`.

The bundle contains the status file, node names included. Mind that before you pass it on.

### Regenerate the project previews

`src/data/previews.ts` matches each preview to its project by filename
(`<project.name>-preview.webp` in `src/assets/`), so a project gets its
screenshot the moment the asset exists, without a code change.

```bash
# linkhop: its live site is the preview
BROWSER_BIN=$(which brave) pnpm capture-previews         # -> linkhop-preview.webp

# tidalwave: its public page is a login gate, so we shoot the dashboard from a
# locally-running frontend with a mocked stats API (see the script header):
#   (cd ../tidalwave/frontend && pnpm install && pnpm dev --port 4319)
TW_URL=http://localhost:4319 BROWSER_BIN=$(which brave) pnpm capture-tidalwave-demo
```

Both scripts leave a preview alone when the new shot shows the same picture, so a run without visible changes produces no diff. The workflow `.github/workflows/previews.yml` runs them every Monday (and on demand) and opens a pull request from `chore/refresh-previews` when an image changed. It needs the repository setting "Allow GitHub Actions to create and approve pull requests".

### Regenerate the social pictures

```bash
pnpm build
BROWSER_BIN=$(which brave) pnpm capture-og   # writes public/og-image.png and og-image-en.png
```

The script photographs the start of the built page at night under a clear sky. Time, weather and randomness are fixed, so the same build gives the same picture. The new pictures reach `dist/` with the next build.

### Public key

`public/pubkey.asc` is the public part of the commit signing key, linked from the contact window. Export it again after extending or adding a subkey:

```bash
gpg --armor --export "$(git config user.signingkey | tr -d '!')" > public/pubkey.asc
```

The fingerprint in `src/data/contact.ts` belongs to the primary key. `tests/e2e/gpg.spec.ts` computes it from the published file and fails when the two differ.

## Build & run container locally

```bash
docker build -t homepage:dev .
docker run --rm -p 8080:8080 homepage:dev
```

## Status API

`api/` is a small FastAPI service. The page polls its `/api/status` every 30 seconds. A source that fails or has no data comes back as `null`.

| Field | Content | Cached for |
| --- | --- | --- |
| `music` | current or last Last.fm track | 20 s |
| `server` | server load from Prometheus | 15 s |
| `weather` | weather, sunrise, sunset and snow depth from Open-Meteo | 10 min |
| `projects` | `up` or `down` per project, from a GET on its URL; an answer below 400 counts as up | 1 min |
| `week` | listening of a tidalwave share: listens, listening time, the top five artists and tracks, and the hour-by-weekday grid | 10 min |
| `cluster` | the homelab, from the same Prometheus | 1 min |

`week` covers the share's range and shows in the `music` pane, which only appears when there is a week. The pane is titled "Meine Woche", so the share should use the moving range "last 7 days".

`cluster` has ready and total nodes, running pods, workloads with a ready replica (deployments and statefulsets), the number of hosts behind the ingress, the Kubernetes minor version and distribution (`1.36` and `RKE2`), per node the uptime and the Longhorn storage in use and available, and the CPU and hottest NVMe temperature of the physical host (job `host-monitoring`). Each query stands on its own, so one that fails only empties its field; `cluster` is `null` when none answered. It carries no IPs, no ingress hostnames and no patch version. The `homelab` window shows it, and so does the terminal with `homelab`.

`/api/github` returns the latest release and last commit per project and the changelog, cached for two hours.

```bash
cd api
uv sync
uv run uvicorn homepage_api.main:app --reload --port 8080
uv run pytest
uv run ruff check
```

`GET /api/healthz` returns `{"ok": true}`. Configuration comes from environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `LASTFM_API_KEY` | unset | Last.fm API key. Without it `music` is `null`. |
| `LASTFM_USER` | `SpotifyNutzeer` | Last.fm user whose tracks are shown. |
| `PROMETHEUS_URL` | `http://monitoring-kube-prometheus-prometheus.monitoring:9090` | Prometheus base URL for the server load and the cluster. |
| `WEATHER_LAT`, `WEATHER_LON` | unset | Coordinates for the weather. Without them `weather` is `null`. |
| `PROJECT_URLS` | linkhop, tidalwave and studyrun with their live sites | JSON object of project name and the URL to check. `{}` turns the check off. |
| `TIDALWAVE_URL` | `https://tidalwave.paul.wtf` | Base URL of tidalwave, used for the share and the link to its page. |
| `TIDALWAVE_SHARE_TOKEN` | unset | Token of the tidalwave share. Without it `week` is `null`. |
| `GITHUB_TOKEN` | unset | Bearer token for the GitHub API. Without it the limit of 60 requests per hour applies. |
| `GITHUB_REPOS` | the projects on the page | JSON object of project name and `owner/repo`. |
| `GITHUB_CHANGELOG_REPO` | `paul-wtf/homepage` | Repository whose tags make the changelog. |

Container:

```bash
podman build -t homepage-api:dev api
podman run --rm -p 8080:8080 homepage-api:dev
```

## Release

Tagged releases push to GHCR via GitHub Actions:

```bash
git tag v0.1.0
git push origin v0.1.0
```

The same tag builds two images: `ghcr.io/paul-wtf/homepage:v0.1.0` for the site and `ghcr.io/paul-wtf/homepage-api:v0.1.0` for the API. Update the image tags in `k8s/deployment.yaml` and `k8s/api-deployment.yaml` (and the FluxCD-managed manifests) in the release commit, then tag that commit. A new GHCR package starts private; make it public after the first push so the cluster can pull it.

## Deploy

Apply manifests in `k8s/` to the cluster. The API reads `LASTFM_API_KEY`, `TIDALWAVE_SHARE_TOKEN` and `GITHUB_TOKEN` from the secret `homepage-api-credentials`. All three references are optional: a missing key leaves `music` or `week` empty, or the GitHub limit where it is. In production these are reconciled by FluxCD from `paulwtf-infra/fluxcd` (`apps/homepage/`), not applied by hand.
