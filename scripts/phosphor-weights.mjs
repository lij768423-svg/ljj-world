// Vite plugin: Phosphor ships every icon in six weights and the site uses one or two of each, so the rest was about a
// third of the first script. At build time this keeps the weights src/ asks for. It only trims an icon whose every use
// is written as <Icon weight="...">; an icon used in any other way (passed as a value, a computed or missing weight)
// keeps all six.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const definition = /@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/](\w+)\.es\.js$/;
const importLine = /^import \{ (\w+) \} from "@phosphor-icons\/react\/(\w+)";$/gm;

/** Weights by icon name, or null for an icon that has to keep all of them. */
export function usedWeights(files) {
  const used = new Map();
  for (const source of files) {
    // Without the imports and plain strings: "ArrowRight" is also a key name.
    const code = source.replace(importLine, "").replace(/(["'])\w*Arrow\w*\1/g, "");
    for (const [, local, icon] of source.matchAll(importLine)) {
      const mentions = code.match(new RegExp(`\\b${local}\\b`, "g"))?.length ?? 0;
      const weights = [...code.matchAll(new RegExp(`<${local}\\b[^<>{}]*(?:\\{[^{}]*\\}[^<>{}]*)*\\sweight="(\\w+)"`, "g"))].map((match) => match[1]);
      const known = used.get(icon);
      if (known === null) continue;
      used.set(icon, mentions === weights.length ? new Set([...(known ?? []), ...weights]) : null);
    }
  }
  return used;
}

/** @returns {import("vite").Plugin} */
export function phosphorWeights() {
  let used = new Map();
  return {
    name: "portfolio:phosphor-weights",
    apply: "build",
    configResolved(config) {
      const directory = path.join(config.root, "src");
      used = usedWeights(readdirSync(directory, { recursive: true }).filter((file) => file.endsWith(".tsx")).map((file) => readFileSync(path.join(directory, file), "utf8")));
    },
    transform(code, id) {
      const weights = used.get(definition.exec(id)?.[1]);
      if (!weights) return null;
      const kept = [];
      const trimmed = code.replace(/^ {2}\[\n {4}"(\w+)",\n[\s\S]*?\n {2}\](?:,\n|\n)/gm, (entry, weight) => {
        if (!weights.has(weight)) return "";
        kept.push(weight);
        return entry;
      });
      if (kept.length !== weights.size) throw new Error(`${id}: expected the weights ${[...weights]}, found ${kept}`);
      return { code: trimmed, map: null };
    },
  };
}
