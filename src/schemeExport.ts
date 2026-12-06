import {jpegPdf} from './wiring';
import {outputType,ports,usesPin,type Kind,type Project} from './core';
import type {Note} from './projectFile';
import {BLOCK_W,blockHeight} from './arrange';
import {isPeripheral,peripheralPins,type PeripheralKind} from './peripherals';

const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const WIRE={bool:'#2f9e44',number:'#e8590c'} as const;
const PORT_Y0=25, PORT_DY=19, NOTE_H=80, MARGIN=24;

function wrap(text:string,width:number):string[]{
 const max=Math.max(8,Math.floor((width-16)/6.6)),lines:string[]=[];
 for(const para of text.split('\n')){
  let line='';
  for(const word of para.split(/\s+/)){
   if(!word)continue;
   if((line+' '+word).trim().length>max&&line){lines.push(line);line=word;}else line=(line+' '+word).trim();
  }
  lines.push(line);
 }
 return lines.slice(0,4);
}

/** Standalone, print-friendly SVG of the FBD scheme (blocks, wires, notes). */
export function schemeToSvg(p:Project,notes:Note[],label:(k:Kind)=>string=k=>k,title=''):string{
 const byId=new Map(p.blocks.map(b=>[b.id,b]));
 const boxes=[...p.blocks.map(b=>({x:b.x,y:b.y,w:BLOCK_W,h:blockHeight(b.kind)})),...notes.map(n=>({x:n.x,y:n.y,w:n.w,h:NOTE_H}))];
 if(!boxes.length)boxes.push({x:0,y:0,w:200,h:80});
 const minX=Math.min(...boxes.map(b=>b.x))-MARGIN,minY=Math.min(...boxes.map(b=>b.y))-MARGIN-(title?32:0);
 const maxX=Math.max(...boxes.map(b=>b.x+b.w))+MARGIN,maxY=Math.max(...boxes.map(b=>b.y+b.h))+MARGIN;
 const w=Math.ceil(maxX-minX),h=Math.ceil(maxY-minY);
 const out:string[]=[`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${w} ${h}" font-family="system-ui, sans-serif">`,
  `<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#ffffff"/>`];
 if(title)out.push(`<text x="${minX+MARGIN}" y="${minY+MARGIN+8}" font-size="16" font-weight="600" fill="#101722">${esc(title)}</text>`);
 for(const wire of p.wires){
  const s=byId.get(wire.source),t=byId.get(wire.target);if(!s||!t)continue;
  const i=Math.max(0,ports(t.kind).indexOf(wire.port));
  const x1=s.x+BLOCK_W,y1=s.y+blockHeight(s.kind)/2,x2=t.x,y2=t.y+PORT_Y0+i*PORT_DY,dx=Math.max(40,Math.abs(x2-x1)/2);
  out.push(`<path d="M${x1} ${y1} C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}" fill="none" stroke="${WIRE[outputType(s.kind)??'bool']}" stroke-width="2"/>`);
 }
 for(const b of p.blocks){
  const bh=blockHeight(b.kind),detail=usesPin(b.kind)?'GPIO '+b.pin:b.kind==='constant'?String(b.value):b.kind==='number'?String(b.number??0):isPeripheral(b.kind)?peripheralPins(b as typeof b&{kind:PeripheralKind}).map(x=>x.role.label+' '+x.pin).join(' '):b.variable??'';
  out.push(`<g><rect x="${b.x}" y="${b.y}" width="${BLOCK_W}" height="${bh}" rx="6" fill="#eef6f8" stroke="#2b6f80"/>`,
   `<text x="${b.x+10}" y="${b.y+18}" font-size="12" font-weight="600" fill="#101722">${esc(label(b.kind))}</text>`);
  if(detail)out.push(`<text x="${b.x+BLOCK_W-10}" y="${b.y+18}" font-size="10" text-anchor="end" fill="#4a5a6c">${esc(detail)}</text>`);
  ports(b.kind).forEach((port,i)=>out.push(`<circle cx="${b.x}" cy="${b.y+PORT_Y0+i*PORT_DY}" r="3.5" fill="#2b6f80"/>`,`<text x="${b.x+8}" y="${b.y+PORT_Y0+i*PORT_DY+4}" font-size="10" fill="#4a5a6c">${esc(port)}</text>`));
  if(outputType(b.kind)!==null)out.push(`<circle cx="${b.x+BLOCK_W}" cy="${b.y+bh/2}" r="3.5" fill="#2b6f80"/>`);
  out.push('</g>');
 }
 for(const n of notes){
  out.push(`<g><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${NOTE_H}" rx="6" fill="#fff4c2" stroke="#d4a72c"/>`);
  wrap(n.text,n.w).forEach((line,i)=>out.push(`<text x="${n.x+8}" y="${n.y+20+i*16}" font-size="12" fill="#5c4400">${esc(line)}</text>`));
  out.push('</g>');
 }
 out.push('</svg>');
 return out.join('\n');
}

/** The scheme as a one-page PDF: landscape A4 when it is wider than tall, on white (JPEG has no transparency). */
export async function svgToPdf(svg:string):Promise<Blob>{
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 try{
  const img=new Image();
  await new Promise<void>((ok,fail)=>{img.onload=()=>ok();img.onerror=()=>fail(Error('SVG render failed'));img.src=url;});
  const scale=2,canvas=document.createElement('canvas');
  canvas.width=Math.ceil(img.width*scale);canvas.height=Math.ceil(img.height*scale);
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(scale,scale);ctx.drawImage(img,0,0);
  const jpeg=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.92).split(',')[1]),c=>c.charCodeAt(0));
  return new Blob([jpegPdf(jpeg,canvas.width,canvas.height,img.width,img.height,img.width>img.height).buffer as ArrayBuffer],{type:'application/pdf'});
 }finally{URL.revokeObjectURL(url);}
}
/** Rasterises an SVG string in the browser (no extra dependencies). */
export async function svgToPng(svg:string,scale=2):Promise<Blob>{
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 try{
  const img=new Image();
  await new Promise<void>((ok,fail)=>{img.onload=()=>ok();img.onerror=()=>fail(Error('SVG render failed'));img.src=url;});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(img.width*scale);canvas.height=Math.ceil(img.height*scale);
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
  ctx.scale(scale,scale);ctx.drawImage(img,0,0);
  return await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('PNG encode failed')),'image/png'));
 }finally{URL.revokeObjectURL(url);}
}
