import { flightParts } from "../assets/flightParts";

// The image tracks share a clock that starts at decode, independently of
// the heading's click clock. The outgoing model is still fully mounted.
export const ASSEMBLE_MS=650;
export const RELEASE_MS=410;
export const CLEAR_MS=442;

export function exchangeTracks(host:HTMLElement, side:number) {
  const chapter=host.closest(".server-story-stage")?.querySelector<HTMLElement>(".server-story-focus-copy");
  const previous=chapter?.querySelector<HTMLElement>(".server-story-focus-visual");
  const tracks:Animation[]=[];
  if(!previous || !chapter)return tracks;
  function effect(el:Element, name:string, keys:Keyframe[]) {
    const track=new Animation(new KeyframeEffect(el,keys,{duration:ASSEMBLE_MS,fill:"both"}),document.timeline);
    track.id="service/"+name;
    tracks.push(track);
  }
  // Let the arriving parts cover the centre before the old silhouette
  // clears it. Hold at both ends so reversing can't reveal an empty frame.
  const blend="cubic-bezier(.38,0,.54,1)";
  effect(host,"incoming",[
    {opacity:0,offset:0},{opacity:0,offset:36/ASSEMBLE_MS,easing:blend},
    {opacity:1,offset:314/ASSEMBLE_MS},{opacity:1,offset:1},
  ]);
  effect(previous,"outgoing",[
    {opacity:1,offset:0},{opacity:1,offset:111/ASSEMBLE_MS,easing:blend},
    {opacity:0,offset:CLEAR_MS/ASSEMBLE_MS},{opacity:0,offset:1},
  ]);
  const parts=flightParts[chapter.dataset.part??""]??[];
  const scale=Math.min(side,previous.clientHeight);
  previous.querySelectorAll("[data-piece]").forEach((el,i)=>{
    const path=parts[i]?.path;
    if(!path)return;
    const distance=scale*(.115+path[2]*.003);
    // Translate composes with the original transform without changing
    // the alignment of the motor surfaces or restarting their animation.
    const away=`${path[0]*distance}px ${path[1]*distance}px`;
    effect(el.closest("[data-mount]") ?? el,"drift-"+i,[
      {translate:"0px 0px",offset:0,easing:"cubic-bezier(.38,0,.65,1)"},
      {translate:away,offset:CLEAR_MS/ASSEMBLE_MS},{translate:away,offset:1},
    ]);
  });
  return tracks;
}
