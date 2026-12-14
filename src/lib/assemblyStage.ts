import { primeRotor } from "./rotors";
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
  for(const piece of flightParts[part]) if (piece.rotor) void primeRotor(piece);
  const images=flightParts[part].flatMap(piece=>piece.rotor ? [] : piece.needle ? [piece.src,piece.needle.src] : [piece.src]).map(src=>{
    const image=new Image();
    image.decoding="async";
    image.src=src;
    void image.decode().catch(()=>warm.delete(part));
    return image;
  });
  warm.set(part,images);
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
function filmFiles(part: string) {
  const pieces = flightParts[filmKey(part)] ?? [];
  const now = pieces.flatMap(piece => [piece.src, piece.needle?.src, piece.shadow]);
  // Full motor sheets replace the eight-phase starters a moment after launch; fetch them last.
  const later = pieces.map(piece => piece.rotor);
  return { now, later };
}
// A slow but unmetered line (a proxy with 300 ms round trips reads as "3g") is where this helps most,
// so only Save-Data, 2G and reduced motion (no flights at all) opt out.
function saving() {
  return constrained() || matchMedia("(prefers-reduced-motion: reduce)").matches;
}
export function prefetchFilms(parts: string[], urgent = false) {
  if (saving()) return;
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
let hover=0;
export function cancelHover(){ window.clearTimeout(hover); }
export function hoverFilm(part:string) {
  cancelHover();
  primeStill(part);
  hover=window.setTimeout(()=>warmFilm(part),45);
}
