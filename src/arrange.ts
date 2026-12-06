import {ports,type Kind,type Project} from './core';
import type {Note} from './projectFile';

export const GRID=20;
export const BLOCK_W=150;
export const LAYER_GAP_X=220, ROW_GAP_Y=110;
/** Rendered block height: header plus one 19 px row per input port (see BlockView). */
export const blockHeight=(kind:Kind)=>Math.max(70,34+19*ports(kind).length);
export type Box={id:string;x:number;y:number;w:number;h:number};
export type Positions=Map<string,{x:number;y:number}>;
export type AlignMode='left'|'right'|'top'|'bottom'|'hcenter'|'vcenter';

export const snap=(v:number,g=GRID)=>Math.round(v/g)*g||0;

export function boxesOf(p:Project,notes:Note[],ids:Iterable<string>):Box[]{
 const set=new Set(ids);
 return [...p.blocks.filter(b=>set.has(b.id)).map(b=>({id:b.id,x:b.x,y:b.y,w:BLOCK_W,h:blockHeight(b.kind)})),...notes.filter(n=>set.has(n.id)).map(n=>({id:n.id,x:n.x,y:n.y,w:n.w,h:80}))];
}

export function align(boxes:Box[],mode:AlignMode):Positions{
 const out:Positions=new Map();
 if(boxes.length<2)return out;
 const left=Math.min(...boxes.map(b=>b.x)),right=Math.max(...boxes.map(b=>b.x+b.w));
 const top=Math.min(...boxes.map(b=>b.y)),bottom=Math.max(...boxes.map(b=>b.y+b.h));
 for(const b of boxes){
  const x=mode==='left'?left:mode==='right'?right-b.w:mode==='hcenter'?(left+right)/2-b.w/2:b.x;
  const y=mode==='top'?top:mode==='bottom'?bottom-b.h:mode==='vcenter'?(top+bottom)/2-b.h/2:b.y;
  out.set(b.id,{x,y});
 }
 return out;
}

/** Equal gaps between neighbours along one axis; the outermost two stay in place. */
export function distribute(boxes:Box[],axis:'x'|'y'):Positions{
 const out:Positions=new Map();
 if(boxes.length<3)return out;
 const size=(b:Box)=>axis==='x'?b.w:b.h;
 const sorted=[...boxes].sort((a,b)=>a[axis]-b[axis]);
 const first=sorted[0],last=sorted[sorted.length-1];
 const gap=(last[axis]+size(last)-first[axis]-sorted.reduce((s,b)=>s+size(b),0))/(sorted.length-1);
 let at=first[axis];
 for(const b of sorted){out.set(b.id,axis==='x'?{x:at,y:b.y}:{x:b.x,y:at});at+=size(b)+gap;}
 return out;
}

export function snapAll(boxes:Box[]):Positions{return new Map(boxes.map(b=>[b.id,{x:snap(b.x),y:snap(b.y)}]));}

/**
 * Left-to-right layout of the selected blocks by signal flow: a block's column is the longest
 * wire path reaching it inside the selection; rows keep their current vertical order.
 */
export function layoutByFlow(p:Project,ids:Iterable<string>):Positions{
 const set=new Set(ids);
 const blocks=p.blocks.filter(b=>set.has(b.id));
 const out:Positions=new Map();
 if(!blocks.length)return out;
 const inner=p.wires.filter(w=>set.has(w.source)&&set.has(w.target));
 const layer=new Map(blocks.map(b=>[b.id,0]));
 for(let pass=0;pass<blocks.length;pass++){
  let changed=false;
  for(const w of inner){const next=layer.get(w.source)!+1;if(next>layer.get(w.target)!&&next<blocks.length){layer.set(w.target,next);changed=true;}}
  if(!changed)break;
 }
 const x0=snap(Math.min(...blocks.map(b=>b.x))),y0=snap(Math.min(...blocks.map(b=>b.y)));
 const columns=new Map<number,typeof blocks>();
 for(const b of blocks){const l=layer.get(b.id)!;columns.set(l,[...(columns.get(l)??[]),b]);}
 for(const [l,col] of columns)col.sort((a,b)=>a.y-b.y||a.x-b.x).forEach((b,i)=>out.set(b.id,{x:x0+l*LAYER_GAP_X,y:y0+i*ROW_GAP_Y}));
 return out;
}

export function applyPositions(p:Project,notes:Note[],pos:Positions):{logic:Project;notes:Note[]}{
 if(!pos.size)return {logic:p,notes};
 return {logic:{...p,blocks:p.blocks.map(b=>{const q=pos.get(b.id);return q?{...b,...q}:b;})},notes:notes.map(n=>{const q=pos.get(n.id);return q?{...n,...q}:n;})};
}

/**
 * Top-left corner for a new w×h box near `at` that overlaps no existing box. With `view` (the
 * visible part of the canvas, in flow coordinates) the nearest free grid spot inside it wins, so
 * the new block stays in sight; otherwise, or when the view is full, it tries spots down a column
 * and then in the next columns to the right. Always snapped to the grid.
 */
export function freeSpot(boxes:Box[],at:{x:number;y:number},w=BLOCK_W,h=70,view?:{x:number;y:number;w:number;h:number}):{x:number;y:number}{
 const gap=GRID;
 const hit=(x:number,y:number)=>boxes.some(b=>x<b.x+b.w+gap&&x+w+gap>b.x&&y<b.y+b.h+gap&&y+h+gap>b.y);
 const x0=snap(at.x),y0=snap(at.y);
 if(view&&view.w>=w&&view.h>=h){
  const spots:{x:number;y:number;d:number}[]=[];
  for(let x=snap(view.x)+GRID;x+w<=view.x+view.w;x+=GRID)for(let y=snap(view.y)+GRID;y+h<=view.y+view.h;y+=GRID)spots.push({x,y,d:(x-x0)**2+(y-y0)**2});
  spots.sort((a,b)=>a.d-b.d);
  const s=spots.find(s=>!hit(s.x,s.y));
  if(s)return {x:s.x,y:s.y};
 }
 for(let col=0;col<12;col++)for(let row=0;row<24;row++){const x=x0+col*(w+2*gap),y=y0+row*2*gap;if(!hit(x,y))return {x,y};}
 return {x:x0,y:y0};
}
