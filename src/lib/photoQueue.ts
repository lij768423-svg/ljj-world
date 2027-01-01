// Downloads for the two desk galleries, shared so that they take turns on a slow line.
//
// Asked for all at once, eleven photos share the line and all arrive at the end. Two at a time, the first is there in a
// fraction of that and the rest follow one after the other. The first download tells the two cases apart: when it is
// quick, the remaining photos are all asked for together.
const QUICK_MS = 350;
const AT_A_TIME = 2;
// A download that hangs keeps its place in line for this long, then the next one starts beside it.
const HANGS_MS = 6000;

type Job = { source: string; order: number; done: (image: HTMLImageElement | null) => void; cancelled: boolean };

const waiting: Job[] = [];
let running = 0;
let quick = false;

function pump() {
  while (waiting.length && (quick || running < AT_A_TIME)) {
    waiting.sort((a, b) => a.order - b.order);
    const job = waiting.shift()!;
    if (!job.cancelled) start(job);
  }
}

function start(job: Job) {
  const startedAt = performance.now();
  let holdsPlace = true;
  const leave = () => {
    if (!holdsPlace) return;
    holdsPlace = false;
    running -= 1;
    pump();
  };
  running += 1;
  const hanging = window.setTimeout(leave, HANGS_MS);
  const image = new Image();
  image.decoding = "async";
  const settle = (result: HTMLImageElement | null) => {
    window.clearTimeout(hanging);
    if (result && performance.now() - startedAt < QUICK_MS) quick = true;
    if (!job.cancelled) job.done(result);
    leave();
  };
  image.onload = () => settle(image);
  image.onerror = () => settle(null);
  image.src = job.source;
}

/** Asks for a photo; lower `order` goes first. `done` gets null when it cannot be loaded. Returns a cancel function. */
export function queuePhoto(source: string, order: number, done: Job["done"]) {
  const job: Job = { source, order, done, cancelled: false };
  waiting.push(job);
  // Galleries queue all their photos in one go; start once the order is complete.
  queueMicrotask(pump);
  return () => { job.cancelled = true; };
}
