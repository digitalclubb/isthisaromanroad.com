# CLAUDE.md

Project context for Claude Code sessions on isthisaromanroad.com. Loaded automatically at session start. Keep this current with the codebase.

## What this is

A single-page PWA that tells you whether you're standing on (or near) a Roman road, anywhere the Romans built — the full empire-wide Itiner-e dataset, not just Britain. Inspired by a child's question from the back seat of a car. Mobile-first, geolocation-driven, single-tap interaction. Hand-written histories cover 22 British roads and ten great roads of the empire (Via Appia, Egnatia, Domitia, Aurelia, Flaminia, Claudia Augusta, Traiana, Belgica, Nova Traiana and Sebaste); everywhere else falls back to the dataset's own record.

## Stack

- **SvelteKit 3** with Svelte 5 (runes mode) + TypeScript, on Vite 8. No `svelte.config.js`: Kit config is the first argument to `withPwa()` in `vite.config.ts`. Import from `#lib/…` (Kit 3 removed `$lib`).
- **pnpm** (lockfile committed; `packageManager` pinned in package.json)
- **Biome** for lint + format (see `biome.json`)
- **MapLibre GL JS** with a bespoke vector style served from OpenFreeMap (`src/lib/map/style-parchment.ts`) — no API key, no rate limits
- **Cormorant Garamond** (display) + **Inter Variable** (body), self-hosted via Fontsource
- **Location-partitioned static data** — a 1°×1° cell grid (built by `scripts/build-roads.ts`) is itself the spatial index; the client lazily fetches only nearby cells. **Turf.js** does the nearest-point maths. No client-side tree.
- **@vite-pwa/sveltekit** (Workbox) for the PWA layer. `generateSW`, registered by hand in `+layout.svelte` (the plugin can't inject into Kit's HTML). `registerType: "prompt"` with no UI: an update waits, is activated only while the app is hidden, then the page reloads. `navigateFallback: null` (the default fallback served the homepage for every non-precached page). **Kill switch:** an installed worker outlives removing `register()`; to retire it, ship a build with `strategies: "selfDestroySW"`.
- **Cloudflare Workers static assets** for hosting: `adapter-static` → `build/`, `wrangler.jsonc`, cache headers in `static/_headers`. No Worker script (so requests stay free); adding a server route means switching to `adapter-cloudflare`. Analytics is Cloudflare Web Analytics via the beacon in `src/app.html`, with the site set to "JS Snippet installation" in the dashboard. Keep the tag: edge injection only happens for `Accept: text/html`, so it misses pages the service worker precaches
- **html-to-image** for the shareable answer-card PNG export (dynamic-imported on first share)
- Data: **Itiner-e** dataset (CC BY 4.0) — see `scripts/build-roads.ts`

## Commands

```
pnpm dev               # vite dev server
pnpm build             # production build
pnpm preview           # serve the production build locally
pnpm check             # svelte-check
pnpm lint  / pnpm fix  # biome
pnpm data:build        # rebuild the static/roads/ cell grid from Itiner-e (~78 MB d/l)
                       # ⚠ feature ids are build-order counters and the SW caches cells
                       #   (StaleWhileRevalidate): if a rebuild reorders features, make ids
                       #   content-based first, or cached and fresh cells can collide
pnpm icons:build       # regenerate PWA icons + og.png
pnpm data:smoke        # probe the partitioned index against known locations (tsx)
```

## Workflow

- **Every change runs through a code review before commit.** Use the `agent-skills:code-reviewer` agent (or the relevant security/test specialist) on the staged/unstaged diff. Address findings worth fixing. Don't batch reviews — do one per logical change.
- **Commit directly to `main`.** Personal project, single contributor, no PR workflow, no feature branches.
- **Keep documentation current.** When stack, scripts, data sources, or user-facing behaviour change, update the README in the same commit.
- **No `--no-verify`, no `--force-push`, no destructive git ops without explicit authorisation.**

## Design Context

### Users

UK drivers and the curious kids in their back seat. The canonical moment is a parent at a junction, phone in one hand, child in the seat behind asking "is this a Roman road?". They want one number: yes or no. If no, how far to the nearest, and which way.

Secondary: history nerds, walkers, school kids, anyone who keeps spotting straight A-roads, and travellers on the old roads of Italy, France, Greece, Turkey and Jordan.

The job is **a single tap, a single answer, sometimes with a moment of historical context.** Not a research tool. Not a route planner. Not a map app.

### Brand Personality

Atmospheric. Historical. Warm. Mysterious. Joyful but professional. The interface should read as a **small artifact** — handmade, slightly old, deliberate — not enterprise GIS software, not generic SaaS.

Three-word personality: **oracle, vellum, hush.**

### Aesthetic Direction

**Editio II — Parchment & Walnut.** Muted Roman material colour grounded in real pigments and stone. Serif-led typography. Mobile-first. Light mode is canonical; walnut dark mode follows system preference.

Palette tokens live in `src/app.css`:

| Token | Hex | Role |
|---|---|---|
| `--bg` Parchment | `#efe4cd` | Page background |
| `--surface` Vellum | `#f6ecd6` | Cards |
| `--surface-deep` Tea-stain | `#e4d5b7` | Inset |
| `--ink` Walnut | `#2a1f17` | Body text |
| `--ink-soft` Smoke | `#6b5a47` | Captions |
| `--brand` Terracotta | `#a24b36` | Primary CTA, road overlay |
| `--brand-deep` Oxblood | `#6e2a22` | Hover |
| `--ok` Verdigris | `#3d6e66` | "YES" affirmation, user pin |
| `--gold` Bronze | `#9e7b3f` | Hairlines, focus rings |
| `--gold-soft` Old gold | `#c8a35a` | Highlights |

