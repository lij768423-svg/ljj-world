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
