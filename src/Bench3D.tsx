import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {benchBoxes,boardViewSvg,type BoardViewModel} from './boardView';
import {tr} from './i18n';

/** Raised parts sit this far above the mat, px; the drawing (board, wires, modules) lies on top. */
const LIFT=8;
type Rect={x:number;y:number;w:number;h:number};
/** A box from z0 to z0+d made of CSS faces; `top` draws its lid (none: the drawing is the lid). */
function Box({r,z0,d,side,top,label}:{r:Rect;z0:number;d:number;side:string;top?:string;label?:ReactNode}){
 const face=(style:CSSProperties)=><div className="bench-face" style={{background:side,...style}}/>;
 return <div className="bench-box" style={{left:r.x,top:r.y,width:r.w,height:r.h,transform:'translateZ('+z0+'px)'}}>
  {face({left:0,top:0,width:r.w,height:d,transformOrigin:'top',transform:'rotateX(90deg)'})}
  {face({left:0,top:r.h,width:r.w,height:d,transformOrigin:'top',transform:'rotateX(90deg)'})}
  {face({left:0,top:0,width:d,height:r.h,transformOrigin:'left',transform:'rotateY(-90deg)'})}
  {face({left:r.w,top:0,width:d,height:r.h,transformOrigin:'left',transform:'rotateY(-90deg)'})}
  {top&&<div className="bench-face bench-lid" style={{left:0,top:0,width:r.w,height:r.h,background:top,transform:'translateZ('+d+'px)'}}>{label}</div>}
 </div>;
}

/**
 * The board view as a bench seen at an angle: the drawing lies on a raised board, the chip, USB
 * socket and header pins stand up from it, module bodies have sides. Drag to turn, wheel to zoom;
 * wires stay clickable. CSS 3D only — no WebGL, nothing to download.
 */
export function Bench3D({vm,selected,onPick}:{vm:BoardViewModel;selected:number;onPick:(e:{target:EventTarget})=>void}){
 const b=useMemo(()=>benchBoxes(vm),[vm]);
 const svg=useMemo(()=>boardViewSvg(vm,selected,false),[vm,selected]);
 const [view,setView]=useState({x:52,z:-18,zoom:0});
 const drag=useRef<{x:number;y:number;vx:number;vz:number}|null>(null);
 const fit=view.zoom||Math.min(1,900/b.width,560/b.height);
 // The wheel zooms the bench and must not scroll the page too: React's wheel listener is passive.
 const host=useRef<HTMLDivElement>(null),fitRef=useRef(fit);fitRef.current=fit;
 useEffect(()=>{const el=host.current;if(!el)return;
  const wheel=(e:WheelEvent)=>{e.preventDefault();setView(v=>({...v,zoom:Math.max(0.3,Math.min(2.5,(v.zoom||fitRef.current)*(e.deltaY<0?1.1:0.9)))}));};
  el.addEventListener('wheel',wheel,{passive:false});return ()=>el.removeEventListener('wheel',wheel);},[]);
 return <div className="bench" ref={host} onPointerDown={e=>{if((e.target as Element).closest('[data-wire]'))return;drag.current={x:e.clientX,y:e.clientY,vx:view.x,vz:view.z};(e.currentTarget as Element).setPointerCapture(e.pointerId);}}
  onPointerMove={e=>{const d=drag.current;if(d)setView(v=>({...v,x:Math.max(0,Math.min(75,d.vx-(e.clientY-d.y)*0.3)),z:d.vz+(e.clientX-d.x)*0.4}));}}
  onPointerUp={()=>{drag.current=null;}}>
  <div className="bench-tools">
   <button onClick={()=>setView({x:0,z:0,zoom:0})}>{tr('Згори')}</button>
   <button onClick={()=>setView({x:52,z:-18,zoom:0})}>3D</button>
   <span>{tr('Тягніть мишею, щоб повернути; коліщатко — масштаб.')}</span>
  </div>
  <div className="bench-scene" style={{width:b.width,height:b.height,transform:'translate(-50%,-50%) scale('+fit+') rotateX('+view.x+'deg) rotateZ('+view.z+'deg)'}}>
   <div className="bench-mat"/>
   <Box r={b.board} z0={0} d={LIFT} side={b.pcb}/>
   {b.modules.map((m,i)=><Box key={i} r={m} z0={0} d={LIFT} side={m.color}/>)}
   <div className="bench-drawing" style={{transform:'translateZ('+LIFT+'px)'}} onClick={onPick} dangerouslySetInnerHTML={{__html:svg}}/>
   {/* The display lies flush in the drawing; a module can, a chip or a DIP stands up from the board. */}
   {b.chip.kind!=='display'&&<Box r={b.chip} z0={LIFT} d={b.chip.kind==='qfn'?3:b.chip.kind==='dip'?7:9} side={b.chip.kind==='shield'?'#868e96':'#0b0d10'} top={b.chip.kind==='shield'?'#c8ccd2':'#16181c'}
    label={<span className="bench-chip" style={{color:b.chip.kind==='shield'?'#343a40':'#ced4da'}}>{b.chip.label}</span>}/>}
   {b.usb&&<Box r={b.usb} z0={LIFT} d={b.usb.h>30?22:7} side="#adb5bd" top="#ced4da"/>}
   {b.pins.map((p,i)=><Box key={i} r={{x:p.x-6,y:p.y-6,w:12,h:12}} z0={LIFT} d={5} side="#c99a1e" top="rgba(242,201,76,.35)"/>)}
  </div>
 </div>;
}
