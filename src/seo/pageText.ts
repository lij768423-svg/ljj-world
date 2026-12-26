import { translatePortfolioText, type PortfolioLanguage } from "../i18n/PortfolioLanguage";
import { escapeHtml } from "./routes";

// Reduces a page's rendered markup to what a reader without JavaScript needs: headings, paragraphs,
// lists, links and code. Classes, images, controls and everything the page itself hides from screen
// readers (animated copies of a text, icons, decoration) are dropped.

type TextNode = { text: string };
type ElementNode = { tag: string; attributes: Map<string, string>; children: PageNode[] };
type PageNode = TextNode | ElementNode;

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const DROPPED = new Set(["audio", "button", "canvas", "iframe", "img", "input", "link", "meta", "noscript", "picture", "script", "select", "style", "svg", "template", "textarea", "video"]);
const BLOCK = new Set(["article", "blockquote", "dd", "dl", "dt", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "li", "main", "nav", "ol", "p", "pre", "section", "ul"]);
const INLINE = new Set(["a", "code", "em", "strong", "time"]);
// These hold a line of text, never other blocks.
const PHRASING_ONLY = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p"]);
// These may hold a bare line of text; in the other blocks it gets its own paragraph.
const TEXT_HOLDER = new Set(["dd", "dt", "figcaption", "li"]);

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'" };
const decode = (value: string) => value.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity]);
const isElement = (node: PageNode): node is ElementNode => "tag" in node;

/** Parses React's server markup, which is always well formed. Comments separate adjacent text nodes. */
function parse(html: string) {
  const root: ElementNode = { tag: "", attributes: new Map(), children: [] };
  const open = [root];
  const source = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "");
  for (const [token, closing, opening, attributes] of source.matchAll(/<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)>|<([\w-]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>|[^<]+/gi)) {
    const parent = open[open.length - 1];
    if (closing) {
      if (parent.tag !== closing) throw new Error(`Unexpected </${closing}> inside <${parent.tag}>`);
      open.pop();
    } else if (opening) {
      const element: ElementNode = { tag: opening, attributes: new Map(), children: [] };
      for (const [, name, value] of attributes.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) element.attributes.set(name.toLowerCase(), decode(value ?? ""));
      parent.children.push(element);
      if (!VOID.has(opening)) open.push(element);
    } else if (!token.startsWith("<")) {
      parent.children.push({ text: decode(token) });
    }
  }
  if (open.length !== 1) throw new Error(`Unclosed <${open[open.length - 1].tag}>`);
  return root;
}

function isDropped({ tag, attributes }: ElementNode) {
  return DROPPED.has(tag)
    || attributes.get("aria-hidden") === "true"
    || attributes.get("role") === "status" // loading placeholders
    || attributes.has("hidden")
    || attributes.has("inert")
    || (tag === "a" && attributes.get("href")?.startsWith("#") === true); // jumps within the live page
}

const holdsBlock = (node: PageNode): boolean => isElement(node) && !isDropped(node) && (BLOCK.has(node.tag) || node.children.some(holdsBlock));

export function renderPageText(html: string, language: PortfolioLanguage) {
  const translate = (value: string) => (language === "en" ? translatePortfolioText(value) : value);

  const openTag = ({ tag, attributes }: ElementNode) => {
    const kept = tag === "a" ? "href" : tag === "time" ? "datetime" : "";
    const value = attributes.get(kept);
    return value ? `<${tag} ${kept}="${escapeHtml(value)}">` : `<${tag}>`;
  };

  function renderInline(nodes: PageNode[], translated: boolean): string {
    let output = "";
    let afterElement = false;
    for (const node of nodes) {
      if (!isElement(node)) {
        const text = (translated ? translate(node.text) : node.text).replace(/\s+/g, " ");
        output += `${afterElement && /^[\p{L}\p{N}]/u.test(text) ? " " : ""}${escapeHtml(text)}`;
        afterElement = false;
        continue;
      }
      if (isDropped(node)) continue;
      const inside = translated && !node.attributes.has("data-no-translate");
      let content = renderInline(node.children, inside);
      // An icon link says what it is only in its label.
      if (!content.trim() && node.tag === "a") content = escapeHtml((inside ? translate : String)(node.attributes.get("aria-label") ?? ""));
      if (!content.trim()) continue;
      // Layout sets neighbouring elements apart on the page; keep their words apart here too.
      if (afterElement && !/\s$/.test(output)) output += " ";
      const element = INLINE.has(node.tag) ? `${openTag(node)}${content}</${node.tag}>` : content;
      // Cloudflare rewrites addresses in HTML to "[email protected]" and adds a script that puts them back; these
      // comments tell it to leave this one readable without JavaScript.
      output += node.tag === "a" && node.attributes.get("href")?.startsWith("mailto:") ? `<!--email_off-->${element}<!--/email_off-->` : element;
      afterElement = true;
    }
    return output;
  }

  function renderBlocks(nodes: PageNode[], translated: boolean, wrapText = true): string[] {
    const blocks: string[] = [];
    let line: PageNode[] = [];
    const endLine = () => {
      const content = renderInline(line, translated).trim();
      if (content) blocks.push(wrapText ? `<p>${content}</p>` : content);
      line = [];
    };
    for (const node of nodes) {
      if (!isElement(node) || !(holdsBlock(node) || node.tag === "div")) {
        line.push(node);
        continue;
      }
      endLine();
      if (isDropped(node)) continue;
      const inside = translated && !node.attributes.has("data-no-translate");
      if (node.tag === "pre") {
        const text = (function collect(children: PageNode[]): string {
          return children.map((child) => (isElement(child) ? collect(child.children) : child.text)).join("");
        })(node.children);
        blocks.push(`<pre><code>${escapeHtml(text)}</code></pre>`);
        continue;
      }
      if (!BLOCK.has(node.tag) && node.tag !== "a") {
        blocks.push(...renderBlocks(node.children, inside, wrapText || node.children.some(holdsBlock)));
        continue;
      }
      const content = PHRASING_ONLY.has(node.tag) || (TEXT_HOLDER.has(node.tag) && !node.children.some(holdsBlock))
        ? renderInline(node.children, inside).trim()
        : renderBlocks(node.children, inside).join("\n");
      if (content) blocks.push(`${openTag(node)}${content}</${node.tag}>`);
    }
    endLine();
    return blocks;
  }

  return renderBlocks(parse(html).children, true).join("\n");
}
