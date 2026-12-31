// Post-build SEO output. Runs after `vite build` and turns the single dist/index.html into:
//   - one HTML entry per route (dist/<route>/index.html) with its own title, description,
//     canonical, Open Graph / Twitter tags and JSON-LD, so crawlers and link previews see the
//     page instead of the home page shell, and with the page's text in the body, so readers that
//     do not run JavaScript (most AI crawlers) get more than an empty root;
//   - dist/404.html and dist/en/404.html (noindex) for the static host to serve with a 404 status;
//   - a redirect to the project index at each retired project address;
//   - dist/sitemap.xml and dist/rss.xml.
// Route data comes from src/seo/routes.ts and page text from src/seo/prerender.tsx, loaded through
// Vite so they share the app's own page metadata, components, project list and blog posts.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runnerImport } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const template = path.join(dist, "index.html");
if (!existsSync(template)) throw new Error("dist/index.html is missing; run `vite build` before generate-seo");

// The route module reaches App.tsx, whose component imports pull in stylesheets. Only data
// is needed here and Vite's CSS pipeline is not wired for runnerImport, so stylesheets
// resolve to empty modules.
const stubStylesheets = {
  name: "seo:stub-stylesheets",
  enforce: "pre",
  resolveId(id) {
    return /\.(css|scss|sass|less)(\?.*)?$/.test(id) ? "\0seo-stylesheet-stub" : null;
  },
  load(id) {
    return id === "\0seo-stylesheet-stub" ? "export default {};" : null;
  },
};

// Components read a few browser globals while rendering. Answer as a phone with reduced motion: that
// layout is plain lists and text, without the intro overlay or per-letter animation. This has to be in
// place before anything is imported, because motion checks for a browser as it loads.
const noop = () => {};
const location = { origin: "https://ljj.world", pathname: "/", search: "", hash: "" };
globalThis.location = location;
globalThis.history = { state: null, pushState: noop, replaceState: noop };
globalThis.window = {
  location,
  history,
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  matchMedia: (query) => ({ matches: /max-width|prefers-reduced-motion/.test(query), addEventListener: noop, removeEventListener: noop }),
  addEventListener: noop,
  removeEventListener: noop,
};
// React and motion pick their production builds from this.
process.env.NODE_ENV = "production";
// The home page shuffles its featured projects; keep the build output the same from run to run.
Math.random = () => 0.5;

const { module: seo } = await runnerImport("/src/seo/prerender.tsx", {
  root,
  configFile: path.join(root, "vite.config.ts"),
  plugins: [stubStylesheets],
  logLevel: "warn",
});
const { siteOrigin, siteName, siteAuthor, feedTitle, feedDescription, escapeHtml } = seo;
const routes = seo.getSeoRoutes();
// One not-found page per language: the host serves en/404.html for missing paths under /en.
const notFoundPages = seo.seoLanguages.map((language) => seo.localizeRoute(seo.getNotFoundRoute(), language));
const feedItems = seo.getFeedItems();
// Every page is served in Chinese at "/…" and in English at "/en/…"; each entry links its
// alternates with hreflang and x-default points at the Chinese page.
const localizedRoutes = routes.flatMap((route) => seo.seoLanguages.map((language) => seo.localizeRoute(route, language)));

const absolute = (relative) => new URL(relative, siteOrigin).href;
const dateTime = (isoDate) => `${isoDate}T00:00:00+08:00`;
const gitDate = (() => {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
})();

const duplicates = routes.map((route) => route.path).filter((item, index, all) => all.indexOf(item) !== index);
if (duplicates.length) throw new Error(`Duplicate SEO routes: ${duplicates.join(", ")}`);
// Articles point og:image at their generated share card (public/assets/share, drawn by
// scripts/generate-share-cards.mjs and committed). A post without one fails the build here
// rather than shipping a broken preview.
const missingCards = localizedRoutes.filter((route) => route.shareImage && !existsSync(path.join(dist, route.shareImage)));
if (missingCards.length) throw new Error(`Share cards are missing (run \`npm run share-cards\`): ${missingCards.map((route) => route.shareImage).join(", ")}`);
const untranslated = [...localizedRoutes, ...notFoundPages].filter((route) => route.language === "en" && /[㐀-鿿]/u.test(`${route.title} ${route.description}`));
if (untranslated.length) throw new Error(`English entries still carry Chinese copy (add translations): ${untranslated.map((route) => route.path).join(", ")}`);
// Titles end in " | lij768423-svg"; a translation that drops a space around the bar slips in easily.
const emptyPages = [...localizedRoutes, ...notFoundPages].filter((route) => !/<h1>[^<]/.test(seo.pageText[route.path] ?? ""));
if (emptyPages.length) throw new Error(`Prerendered pages have no heading: ${emptyPages.map((route) => route.path).join(", ")}`);
const badSeparators = [...localizedRoutes, ...notFoundPages].filter((route) => /\S\||\|\S/u.test(route.title));
if (badSeparators.length) throw new Error(`Titles need spaces around "|": ${badSeparators.map((route) => `${route.path} (${route.title})`).join(", ")}`);

