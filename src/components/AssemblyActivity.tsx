import type { CSSProperties, ReactNode } from "react";
import type { FlightPiece } from "../assets/flightParts";
import "./AssemblyActivity.css";

// Landmarks on the orthographic camera gate, measured on a 500-unit proof.
// Each detail lives on its own moving plate, never on the page or a connector.
const pct = (n: number) => n * .2 + "%";
const rect = (x: number, y: number, w: number, h: number): CSSProperties => ({
  left: pct(x), top: pct(y), width: pct(w), height: pct(h),
});
function light(x: number, y: number, w: number, h: number, delay = 0, angle = 0, mode = "link") {
  return <i className={"activity-light " + mode} style={{
    ...rect(x - w / 2, y - h / 2, w, h), rotate: angle + "deg", animationDelay: delay + "s"
  }} />;
}
function bank(x: number, y: number, dx: number, dy: number, count: number, delay = 0, w = 3, h = 5, vertical = false) {
  const angle = vertical ? 0 : Math.atan2(dy, dx) * 180 / Math.PI;
  return Array.from({length: count}, (_, i) =>
    <span key={i}>{light(x + i * dx, y + i * dy, w, h, delay + i * .11, angle, "step")}</span>);
}
// One short reflection moving along an existing trace. Limit the SVG paint area
// to the trace itself, especially on Retina screens.
function trace(points: [number, number][], duration: number, delay = 0, width = 2.6, length = .105, color = "#fff6d5") {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs) - 5, y = Math.min(...ys) - 5;
  const w = Math.max(...xs) - x + 5, h = Math.max(...ys) - y + 5;
  return <svg className="activity-trace" style={rect(x, y, w, h)} viewBox={[x, y, w, h].join(" ")}
    preserveAspectRatio="none" focusable="false">
    <polyline stroke={color} points={points.join(" ")} pathLength={1} strokeWidth={width} strokeDasharray={length+" 1.5"}
      style={{animationDuration: duration + "s", animationDelay: delay + "s"}} />
  </svg>;
}
// Rotate just the original blades inside the lens. Undo the elliptical projection
// in the clipping frame and reapply it outside the rotating surface.
function iris(piece: FlightPiece, cx: number, cy: number, rx: number, ry: number, angle: number) {
  const [l,t,w,h] = piece.box.map(n => n * 500 / 2448);
  const position = rect(cx-rx, cy-ry, 2*rx, 2*ry);
  const surface = {
    width: w*50/rx+"%", height: h*50/ry+"%",
    left: (l-cx+rx)*50/rx+"%", top: (t-cy+ry)*50/ry+"%",
    backgroundImage: "url("+piece.src+")", transformOrigin: (cx-l)*100/w+"% "+(cy-t)*100/h+"%",
    transform: "rotate("+(-angle)+"deg)"
  };
  return <div className="activity-lens" style={{...position,rotate:angle+"deg"}}>
    <div className="activity-aperture"><div style={surface} /></div>
  </div>;
}
function detail(key: string, i: number, piece: FlightPiece): ReactNode {
  switch(key) {
    case "hardware":
      if (i===1) return light(220.9,74.1,19.3,3.5,0,0,"power");
      if (i===3) return trace([[143.2,293],[284.5,293]],3.7,0,2.1,.18,"#df2939");
      break;
    case "network":
      if (i===1) return <>
        {light(119.3,238.6,7.6,3.3,0,26)}
        {light(167,262.1,7.2,3,.45,26,"reply")}
        {light(198.6,278.3,7.7,3.2,1.23,26)}
        {light(246.1,302.1,7.1,3,1.58,26,"reply")}
      </>;
      break;
    case "data": {
      const row = [0,4,8].indexOf(i);
      if (row>=0) return bank(109.4+row*36.35,236.8+row*96.1,3.13,-1.25,8,row*.55,2,3.2);
      break;
    }
    case "docker":
      if (i===2) return bank(197,407,4.2,1.65,3,0,2.3,10);
      if (i===4) return bank(266,289,4.2,1.65,3,.63,2.3,10);
      if (i===5) return bank(336,163.6,4.2,1.65,3,1.26,2.3,10);
      break;
    case "detail-cpu":
      if (i===1) return light(152.8,161.3,10,2,0,0,"power");
      if (i>=2) return light(305.7+(i-2)*31.4,319.3,21,3,(i-2)*.23,0,"step");
      break;
    case "detail-nvme":
      return bank(44.8,157.6+i*119.4,5.48,0,6,i*.58,2.8,5.5);
    case "detail-tailscale":
      if (i===0) return <>
        {trace([[108,250],[147.1,313.2]],3.6,0,3.3,.19)}
        {trace([[244,338.6],[351.6,297.9]],3.6,.97,3.3,.19)}
        {trace([[339.2,257.5],[301.5,250.7]],3.6,1.89,3.2,.28)}
      </>;
      break;
    case "detail-cloudflare":
      if (i===4) return <>
        {light(449.8,321.6,6.1,9,0,26,"power")}
        {light(442.1,346.9,4.3,6.4,.28,26,"step")}
        {light(465.7,314.5,4.1,6.3,.57,26,"step")}
        {light(457.3,338.6,4.1,6.3,.84,26,"step")}
      </>;
      break;
    case "detail-caddy":
      if (i===2) return <>
        {trace([[239,252.7],[207,256.4],[174,262.3],[154,268],[140,274],[127.5,284.9]],3.8,0,3.6,.155)}
        {trace([[339.2,291.4],[357.3,315.5],[369.9,335.3],[376.6,352.6],[378.3,365.4],[376.5,377.7]],3.8,1.9,3.6,.155)}
      </>;
      break;
    case "detail-uptime-kuma":
      if (i===3) return trace([[110,249],[124,251],[133,242],[144,253],[157,255],[161.5,267.4],
        [171,205],[181.9,295],[189,260.7],[205,263],[215,250.1],[223,264.6],[247,268.1],[253.2,286.2],
        [264.5,209.7],[277.7,314],[287,273.7],[301,276.1],[311,264.2],[324,278.5],[335.2,276.9]],3.35,0,2.85,.068);
      break;
    case "detail-network-probe":
      if (i===3) return <>
        {trace([[278,145.1],[414.1,196.2]],3.4,0,2.5,.15,"#eb3535")}
        {trace([[237.5,211.1],[319.1,241.7]],3.4,.7,2.5,.2,"#eb3535")}
        {trace([[201,274.3],[221.9,282.3]],3.4,1.4,2.5,.34,"#eb3535")}
      </>;
      break;
    case "detail-homepage":
      if (i===2) return trace([[246,200],[256,196.9],[265.3,202.2],[278.3,191.7],[281.4,211.9],
        [291.2,209.5],[305.9,187.6],[306,215],[311.9,220.4],[325,211.6],[339.4,190.1],
        [337.4,205.1],[345.6,199.4],[350.5,225.1],[356.1,228.9],[364.9,225.1],[373.1,229.7],[386.6,220]],4.2,.1,1.6,.079);
      break;
    case "detail-restic":
      if (i===1) return bank(133.8,199.7,12.45,3.22,7,.08,6.2,15,true);
      if (i===2) return bank(125.9,271.7,12.45,3.22,7,.45,6.2,15,true);
      if (i===3) return bank(117.8,343.6,12.45,3.22,7,.82,6.2,15,true);
      break;
    case "detail-minio":
      if (i===2) return <>
        {bank(231.3,222.9,5.19,1.08,8,0,2.3,6)}
        {bank(119.9,250,5.2,1.1,8,.87,2.3,6)}
      </>;
      break;
    case "detail-qwen4":
      if (i===4) return light(416.3,289,3.6,10.7,0,0,"cursor");
      if (i===3) return light(105.9,176.4,3,41.2,1.15,0,"cursor");
      break;
    case "detail-agent-console":
      if (i===2) return bank(277.85,190.13,7.1,1.99,9,0,5.2,4.8);
      break;
    case "detail-cli-proxy-api":
      if (i===1) return <>
        {light(132.5,204.3,14.5,16.7,0,-16,"typing")}
        {light(156.9,209.1,14.5,16.7,.22,-16,"typing")}
        {light(180,214.4,14.5,16.7,.44,-16,"typing")}
      </>;
      break;
    case "detail-sub2api":
      if (i===0) return <>
        {trace([[133,191],[157,209]],3.8,0,2.9,.35)}
        {trace([[220.9,162.7],[220.9,172]],3.8,.57,3.3,.5)}
        {trace([[313,191.5],[297,204]],3.8,1.14,3,.4)}
        {trace([[354.1,254],[329,255.7]],3.8,1.71,3,.4)}
      </>;
      if (i===2) return light(178.4,408.3,4.4,10.2,2.37,0,"link");
      break;
    case "detail-vaultwarden":
      if (i===1) return light(337.6,300.9,2.9,12.3,0,0,"cursor");
      if (i===2) return light(203.3,191.7,14.8,7,0,0,"power");
      break;
    case "detail-comfyui":
      if (i===2) return iris(piece,222.7,247.4,42,43.5,9);
      break;
    case "detail-immich":
      if (i===4) return iris(piece,155.7,341.4,39.2,44.2,-26);
      break;
  }
  return null;
}

