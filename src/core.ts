export type Kind = 'input'|'output'|'constant'|'not'|'and';
export type Block = {id:string; kind:Kind; pin:number; value:boolean; x:number; y:number};
export type Wire = {source:string; target:string; port:string};
export type Project = {version:1; blocks:Block[]; wires:Wire[]};
export const ports=(kind:Kind):string[]=>kind==='and'?['a','b']:kind==='not'||kind==='output'?['a']:[];
export const empty=():Project=>({version:1,blocks:[],wires:[]});
export function generate(p:Project):string {
 if(p.version!==1||!Array.isArray(p.blocks)||!Array.isArray(p.wires)) throw Error('Invalid project');
 const map=new Map<string,Block>(), pins=new Set<number>();
 for(const b of p.blocks){
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(b.id)||map.has(b.id)||!['input','output','constant','not','and'].includes(b.kind)||typeof b.value!=='boolean'||!Number.isFinite(b.x)||!Number.isFinite(b.y)) throw Error('Invalid block');
  map.set(b.id,b);
  if(b.kind==='input'||b.kind==='output'){
   if(!Number.isInteger(b.pin)||b.pin<0||b.pin>48||pins.has(b.pin)) throw Error('Invalid or duplicate GPIO: '+b.pin);
   pins.add(b.pin);
  }
 }
 const incoming=new Map<string,string>();
 for(const w of p.wires){
  const s=map.get(w.source),t=map.get(w.target),key=w.target+':'+w.port;
  if(!s||!t||s.kind==='output'||!ports(t.kind).includes(w.port)||incoming.has(key)) throw Error('Invalid or duplicate connection');
  incoming.set(key,w.source);
 }
 const order:Block[]=[], visiting=new Set<string>(),done=new Set<string>();
 function visit(b:Block){
  if(visiting.has(b.id))throw Error('Cycle detected');
  if(done.has(b.id))return;
  visiting.add(b.id);
  for(const port of ports(b.kind)){const id=incoming.get(b.id+':'+port);if(!id)throw Error('Missing input: '+b.id+'.'+port);visit(map.get(id)!);}
  visiting.delete(b.id);done.add(b.id);order.push(b);
 }
 for(const b of p.blocks)visit(b);
 const arg=(b:Block,port:string)=>'v_'+incoming.get(b.id+':'+port);
 const setup=p.blocks.filter(b=>b.kind==='input'||b.kind==='output').map(b=>'  pinMode('+b.pin+', '+(b.kind==='input'?'INPUT':'OUTPUT')+');');
 const body=order.map(b=>{const v='  bool v_'+b.id+' = ';switch(b.kind){
 case 'input':return v+'digitalRead('+b.pin+') == HIGH;';
 case 'constant':return v+String(b.value)+';';
 case 'not':return v+'!'+arg(b,'a')+';';
 case 'and':return v+arg(b,'a')+' && '+arg(b,'b')+';';
 case 'output':return '  digitalWrite('+b.pin+', '+arg(b,'a')+' ? HIGH : LOW);';
 }});
 return ['#include <Arduino.h>','void setup() {',...setup,'}','void loop() {',...body,'}',''].join('\n');
}
