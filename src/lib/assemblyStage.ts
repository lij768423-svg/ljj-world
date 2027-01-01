import { primeRotor } from "./rotors";
import { mayFetchAhead, onFastLine } from "./lineSpeed";
import { flightParts } from "../assets/flightParts";
export { area, annotations } from "./flightLayout";

// Both GPU views share the same full-resolution geometry and motor sheets.
export function filmKey(part: string) {
  if (part === "detail-gpu") return "agent";
  if (part === "detail-docker") return "docker";
  return part;
}

type Connection = { saveData?: boolean; effectiveType?: string };
export function constrained() {
  const c=(navigator as Navigator & {connection?:Connection}).connection;
  return c?.saveData || c?.effectiveType==="slow-2g" || c?.effectiveType==="2g";
}

// Decode the selected subassemblies while the pointer approaches the hotspot.
// Retain two recent sets for quick visits back to the overview.
const warm = new Map<string,HTMLImageElement[]>();
export function warmFilm(part:string) {
  if (!flightParts[part] || constrained() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const old=warm.get(part);
  if (old) {warm.delete(part);warm.set(part,old);return}
  if (warm.size>=2) warm.delete(warm.keys().next().value!);
  const starters=flightParts[part].flatMap(piece=>piece.rotor ? [primeRotor(piece)] : []);
  const images=flightParts[part].flatMap(piece=>piece.rotor ? [] : piece.needle ? [piece.src,piece.needle.src] : [piece.src]).map(src=>{
    const image=new Image();
    image.decoding="async";
    image.src=src;
    void image.decode().catch(()=>warm.delete(part));
    return image;
  });
  warm.set(part,images);
  // The full motor sheets take over from the starters once the flight is under way, and until
  // they arrive the fans run on the coarser starter. Download them as soon as the layers the
  // flight waits for are in, instead of after the click, so they come from the HTTP cache.
  const sheets=flightParts[part].flatMap(piece=>piece.rotor ? [piece.rotor] : []);
  if(sheets.length) void Promise.allSettled([...starters,...images.map(image=>image.decode())]).then(()=>fetchNow(sheets));
}

// Download whole films before they are opened, so a click starts the flight from the HTTP cache
// (hashed files are cached for a year) instead of waiting on the network: on a slow line every
// layer used to add a request round trip, and the flight waits for all of them. Two files at a
// time at low priority, so whatever the viewer opens meanwhile still goes first.
const queued = new Set<string>();
const backlog: string[] = [];
let inFlight = 0;
function pump() {
  while (inFlight < 2 && backlog.length) {
    const src = backlog.shift()!;
    inFlight++;
    fetch(src, { priority: "low" } as RequestInit)
      .then(response => response.ok ? response.blob() : Promise.reject(new Error(response.statusText)))
      .catch(() => queued.delete(src))
      .finally(() => { inFlight--; pump(); });
  }
}
// Take files out of the low-priority backlog (or start them) at once, for a film about to open.
function fetchNow(files: string[]) {
  for (const src of files) {
    const waiting = backlog.indexOf(src);
    if (waiting >= 0) backlog.splice(waiting, 1);
    else if (queued.has(src)) continue;
    queued.add(src);
    fetch(src)
      .then(response => response.ok ? response.blob() : Promise.reject(new Error(response.statusText)))
      .catch(() => queued.delete(src));
  }
}
function filmFiles(part: string) {
  const pieces = flightParts[filmKey(part)] ?? [];
  const now = pieces.flatMap(piece => [piece.src, piece.needle?.src, piece.shadow]);
  // Full motor sheets replace the eight-phase starters a moment after launch; fetch them last.
  const later = pieces.map(piece => piece.rotor);
  return { now, later };
}
// Save-Data, 2G and reduced motion have no flights at all. On other slow lines nothing is fetched ahead either:
// each part loads when it is opened, with its progress shown (AssemblyMotion).
function saving() {
  return constrained() || matchMedia("(prefers-reduced-motion: reduce)").matches;
}
export function prefetchFilms(parts: string[], urgent = false) {
  if (saving()) return;
  onFastLine(trialFiles(parts), () => fetchFilms(parts, urgent));
}
const trialFiles = (parts: string[]) => parts.flatMap(part => filmFiles(part).now).filter((src): src is string => !!src);
function fetchFilms(parts: string[], urgent: boolean) {
  const files = parts.map(filmFiles);
  const fresh = [...files.flatMap(f => f.now), ...files.flatMap(f => f.later)]
    .filter((src): src is string => !!src && !queued.has(src));
  fresh.forEach(src => queued.add(src));
  if (urgent) backlog.unshift(...fresh);
  else backlog.push(...fresh);
  pump();
}

const starters = new Map<string,HTMLImageElement>();
export function primeStill(part:string) {
  if(!flightParts[part] || starters.has(part) || constrained() || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const image=new Image();
  image.decoding="async";
  image.fetchPriority="low";
  image.src=flightParts[part][0].src;
  if (starters.size>=10) starters.delete(starters.keys().next().value!);
  starters.set(part,image);
  void image.decode().catch(()=>starters.delete(part));
}
/** The same for parts nobody has asked for yet. */
export function primeAhead(parts:string[]) {
  if (!saving()) onFastLine(trialFiles(parts), () => parts.forEach(primeStill));
}
export function focusFilm(part:string) {
  if (mayFetchAhead()) warmFilm(part);
}
let hover=0;
export function cancelHover(){ window.clearTimeout(hover); }
export function hoverFilm(part:string) {
  cancelHover();
  // Crossing the drawing on the way to one part would start the others.
  if (!mayFetchAhead()) return;
  primeStill(part);
  hover=window.setTimeout(()=>warmFilm(part),45);
}