// Use the actual moving piece for mechanical actions. Its parent owns only the
// flight transform so reversing mid-action cannot snap it back to its rest pose.
const travel: Record<string, Record<number, string>> = {
  "detail-hindsight": {3:"scanner"},
  "detail-agent-console": {4:"receipt"},
  "detail-memos": {3:"pencil"},
  "detail-wechat-archive": {4:"ribbon"},
  "detail-stirling": {3:"sheet-left",4:"sheet-right"},
};

export function activityPlate(key: string, index: number, piece: FlightPiece) {
  const image = <img key={piece.name} data-piece={piece.name} src={piece.src}
    alt="" draggable={false} decoding="async" fetchPriority="high" />;
  const move = travel[key]?.[index];
  const marks = detail(key, index, piece);
  const needle = piece.needle;
  if (!move && !marks && !needle) return image;
  const [l,t,w,h] = piece.box;
  const side = key.startsWith("detail-") ? 2448 : 2560;
  const [x,y,nw,nh] = needle?.box ?? [0,0,0,0];
  return <div key={piece.name} data-mount="">
    <div data-idle={move ?? (needle ? "gauge" : "signal")}>
      {image}
      {needle && <img data-needle="" src={needle.src} alt="" draggable={false} decoding="async" style={{
        left:(x-l)*100/w+"%",top:(y-t)*100/h+"%",width:nw*100/w+"%",height:nh*100/h+"%",
        transformOrigin:needle.origin.join("% ")+"%"
      }}/>}
      {marks && <div className="activity-field" style={{
        left:-l*100/w+"%",top:-t*100/h+"%",width:side*100/w+"%",height:side*100/h+"%"
      }}>{marks}</div>}
    </div>
  </div>;
}

export function observeActivity(plane: HTMLElement) {
  if (!plane.querySelector("[data-idle]")) return;
  let onScreen = true;
  const sync = () => plane.toggleAttribute("data-sleep", document.hidden || !onScreen);
  const viewport = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry])=>{
    onScreen = entry.isIntersecting;
    sync();
  });
  sync();
  viewport?.observe(plane);
  document.addEventListener("visibilitychange",sync);
  return () => {
    viewport?.disconnect();
    document.removeEventListener("visibilitychange",sync);
    plane.removeAttribute("data-sleep");
  };
}
