import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

const IN = 750, OUT = 490;
const now = () => Number(document.timeline.currentTime ?? performance.now());
const clamp = (n:number) => Math.max(0, Math.min(1,n));
const ease = "cubic-bezier(.19,.78,.2,1)";
const move = (x:number,y:number) => `translate3d(${x}px,${y}px,0)`;

function makeTracks(page:HTMLElement, focus:HTMLElement, id:string) {
  const tracks:Animation[]=[];
  const cards=Array.from(focus.querySelectorAll<HTMLElement>(".server-story-module-list li"));
  const selected=cards.findIndex(card=>card.dataset.service===id);
  const chosen=cards[selected];
  const source=chosen?.querySelector("strong");
  const copy=page.querySelector<HTMLElement>(".server-story-service-page-copy")!;
  const title=copy.querySelector("h2")!;
  const start=source?.getBoundingClientRect();
  const end=title.getBoundingClientRect();
  const ratio=source ? parseFloat(getComputedStyle(source).fontSize)/parseFloat(getComputedStyle(title).fontSize) : 1;
  const dx=start ? start.x-end.x : 0;
  const dy=start ? start.y-end.y : 0;

  // Every effect spans the same interval. Delay and hold are encoded as
  // offsets so cancelling mid-flight can retrace the exact pose on screen.
  function tween(el:Element|null, name:string, a:number, b:number, from:Keyframe, to:Keyframe, curve=ease) {
    if(!el)return;
    const keys:Keyframe[]=[];
    if(a>0)keys.push({...from,offset:0});
    keys.push({...from,offset:a/IN,easing:curve},{...to,offset:b/IN});
    if(b<IN)keys.push({...to,offset:1});
    const animation=new Animation(new KeyframeEffect(el,keys,{duration:IN,fill:"both"}),document.timeline);
    animation.id="service/"+name;
    tracks.push(animation);
  }
  const show=(el:Element|null, name:string, a:number, b:number, x=0, y=15)=>
    tween(el,name,a,b,{opacity:0,transform:move(x,y)},{opacity:1,transform:"none"});
  const hide=(el:Element|null,name:string,a:number,b:number)=>
    tween(el,name,a,b,{opacity:1},{opacity:0},"cubic-bezier(.4,0,.64,1)");

  // Peel the labels away from the socket, leaving the selected name in place
  // until the larger heading has picked it up. Keep the card boxes fixed.
  cards.forEach((card,i)=>{
    const side=i===0||i===4?-1:1;
    const delay=card===chosen ? 0 : Math.abs(i-selected)*14;
    tween(card,"card-"+i,delay,delay+168,{opacity:1,transform:"none"},
      {opacity:0,transform:move(side*23,i===2?0:i<2?-9:9)},"cubic-bezier(.4,0,.55,1)");
  });
  if(source)hide(source,"origin",12,64);
  const header=focus.querySelector(".server-story-focus-heading");
  tween(header,"chapter",0,178,{opacity:1,transform:"none"},{opacity:0,transform:move(-25,0)});
  focus.querySelectorAll("[data-route]").forEach((route,i)=>{
    const dt=route.getAttribute("data-route")===id ? 42:0;
    tween(route.querySelector("path"),"trace-"+i,dt,dt+165,{strokeDashoffset:"0"},{strokeDashoffset:"-1"});
    hide(route,"route-"+i,dt+35,dt+170);
  });
  // Start from the actual typeset name, not the card's bounding rectangle.
  // The resting h2 is the same text node throughout both directions.
  tween(title,"title",44,528,
    {transform:move(dx,dy)+" scale("+ratio+")"},{transform:"none"},"cubic-bezier(.32,.045,.13,1)");
  tween(title,"ink",12,64,{opacity:0},{opacity:1},"linear");
  const paper=title.querySelector("i");
  tween(paper,"paper",381,522,{opacity:1},{opacity:0});
  show(page.querySelector(".server-story-service-back"),"back",115,411,-12,0);
  show(copy.querySelector(":scope > span"),"category",190,461,0,12);
  show(copy.querySelector("p"),"summary",356,659,0,18);
  page.querySelectorAll<HTMLElement>("[data-service-detail]").forEach((row,i)=>{
    const a=310+i*65;
    tween(row,"rule-"+i,a,a+240,{opacity:0,transform:move(21,0)},{opacity:1,transform:"none"});
    show(row.querySelector("dt"),"label-"+i,a,a+213,0,10);
    show(row.querySelector("dd"),"value-"+i,a+44,a+309,0,14);
  });
  show(page.querySelector(".service-legend"),"legend",490,750,0,11);
  return tracks;
}

type Props={id:string;closing:boolean;onClosed:()=>void;children:ReactNode};
export function ServicePassage({id,closing,onClosed,children}:Props){
  const ref=useRef<HTMLElement>(null);
  const driver=useRef<null|{leave:()=>void}>(null);
  const reduced=useReducedMotion();
  const complete=useRef(onClosed);
  useLayoutEffect(()=>{complete.current=onClosed});
  useLayoutEffect(()=>{
    const page=ref.current!;
    const focus=page.parentElement?.querySelector<HTMLElement>(".server-story-focus-copy");
    if(!focus||reduced)return;
    const manual=false;
    const opened=now();
    let backwards=false, turn=1, dead=false;
    let tracks=makeTracks(page,focus,id);
    const finish=()=>{if(!dead)complete.current()};
    function leave(){
      if(backwards||dead)return;
      const pivot=now();
      backwards=true;
      if(manual)return;
      turn=clamp((pivot-opened)/IN);
      if(!turn){finish();return}
      // Re-measure at rest in case the viewport or language has changed.
      if(turn===1){
        tracks.forEach(t=>t.cancel());
        tracks=makeTracks(page,focus!,id);
      }
      for(const track of tracks){
        track.effect!.updateTiming({direction:"reverse",duration:OUT});
        track.startTime=pivot-(1-turn)*OUT;
      }
      tracks[0].onfinish=finish;
    }
    driver.current={leave};
    if(!manual)for(const track of tracks)track.startTime=opened;
    return ()=>{
      dead=true;
      driver.current=null;
      tracks.forEach(t=>{t.onfinish=null;t.cancel()});
    };
  },[id,reduced]);
  useLayoutEffect(()=>{
    if(!closing)return;
    if(driver.current)driver.current.leave();
    else complete.current();
  },[closing,reduced]);
  return <article ref={ref} className="server-story-service-page" data-service-id={id} data-departing={closing}>{children}</article>;
}
