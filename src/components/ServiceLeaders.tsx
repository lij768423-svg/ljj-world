import { useLayoutEffect, useRef } from "react";
import { masks } from "../lib/detailMasks";
import { area } from "../lib/flightLayout";

// Measure the rendered alpha at the same height as each text column. Stay
// outside the material boundary, including in the gap between both cards.
export function ServiceLeaders({id}:{id:string}) {
  const svg=useRef<SVGSVGElement>(null);
  useLayoutEffect(()=>{
    const node=svg.current;
    const article=node?.parentElement;
    const model=article?.querySelector<HTMLElement>(".service-model");
    const copy=article?.querySelector<HTMLElement>(".server-story-service-page-copy");
    const specs=article?.querySelector<HTMLElement>(".server-story-service-details");
    const mask=masks[id];
    if(!article||!node||!model||!copy||!specs||!mask)return;
    const fit=()=>{
      if(!node.isConnected)return;
      const box=node.getBoundingClientRect();
      const rect=model.getBoundingClientRect();
      const {side,x,y}=area("detail-"+id,model.clientWidth,model.clientHeight);
      const originX=rect.left-box.left+x,originY=rect.top-box.top+y;
      if(!side)return;
      const snap=(v:number)=>Math.round(v-.5)+.5;
      [copy,specs].forEach((col,index)=>{
        const group=node.children[index] as SVGGElement;
        const left=index===0,sign=left?1:-1;
        const py=snap(col.getBoundingClientRect().top-box.top+(left?9:0));
        const px=snap(col.offsetLeft+(left?col.offsetWidth:0)-sign*6);
        const row=Math.floor((py-originY)/side*100);
        const values=left?mask.l:mask.r;
        const samples=values.slice(Math.max(0,row-1),Math.max(0,row+2)).filter(n=>n>=0);
        if(!samples.length || row<0 || row>=100){group.style.display="none";return}
        const edge=left?Math.min(...samples):Math.max(...samples);
        const tip=snap(originX+side*edge/1000-sign*11);
        group.style.display=(tip-px)*sign>=23?"":"none";
        group.setAttribute("transform","translate("+px+" "+py+")");
        group.children[0].setAttribute("d","M"+(tip-px)+" 0 H0");
        group.children[1].setAttribute("cx",String(tip-px));
        group.children[2].setAttribute("cx",String(tip-px));
      });
    };
    const observer=new ResizeObserver(fit);
    [article,copy,specs,model].forEach(el=>observer.observe(el));
    fit();
    void document.fonts.ready.then(fit);
    return ()=>observer.disconnect();
  },[id]);
  return <svg ref={svg} aria-hidden="true" className="service-leaders">
    {[0,1].map(n=><g key={n}>
      <path pathLength={1} />
      <circle r="4" /><circle r="1.55" />
      <rect x="-2.5" y="-2.5" width="5" height="5" />
    </g>)}
  </svg>;
}
