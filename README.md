# ljj.world

[Live site](https://ljj.world/en/) · [Quick start](#quick-start) · [Source guide](#source-guide) · [简体中文](README.zh-CN.md)

An interactive portfolio built with React and TypeScript. Open a project on a moving DNA helix, follow a GPU to the services it runs, or drag through two desk photo collections.

[![GPU and AI services, Agent Console in two themes, and the Xingji project opening into a related article](docs/assets/tour.webp)](https://ljj.world/en/systems)

*15-second desktop tour recorded in Chrome. [Explore the server](https://ljj.world/en/systems) · [Browse the projects](https://ljj.world/en/projects)*

## Quick start

Use Git and npm with **Node.js 22.x (22.12 or newer)**. The site runs from the files in this repository. No API keys, `.env` file, database or access to the home lab required.

**1. Get the source**

```bash
git clone https://github.com/lij768423-svg/ljj-world.git
cd ljj-world
```

**2. Install the locked dependencies**

```bash
npm ci
```

**3. Start the local server**

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [127.0.0.1:5173/en/](http://127.0.0.1:5173/en/). If port 5173 is busy, change the port in both the command and the URL.

**Try the demo on desktop.** In [Server](http://127.0.0.1:5173/en/systems), choose **GPU / AI → Agent Console**. Toggle the theme, then press **Esc** once to return to the GPU and again to see the whole machine. In [Projects](http://127.0.0.1:5173/en/projects), open **Xingji** and follow its [related article](http://127.0.0.1:5173/en/blog/pluggable-city-travel-agent).

## Four interactions to explore

| [Projects](https://ljj.world/en/projects) | [Server](https://ljj.world/en/systems) |
| --- | --- |
| [![Twelve project cards along a double helix](docs/assets/projects.webp)](docs/assets/projects.webp) | [![Agent Console with service annotations in dark mode](docs/assets/agent-console.webp)](docs/assets/agent-console.webp) |
| Twelve cards move with a Three.js helix. Select one to unfold its project sheet in place. On phones, a grid opens the same sheet. | Five modules lead to 25 service and hardware views. The machine figures come from a [dated snapshot](src/data/serverSnapshot.json), so you can explore the system without a live connection to it. |
| **[Desk](https://ljj.world/en/desk)** | **[Blog](https://ljj.world/en/blog)** |
| [![Two curved galleries for the home and dorm desks](docs/assets/desk.webp)](docs/assets/desk.webp) | [![A stack of article covers next to the scrolling list](docs/assets/blog.webp)](docs/assets/blog.webp) |
| Drag either arc, or focus it and use the arrow keys. Open a photo and step through the rest of that collection in full screen. | Scroll the desktop article list. The cover stack follows the selection, even if you change direction mid-turn. Click the centered title to read. |

## How it works

The browser renders the interactive scenes. The build uses the same routes and content to generate a static HTML entry for each language and page. You can host the entire site from `dist/`.

```mermaid
flowchart LR
  Content["Projects · Posts · Snapshot"] --> App["React 19 + Wouter"]
  Locale["Language and URL"] --> App
  App --> Scenes["Lazy-loaded scenes"]
  App --> Routes["SEO route metadata"]
  Locale --> Routes
  Routes --> SEO["generate-seo.mjs"]
  Vite["Vite 8"] -->|HTML and manifest| SEO
  Scenes --> Vite
  SEO --> Output["Localized HTML · RSS · Sitemap"]
```

- **Hardware motion.** [AssemblyMotion](src/components/AssemblyMotion.tsx) animates pre-rendered parts on a shared browser timeline. [Rotor rendering](src/lib/rotors.ts) can use a worker and OffscreenCanvas, with a main-thread fallback. [Preloading](src/lib/assemblyStage.ts) skips the animation layers on reduced motion, Save-Data or 2G.
- **Reading and navigation.** The [article wheel](src/components/BlogWheel.tsx) and [cover stack](src/components/BlogCoverStack.tsx) share a [spring-driven selection](src/components/blogDeck.ts). The [project sheet](src/components/ProjectPaper.tsx) connects projects to posts by slug.
- **Language.** An explicit `/en/` URL selects English. On an unprefixed path the app checks the saved language, then the browser languages. Use the header switch to change languages without leaving the current page.

## Source guide

| To change | Start here |
| --- | --- |
| Project titles, tags, covers and links | [`projects` in App.tsx](src/App.tsx) · [ProjectsPage](src/pages/ProjectPages.tsx) · [ProjectHelix](src/components/ProjectHelix.tsx) |
| Service descriptions and hardware figures | [SystemsPage](src/pages/SystemsPage.tsx) · [ServerExplodedStory](src/components/ServerExplodedStory.tsx) · [Snapshot formatting](src/data/server.ts) |
| Desk galleries and profile | [DeskArchivePage](src/pages/DeskArchivePage.tsx) · [OGL gallery](src/components/CircularGallery.tsx) · [AboutPage](src/pages/AboutPage.tsx) |
| Articles and translations | [blog.ts](src/blog.ts) · [Translation map](src/i18n/portfolioTranslations.ts) · [Language routing](src/i18n/languageRouting.ts) |
| Page titles, canonical URLs and feeds | [SEO routes](src/seo/routes.ts) · [Build script](scripts/generate-seo.mjs) |
| Layout, effects and theme changes | [Styles](src/styles.css) · [Effects](src/effects.css) · [Theme transition](src/lib/themeTransition.ts) |

**Example edit.** Find `id: "travel-agent"` in `projects`. Its `article` value matches the `slug` in `blogPosts`. Keep those values aligned when replacing the article, update both languages and regenerate [share cards](scripts/generate-share-cards.mjs) for new or retitled posts. The build checks that the cards exist.

<details>
<summary>Optional tools and configuration</summary>

- [`.env.example`](.env.example) lists optional capture sources. The [capture script](scripts/capture-project-assets.mjs) reads process environment variables. Use only sources you control and review screenshots for private information.
- The [translation helper](scripts/generate-portfolio-translations.mjs) sends text to an external translation service. Review the source text and generated changes before publishing.
- The [snapshot tool](scripts/snapshot-server.mjs) reads a configured machine. For local development, keep the committed snapshot.
- The [GitHub snapshot tool](scripts/snapshot-github.mjs) fills the [open-source page](https://ljj.world/en/open-source) through the logged-in `gh` CLI. Set `GITHUB_USER` to use another account. It reads public data only.

</details>

## Development and deployment

Run these checks from the repository root. The [CI workflow](.github/workflows/ci.yml) also runs the Python deployment tests. Playwright starts its own development server on port **4186**. Keep that port free.

```bash
npx playwright install chromium
python3 -m unittest discover -s tests -p 'test_*.py'
npm run typecheck
npm run build
npm run test:e2e
```

To use an existing Chromium executable, set `PLAYWRIGHT_CHROMIUM_PATH` in your shell. To preview the production build, run the following command and open [127.0.0.1:4173](http://127.0.0.1:4173/).

```bash
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

The current build produces **28 localized page entries** from 7 sections and 7 articles in two languages, plus two 404 pages, 24 redirects for retired project URLs, [a sitemap](https://ljj.world/sitemap.xml) and [an RSS feed](https://ljj.world/rss.xml). Serve each route’s own `index.html` and return HTTP 404 for unknown paths. See the [Caddy example](deploy/caddy/portfolio.caddy.example).

> **Maintainers only.** The [release workflow](deploy/RELEASE.md) can refresh the server and GitHub snapshots, deploy the site, notify IndexNow and push to Git. Forks can use a static host directly after replacing the site origin, identity and assets.

## Contributing and licensing

[Open an issue](https://github.com/lij768423-svg/ljj-world/issues) with the route, browser, viewport and steps to reproduce. See [Contributing](CONTRIBUTING.md) for pull requests and [Security](SECURITY.md) for private reports.

Code and documentation are [MIT licensed](LICENSE). Photos, screenshots, recordings, illustrations, marks and identity-specific content have [separate terms](ASSET_LICENSE.md). Check the [third-party notices](THIRD_PARTY_NOTICES.md) before reuse.
