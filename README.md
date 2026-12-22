# homepage

Personal homepage for [paul.wtf](https://paul.wtf). German and English, dark-only, styled after the »zen« variant of my quickshell/Hyprland desktop theme ([dotfiles](https://github.com/paul-wtf/dotfiles)): opaque Catppuccin-Mocha surfaces, zero borders, teal accent, JetBrains Mono, the desktop's screen frame with concave viewport corners, and the nav as a numbered workspace switcher.

## Stack

Astro 7 (static), TypeScript, Vanilla JS for the interactive bits (desktop mode, terminal, live bar). nginx for serving, plain Kubernetes manifests for deployment.

Design spec: [`docs/superpowers/specs/2026-05-03-homepage-design.md`](docs/superpowers/specs/2026-05-03-homepage-design.md)
Implementation plan: [`docs/superpowers/plans/2026-05-03-homepage.md`](docs/superpowers/plans/2026-05-03-homepage.md)

## Develop

```bash
pnpm install
pnpm dev          # http://localhost:4321
pnpm astro check  # type-check
pnpm build        # outputs dist/
pnpm preview      # serves dist/ locally
```

### Languages

German is served at `/`, English at `/en` and `/en/404`. Both are built from the same components. Every text lives in `src/data/`: content as a field with a `de` and an `en` value, interface strings in the dictionary `src/data/ui.ts`. The terminal reads the same files, so a text changes in one place for the page, the desktop windows and the commands. `tests/e2e/i18n.spec.ts` fails when a text or a key exists in only one language.

The page never redirects by browser language. Mode and theme are stored per origin and therefore apply to both languages. `nginx.conf` serves `/en` and `/en/404` without a redirect and answers unknown paths below `/en/` with the English 404 page.

### Project data from GitHub

`astro build` asks the GitHub API for the latest release tag and the date of the last commit of every project and renders them on the cards. A request that fails or runs into the rate limit leaves those fields out; the build still succeeds. Two environment variables change this:

| Variable | Purpose |
| --- | --- |
| `GITHUB_TOKEN` | Sent as a bearer token, which lifts the limit of 60 unauthenticated requests per hour. The release workflow passes it to the image build as the secret `github_token`. |
| `PROJECT_META_FILE` | Path to a JSON file used in place of the API (`{"<project name>": {"release": "…", "lastCommit": "…"}}`). The e2e tests and CI build with `tests/fixtures/project-meta.json` so they never touch the network. |
| `CHANGELOG_FILE` | Path to a JSON file used in place of the API for the changelog (a list of `{"tag", "base", "date", "changes": [{"type", "scope", "subject"}]}`). The e2e tests and CI use `tests/fixtures/changelog.json`. |

The same build also writes the changelog window on workspace 3. It lists the tags of `paul-wtf/homepage`, sorts them by version and compares each of the newest eight with the tag before it (`/repos/…/compare/<previous>...<tag>`). Of each range it keeps the `feat`, `fix` and `perf` commits and shows their subjects without the type, with the scope as a small tag; the date is that of the tagged commit. The first tag ever has nothing to compare with and is left out. That makes nine requests per build. They run one after another and stop at the first failure or when `x-ratelimit-remaining` reaches 0, so the list ends early instead of showing a gap, and without any release the window is left out. The site image build reads `GITHUB_TOKEN` from the build secret as described above and needs to reach `api.github.com`.

### Today I learned

Short entries go into `src/data/til.ts`. Desktop mode shows the twelve newest in a window on workspace 1 and the terminal prints them with `til`. While the list is empty there is no window. An entry has a date, a text and an optional link:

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

### Regenerate the project previews

`Projects.astro` matches each preview to its featured project by filename
(`<project.name>-preview.webp` in `src/assets/`), so a new featured project gets
its screenshot the moment the asset exists — no code change needed.

Playwright needs a Chromium-family browser. On NixOS the bundled Chromium won't
run, so point `BROWSER_BIN` at one instead of `playwright install chromium`:

```bash
# linkhop — its live site is the preview
BROWSER_BIN=$(which brave) pnpm capture-previews         # -> linkhop-preview.webp

# tidalwave — its public page is a login gate, so we shoot the dashboard from a
# locally-running frontend with a mocked stats API (see the script header):
#   (cd ../tidalwave/frontend && pnpm install && pnpm dev --port 4319)
TW_URL=http://localhost:4319 BROWSER_BIN=$(which brave) pnpm capture-tidalwave-demo
```

Both scripts leave a preview alone when the new shot shows the same picture, so a run without visible changes produces no diff. The workflow `.github/workflows/previews.yml` runs them every Monday (and on demand) and opens a pull request from `chore/refresh-previews` when an image changed. It needs the repository setting "Allow GitHub Actions to create and approve pull requests".

### Public key

`public/pubkey.asc` is the public part of the commit signing key, linked from the contact section. Export it again after extending or adding a subkey:

```bash
gpg --armor --export "$(git config user.signingkey | tr -d '!')" > public/pubkey.asc
```

The fingerprint in `src/data/contact.ts` belongs to the primary key. `tests/e2e/gpg.spec.ts` computes it from the published file and fails when the two differ.

### Regenerate the OG image

```bash
node scripts/generate-og.mjs            # writes public/og-image.png and og-image-en.png
```

The script asks for JetBrains Mono and falls back to DejaVu Sans Mono when fontconfig does not find it.

## Build & run container locally

```bash
docker build -t homepage:dev .
docker run --rm -p 8080:8080 homepage:dev
```

## Status API

`api/` is a small FastAPI service behind `/api/status`, which the live bar polls. It returns the current Last.fm track, server load from Prometheus and the weather from Open-Meteo, each cached for a short time. A source that fails or has no data comes back as `null`. `projects` maps each project name to `up` or `down`, from a GET on its URL once a minute; an answer below 400 counts as up, and the live badge of the project shows the result. `week` is the listening of a tidalwave share over the share's range: listens, listening time, the top five artists and tracks, and the hour-by-weekday grid, refreshed every ten minutes. Desktop mode shows it in a "Musik" window on workspace 5, which only appears when there is a week. The window is titled "Meine Woche", so the share should use the moving range "last 7 days". `cluster` describes the homelab from the same Prometheus, refreshed every minute: ready and total nodes, running pods, workloads with a ready replica (deployments and statefulsets), the number of hosts behind the ingress, the Kubernetes minor version and distribution (`1.36` and `RKE2`), per node the uptime and the Longhorn storage in use and available, and the CPU and hottest NVMe temperature of the physical host (job `host-monitoring`). Each query stands on its own, so one that fails only empties its field; `cluster` is `null` when none answered. It carries no IPs, no ingress hostnames and no patch version. Desktop mode shows it in a "Homelab" window on workspace 4 and the terminal with `homelab`.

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
| `PROJECT_URLS` | `{"linkhop": "https://linkhop.paul.wtf", "tidalwave": "https://tidalwave.paul.wtf"}` | JSON object of project name and the URL to check. `{}` turns the check off. |
| `TIDALWAVE_URL` | `https://tidalwave.paul.wtf` | Base URL of tidalwave, used for the share and the link to its page. |
| `TIDALWAVE_SHARE_TOKEN` | unset | Token of the tidalwave share. Without it `week` is `null`. |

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

Apply manifests in `k8s/` to the cluster. The API reads `LASTFM_API_KEY` and `TIDALWAVE_SHARE_TOKEN` from the secret `homepage-api-credentials`. Both references are optional, so a missing key only leaves `music` or `week` empty. In production these are reconciled by FluxCD from `paulwtf-infra/fluxcd` (`apps/homepage/`), not applied by hand.