function replaceOne(html, pattern, replacement, label) {
  const matches = html.match(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`)) ?? [];
  if (matches.length !== 1) throw new Error(`Expected exactly one ${label} in dist/index.html, found ${matches.length}`);
  return html.replace(pattern, replacement);
}

const metaPattern = (attribute, name) => new RegExp(`<meta\\s+${attribute}="${name}"\\s+content="[^"]*"\\s*/?>`);

function renderJsonLd(route) {
  if (route.path === "/" || route.path === "/en/") return null;
  if (route.type === "article") {
    return {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: route.title.replace(/ \| [^|]+$/, ""),
      description: route.description,
      image: [absolute(route.image), ...(route.shareImage ? [absolute(route.shareImage)] : [])],
      datePublished: dateTime(route.article.datePublished),
      dateModified: dateTime(route.article.datePublished),
      articleSection: route.article.section,
      inLanguage: route.language === "en" ? "en" : "zh-CN",
      author: { "@type": "Person", name: siteAuthor, url: `${siteOrigin}/about` },
      publisher: { "@type": "Person", name: siteAuthor },
      mainEntityOfPage: absolute(route.path),
    };
  }
  return undefined;
}

function renderRoute(html, route) {
  const url = absolute(route.path);
  const image = absolute(route.shareImage ?? route.image);
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);

  const lang = route.language === "en" ? "en" : "zh-CN";
  let output = replaceOne(html, /<html lang="[^"]*">/, `<html lang="${lang}">`, "<html lang>");
  if (route.path === "/" || route.path === "/en/") {
    // The home boot screen doubles as the first frame of the home intro (see index.html).
    output = replaceOne(output, /<div class="boot-loader"/, `<div class="boot-loader is-home"`, "boot screen");
  }
  // The page's text sits behind the boot screen, unpainted (.page-text in index.html), until React replaces
  // both. A function, because article code contains "$".
  output = replaceOne(output, /<div id="root">/, () => `<div id="root"><div class="page-text">\n${seo.pageText[route.path]}\n</div>`, "root element");
  output = replaceOne(output, metaPattern("property", "og:locale"), `<meta property="og:locale" content="${route.language === "en" ? "en_US" : "zh_CN"}" />`, "og:locale meta");
  output = replaceOne(output, /<title>[^<]*<\/title>/, `<title>${title}</title>`, "<title>");
  output = replaceOne(output, metaPattern("name", "description"), `<meta name="description" content="${description}" />`, "description meta");
  output = replaceOne(output, metaPattern("property", "og:title"), `<meta property="og:title" content="${title}" />`, "og:title meta");
  output = replaceOne(output, metaPattern("property", "og:description"), `<meta property="og:description" content="${description}" />`, "og:description meta");
  output = replaceOne(output, metaPattern("property", "og:type"), `<meta property="og:type" content="${route.type}" />`, "og:type meta");
  output = replaceOne(output, metaPattern("property", "og:image"), `<meta property="og:image" content="${escapeHtml(image)}" />`, "og:image meta");

  const extra = [
    route.noindex ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...(route.noindex ? [] : [
      `<link rel="alternate" hreflang="zh-CN" href="${escapeHtml(absolute(route.alternates.zh))}" />`,
      `<link rel="alternate" hreflang="en" href="${escapeHtml(absolute(route.alternates.en))}" />`,
      `<link rel="alternate" hreflang="x-default" href="${escapeHtml(absolute(route.alternates.zh))}" />`,
    ]),
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    ...(route.shareImage ? [
      `<meta property="og:image:width" content="${seo.shareCardSize.width}" />`,
      `<meta property="og:image:height" content="${seo.shareCardSize.height}" />`,
      `<meta property="og:image:alt" content="${escapeHtml(route.title.replace(/ \| [^|]+$/, ""))}" />`,
    ] : []),
  ];
  if (route.type === "article") {
    extra.push(
      `<meta property="article:published_time" content="${dateTime(route.article.datePublished)}" />`,
      `<meta property="article:section" content="${escapeHtml(route.article.section)}" />`,
      `<meta property="article:author" content="${escapeHtml(`${siteOrigin}/about`)}" />`,
    );
  }
  extra.push(...renderPreloads(route.path));
  output = paintBeforeStyles(output);
  output = output.replace(`<title>${title}</title>`, `<title>${title}</title>\n    ${extra.join("\n    ")}`);

  const jsonLd = renderJsonLd(route);
  const jsonLdPattern = /\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/;
  if (jsonLd === null) {
    // Home keeps the Person record from index.html.
    if (!jsonLdPattern.test(output)) throw new Error("dist/index.html lost its JSON-LD block");
  } else if (jsonLd === undefined) {
    output = output.replace(jsonLdPattern, "");
  } else {
    const json = JSON.stringify(jsonLd, null, 2).replace(/</g, "\\u003c").replace(/\n/g, "\n      ");
    output = replaceOne(output, jsonLdPattern, `\n    <script type="application/ld+json">\n      ${json}\n    </script>`, "JSON-LD block");
  }
  return output;
}