Typography:
- Display and reading text: **Cormorant Garamond** 700, 500 and 500 italic. Load every weight used: a missing 500 silently renders as 700
- Body: **Inter Variable**
- **Roman names always render in italic small caps with a thin gold underline.** This is the most important typographic convention in the project.
- Old-style numerals (`font-feature-settings: "onum"`) wherever figures sit next to serif type.
- Copy uses typographic apostrophes (’), except in `match` patterns, which follow the dataset.
- **Labels are inscriptional capitals**: Cormorant Garamond 700, uppercase, tracked 0.16em (breadcrumbs, fact labels, pills, footer meta). Never Inter caps, which reads as app chrome. Lines of figures ("350 km mapped") are serif italic with lower-case units, not capitals.

References: museum / heritage sites (V&A, British Museum, Pelagios) — editorial type, restrained palette, scholarly tone.

Explicit anti-references — this should never look like:
- Google Maps / enterprise GIS dashboards (no saturated tiles, no layered controls, no data-viewer aesthetic).
- 2024 AI landing pages (no cyan-on-dark, no purple→blue gradients, no glassmorphism, no generic icon-card grids, no neon accents, no dark-mode-default with glowing accents).

### Design Principles

1. **The answer is the page.** Title, gold rule, one word. Everything else subordinates.
2. **One question at a time.** Cold load = wordmark + rule + one CTA. Search is a tertiary text link.
3. **Atmosphere over chrome.** Map is a sketch on parchment. Citation hides in `<details>`. Buttons are typographic pills.
4. **Italic Latin everywhere.** Applied consistently, this single convention does more for "feels Roman" than any colour.
5. **Restraint with one moment of warmth.** The gold rule, the verdigris pin, the road drawing itself on. Decorative but sparing.

### Accessibility

- **WCAG AA floor, AAA where cheap.** Verify contrast on every change.
- `prefers-reduced-motion` honoured globally. Animate between AA-passing colours rather than opacity (see `Listening.svelte`).
- Each answer moves focus to its headline, which is what announces it.
- Every interactive element: ≥44px tap target, 3px gold focus ring with 3px offset.
- Light- and dark-mode palettes both AA-verified. Don't optimise the dark variant just for "looks cool" without re-running contrast.
- Native disclosure (`<details>`) preferred over JS modals.

### Out of scope

- Hero metrics, big-number layouts, supporting-stats grids.
- Card grids. The page has one card-shaped element (the answer block) and it earns its keep.
- Bouncy or elastic easing.
- Glassmorphism, drop-shadow ornament, sparklines as decoration.
- Stock photography. The OG card is typographic.

## Project layout

```
src/
  app.css                       # design tokens + reset + global rules
  app.html                      # shell + theme-color meta
  routes/
    +layout.{ts,svelte}         # prerender=true, global wrapper
    +page.svelte                # state machine + composition
    +error.svelte               # opens the stored copy without signal, else says so
    sitemap.xml/+server.ts      # generated sitemap (homepage + every road page)
    road/[slug]/                # one prerendered page per famous road
      +page.server.ts           # server load reassembles features from cells, filters segments
      +page.svelte              # road headline, story body, full road on map
  lib/
    roads.ts                    # lazy cell-based RoadIndex + Turf nearest-point-on-line
    stories.ts                  # 32 hand-written stories (22 British, 10 empire) + matching helpers
    road-key.ts                 # which road a segment belongs to (no Turf)
    road-list.ts                # names for the homepage links (smoke-tested against stories.ts)
    errors.ts                   # UserFacingError + fallback sentence
    geocode.ts                  # Nominatim wrapper (browser, with timeout)
    format.ts                   # display helpers + bearingToWords + answerTierFor
    share.ts                    # html-to-image + Web Share API + download fallback
    server/
      roads-data.ts             # build-time only: full feature set from cells (memoised)
    map/
      style-parchment.ts        # bespoke MapLibre style, parchment + walnut variants
    components/
      Wordmark.svelte           # H1 in full or minimised modes
      Question.svelte           # cold-load hero
      Listening.svelte          # breathing italic
      Answer.svelte             # the verdict, one variant per tier
      AskAgain.svelte           # Share + Ask-again bottom bar
      ShareCard.svelte          # off-screen 1080×630 render target
      RuleGold.svelte           # the 48px gold gradient bar
      Map.svelte                # MapLibre lifecycle + draw-on motion
scripts/
  build-roads.ts                # Itiner-e download → reproject → partition into cells
  generate-icons.ts             # SVG → PNG icon set + OG card
  smoke-test.ts                 # probe the partitioned index (run via pnpm data:smoke)
static/
  roads/                        # cells/<ix>_<iy>.json (726) + manifest.json + road-cells.json
                                # 14,769 worldwide features; ~5–90 KB gzipped per cell
  icons/, og.png, favicon.svg
data/raw/                       # cached Itiner-e download (gitignored)
.impeccable.md                  # canonical Design Context (read by all design skills)
```
