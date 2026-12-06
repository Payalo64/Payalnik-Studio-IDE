import {generate,type Kind,type Project} from './core';
import {blockInType,blockOutType,blockPorts,checkMacro} from './macros';
import {validateBoard,type BoardId} from './boards';
import {electricalIssues} from './electrical';
import {localize} from './messages';
import {tr} from './i18n';

export type Issue={level:'error'|'warning';message:string;blockId?:string};
export const shortId=(id:string)=>id.length>8?id.slice(0,7)+'…':id;

/**
 * Collects every problem the user should fix before compiling, instead of stopping at the first
 * exception from `generate`. Each issue points at a block when one is to blame.
 */
export function checkProject(p:Project,board:BoardId,label:(k:Kind)=>string=k=>k):Issue[]{
 const issues:Issue[]=[];
 if(!p.blocks.length)return [{level:'warning',message:tr('Схема порожня: додайте блоки з палітри.')}];
 const byId=new Map(p.blocks.map(b=>[b.id,b]));
 const name=(id:string)=>{const b=byId.get(id);return b?label(b.kind)+' ('+shortId(id)+')':shortId(id);};
 for(const w of p.wires){
  const s=byId.get(w.source),t=byId.get(w.target);
  if(!s||!t){issues.push({level:'error',message:tr('З\'єднання веде до неіснуючого блока: {0}',shortId(s?w.target:w.source)),blockId:s?.id??t?.id});continue;}
  const macros=p.macros??[];
  if(!blockPorts(t,macros).includes(w.port)){issues.push({level:'error',message:tr('{0}: немає входу «{1}»',name(t.id),w.port),blockId:t.id});continue;}
  const out=blockOutType(s,w.from??'out',macros),inp=blockInType(t,w.port,macros)??'bool';
  if(out===null)issues.push({level:'error',message:tr('{0} не має виходу, але з\'єднаний з {1}',name(s.id),name(t.id)),blockId:s.id});
  else if(out!==inp)issues.push({level:'error',message:tr('{0} → {1}: тип {2} не підходить до входу {3}',name(s.id),name(t.id),out.toUpperCase(),inp.toUpperCase()),blockId:t.id});
 }
 for(const b of p.blocks)for(const port of blockPorts(b,p.macros))
  if(!p.wires.some(w=>w.target===b.id&&w.port===port))issues.push({level:'error',message:tr('{0}: вхід «{1}» не під\'єднано',name(b.id),port),blockId:b.id});
 // Macros: each one's own contents, then (inside validateBoard and generate) the expanded scheme.
 for(const m of p.macros??[])for(const message of checkMacro(m,p.macros??[]))issues.push({level:p.blocks.some(b=>b.kind==='macro'&&b.macro===m.id)?'error':'warning',message:tr('Макрос «{0}»: {1}',m.name,localize(message)),blockId:p.blocks.find(b=>b.kind==='macro'&&b.macro===m.id)?.id});
 try{for(const message of validateBoard(p,board))issues.push({level:'warning',message:localize(message)});}
 catch(e){issues.push({level:'error',message:localize(errorText(e)),blockId:blameBlock(p,e)});}
 // Electrical: what the wiring implies (ADC2 with Wi-Fi, 5 V levels, supply current). The HC-SR04 echo
 // divider is already among the board warnings above.
 try{for(const e of electricalIssues(p,board))if(e.code!=='echo5v')issues.push({level:e.level,message:e.message,blockId:e.blockId});}catch{/* the board errors above already explain a broken project */}
 if(!issues.some(i=>i.level==='error')){
  try{generate(p);}catch(e){issues.push({level:'error',message:localize(errorText(e)),blockId:blameBlock(p,e)});}
 }
 return issues;
}

const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
/** Generator messages end with ": <id>" or ": <id>.<port>"; map that back to a block. */
function blameBlock(p:Project,e:unknown):string|undefined{
 const m=/:\s*([A-Za-z][A-Za-z0-9_]*)(?:\.[A-Za-z][A-Za-z0-9_]*)?\s*$/.exec(errorText(e));
 if(m&&p.blocks.some(b=>b.id===m[1]))return m[1];
 // A block inside a macro is <instance>_<inner> after expansion: blame the macro block.
 if(m){const inst=p.blocks.find(b=>b.kind==='macro'&&m[1].startsWith(b.id+'_'));if(inst)return inst.id;}
 const pin=/GPIO:?\s*(\d+)\s*$/.exec(errorText(e));
 return pin?p.blocks.find(b=>b.pin===Number(pin[1]))?.id:undefined;
}