// A stylesheet in <head> keeps the window white until it has arrived, while the boot screen's styles are inline and could
// show at once. With media="print" the link no longer holds up painting; src/main.tsx waits for it and switches it on
// before the app renders. It stays in <head>, ahead of the page stylesheets Vite adds there, because those build on it.
// The preload keeps the download at its usual priority.
function paintBeforeStyles(html) {
  return replaceOne(html, /<link rel="stylesheet"([^>]*)>/, (link, attributes) => [
    `<link rel="preload" as="style"${attributes}>`,
    `<link rel="stylesheet" media="print" data-app-styles${attributes}>`,
    `<noscript>${link}</noscript>`,
  ].join("\n    "), "stylesheet link");
}

// Each page's own code is a lazy chunk that the app requests only after the main bundle has run, one
// more round trip before a directly opened page can draw. Name the chunk, the chunks it imports and its
// stylesheets in that page's HTML so they download alongside the main bundle.
const manifestPath = path.join(dist, ".vite", "manifest.json");
const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, "utf8")) : null;
if (!manifest) console.warn("generate-seo: dist/.vite/manifest.json is missing (rebuild first); pages get no chunk preloads");
const pageModules = [
  [/^\/$/, "src/pages/HomePage.tsx"],
  [/^\/projects$/, "src/pages/ProjectPages.tsx"],
  [/^\/systems$/, "src/pages/SystemsPage.tsx"],
  [/^\/about$/, "src/pages/AboutPage.tsx"],
  [/^\/desk$/, "src/pages/DeskArchivePage.tsx"],
  [/^\/blog(\/.*)?$/, "src/components/BlogPages.tsx"],
  [/^\/open-source$/, "src/pages/OpenSourcePage.tsx"],
  [/^\/resume$/, "src/pages/ResumePage.tsx"],
];

function chunkClosure(key, seen = new Set()) {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return seen;
  seen.add(key);
  for (const next of chunk.imports ?? []) chunkClosure(next, seen);
  return seen;
}

const isEnglish = (routePath) => /^\/en(?=\/|$)/.test(routePath);
// These wait for today's GitHub numbers before they show (withLiveGitHub in src/App.tsx).
const readsGitHub = /^\/(about|open-source|resume)$/;
// The home intro stays up until the first screen's fonts are in, so that page asks for all three straight away.
const builtFiles = await readdir(path.join(dist, "assets"));
const [homeFont, ...otherFonts] = ["manrope", "geist", "geist-mono"].map((family) => builtFiles.find((file) => file.startsWith(`${family}-latin-wght-normal-`)));

function renderPreloads(routePath) {
  const base = routePath.replace(/^\/en(?=\/|$)/, "") || "/";
  const tags = [];
  if (manifest) {
    const sources = [pageModules.find(([pattern]) => pattern.test(base))?.[1], isEnglish(routePath) ? "src/i18n/english.ts" : undefined].filter(Boolean);
    for (const source of sources) if (!manifest[source]) throw new Error(`The Vite manifest has no chunk for ${source}`);
    const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry);
    const shell = chunkClosure(entryKey); // the main bundle and its imports already have tags
    const shellStyles = new Set([...shell].flatMap((key) => manifest[key].css ?? []));
    const keys = [...new Set(sources.flatMap((source) => [...chunkClosure(source)]))].filter((key) => !shell.has(key));
    const styles = [...new Set(keys.flatMap((key) => manifest[key].css ?? []))].filter((file) => !shellStyles.has(file));
    // crossorigin matches how Vite's own loader requests them, so the preloaded copies are reused.
    tags.push(
      ...keys.map((key) => `<link rel="modulepreload" crossorigin href="/${manifest[key].file}" />`),
      ...styles.map((file) => `<link rel="preload" as="style" crossorigin href="/${file}" />`),
    );
  }
  if (readsGitHub.test(base)) tags.push('<link rel="preload" as="fetch" crossorigin href="/data/github.json" />');
  if (base === "/") {
    if (!homeFont || otherFonts.includes(undefined)) throw new Error("dist/assets is missing a Latin font file the home page preloads");
    // The boot screen's wordmark, before the stylesheet that declares its font. "block" keeps the wordmark hidden for
    // the moment the font needs, instead of changing its shape on screen.
    tags.push(
      ...[homeFont, ...otherFonts].map((file) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${file}" />`),
      `<style>@font-face { font-family: "Manrope Variable"; font-style: normal; font-display: block; font-weight: 200 800; src: url(/assets/${homeFont}) format("woff2-variations"); }</style>`,
    );
  }
  const picture = seo.pagePicture[routePath];
  if (picture) {
    const responsive = picture.srcSet ? ` imagesrcset="${escapeHtml(picture.srcSet)}"${picture.sizes ? ` imagesizes="${escapeHtml(picture.sizes)}"` : ""}` : "";
    tags.push(`<link rel="preload" as="image" href="${escapeHtml(picture.src)}"${responsive} fetchpriority="high" />`);
  }
  return tags;
}

