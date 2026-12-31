// Renders every page at build time so its text is in the HTML the server sends. scripts/generate-seo.mjs
// loads this module and puts each page's text in its entry; the browser never imports it.
//
// The pages come from <App /> itself, so the text cannot drift from the site. Two of them keep most of
// their copy behind a click (a project's paper, a server category), and that part is added from the same
// data the page shows.
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import App from "../App";
import { getBlogPost } from "../blog";
import { projects } from "../data/projects";
import { languageFromPath, stripLanguagePrefix, withLanguagePrefix } from "../i18n/languageRouting";
import { topologyCategories } from "../pages/SystemsPage";
import { renderPageText } from "./pageText";
import { getNotFoundRoute, getSeoRoutes, localizeRoute, seoLanguages } from "./routes";

export * from "./routes";

function ProjectDetails({ path }: { path: string }) {
  return projects.map((project) => {
    const post = getBlogPost(project.article);
    return (
      <article key={project.id}>
        <h2>{project.title}</h2>
        <p>{project.kind}</p>
        <p>{project.description}</p>
        <ul>{project.tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>
        {project.repo ? <p><a href={project.repo}>GitHub</a></p> : null}
        {project.site ? <p><a href={project.site}>在线地址</a></p> : null}
        {post ? <p><a href={withLanguagePrefix(`/blog/${post.slug}`, languageFromPath(path) ?? "zh")}>{post.title}</a></p> : null}
      </article>
    );
  });
}

// What runs on the server, without how it is wired: ports, tunnels and internal addresses stay on the page
// itself and out of search snippets.
function ServerDetails() {
  return topologyCategories.map((category) => (
    <section key={category.id}>
      <h2>{category.label}</h2>
      <p>{category.description}</p>
      <ul>
        {category.services.map((service) => (
          <li key={service.id}><strong>{service.name}</strong><span>{service.kind}</span><span>{service.description}</span></li>
        ))}
      </ul>
    </section>
  ));
}

const details: Record<string, (path: string) => ReactNode> = {
  "/projects": (path) => <ProjectDetails path={path} />,
  "/systems": () => <ServerDetails />,
};

async function renderMarkup(node: ReactNode) {
  const errors: unknown[] = [];
  // Without the size limit React moves large Suspense boundaries out of place, to be put back by a script.
  const { prelude } = await prerender(node, { progressiveChunkSize: Infinity, onError: (error) => { errors.push(error); } });
  const html = await new Response(prelude).text();
  if (errors.length) throw errors[0];
  return html;
}

async function renderPage(path: string) {
  window.location.pathname = path;
  const extra = details[stripLanguagePrefix(path)];
  const app = await renderMarkup(<App />);
  const added = extra ? await renderMarkup(extra(path)) : "";
  return renderPageText(app.replace("</main>", () => `${added}</main>`), languageFromPath(path) ?? "zh");
}

/** Each page's text as HTML, by the path it is served at. */
export const pageText: Record<string, string> = {};
// Rendered while this module loads, not from an exported function: Vite closes its module runner once the
// module has loaded, and the pages behind lazy() could no longer be imported.
for (const route of [...getSeoRoutes(), getNotFoundRoute()]) {
  for (const language of seoLanguages) {
    const { path } = localizeRoute(route, language);
    try {
      pageText[path] = await renderPage(path);
    } catch (error) {
      throw new Error(`Could not prerender ${path}`, { cause: error });
    }
  }
}