function outputFile(routePath) {
  if (routePath === "/") return template;
  return path.join(dist, ...routePath.split("/").filter(Boolean), "index.html");
}

function renderSitemap() {
  const entries = localizedRoutes.map((route) => {
    const lastmod = route.lastmod ?? gitDate;
    const links = [["zh-CN", route.alternates.zh], ["en", route.alternates.en], ["x-default", route.alternates.zh]]
      .map(([hreflang, href]) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeHtml(absolute(href))}" />`);
    return `  <url>\n    <loc>${escapeHtml(absolute(route.path))}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}\n${links.join("\n")}\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
}

function renderFeed() {
  // RFC 822 in the site's own zone, e.g. "Fri, 07 Aug 2026 00:00:00 +0800".
  const rfc822 = (isoDate) => {
    const [year, month, day] = isoDate.split("-").map(Number);
    const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
    const monthName = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month - 1];
    return `${weekday}, ${String(day).padStart(2, "0")} ${monthName} ${year} 00:00:00 +0800`;
  };
  const newest = feedItems[0]?.date;
  const items = feedItems.map((item) => [
    "    <item>",
    `      <title>${escapeHtml(item.title)}</title>`,
    `      <link>${escapeHtml(item.link)}</link>`,
    `      <guid isPermaLink="true">${escapeHtml(item.link)}</guid>`,
    `      <pubDate>${rfc822(item.date)}</pubDate>`,
    `      <category>${escapeHtml(item.category)}</category>`,
    `      <description>${escapeHtml(item.excerpt)}</description>`,
    `      <content:encoded><![CDATA[${item.html.replace(/]]>/g, "]]]]><![CDATA[>")}]]></content:encoded>`,
    "    </item>",
  ].join("\n"));
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">`,
    "  <channel>",
    `    <title>${escapeHtml(feedTitle)}</title>`,
    `    <link>${escapeHtml(`${siteOrigin}/blog`)}</link>`,
    `    <description>${escapeHtml(feedDescription)}</description>`,
    "    <language>zh-CN</language>",
    `    <managingEditor>${escapeHtml(siteAuthor)}</managingEditor>`,
    ...(newest ? [`    <lastBuildDate>${rfc822(newest)}</lastBuildDate>`] : []),
    `    <atom:link href="${escapeHtml(`${siteOrigin}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

const html = await readFile(template, "utf8");
const written = [];
for (const route of [...localizedRoutes, ...notFoundPages]) {
  const target = notFoundPages.includes(route)
    ? path.join(dist, ...(route.language === "en" ? ["en"] : []), "404.html")
    : outputFile(route.path);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, renderRoute(html, route));
  written.push(path.relative(dist, target));
}
for (const language of seo.seoLanguages) {
  for (const retired of seo.retiredProjectPaths) {
    const target = outputFile(`${language === "en" ? "/en" : ""}${retired}`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, seo.renderRetiredProjectPage(language, siteOrigin));
  }
}
// The pages read their GitHub numbers from here, and scripts/publish-github-data.mjs replaces it every day.
await mkdir(path.join(dist, "data"), { recursive: true });
await writeFile(path.join(dist, "data", "github.json"), `${JSON.stringify(JSON.parse(await readFile(path.join(root, "src/data/githubSnapshot.json"), "utf8")))}\n`);
await writeFile(path.join(dist, "sitemap.xml"), renderSitemap());
await writeFile(path.join(dist, "rss.xml"), renderFeed());
// The manifest is only for this script; keep it off the static host.
await rm(path.join(dist, ".vite"), { recursive: true, force: true });
console.log(`generate-seo: ${routes.length} routes × ${seo.seoLanguages.length} languages + 404 pages, ${seo.retiredProjectPaths.length * seo.seoLanguages.length} redirects, sitemap.xml (${localizedRoutes.length} urls), rss.xml (${feedItems.length} items)`);
