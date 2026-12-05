import type {Project} from './core';
import {boards,type BoardId} from './boards';
import {newUI,validateUI,type UIProject} from './uiCore';
import {isKind} from './kinds';
import {validateI2cConfig} from './i2cBus';
import {validateTftDisplays} from './tftDisplays';
import {validateVariables} from './variables';
import {validateScenarios} from './scenarios';
import {validateWebPanel} from './webPanel';
import {validateBlePanel} from './ble';
import {validateMacros} from './macros';
import {validateModules} from './customModules';
import {validateFpgaConfig} from './fpga';
import {validateLinkConfig} from './link';
import {validateModbusConfig} from './modbus';

/** A free-text comment placed on the FBD canvas; it never reaches the firmware. */
export type Note={id:string;text:string;x:number;y:number;w:number};
/** Everything the user edits and undoes as one unit. */
export type EditorDoc={logic:Project;display:UIProject;notes:Note[]};
export const FILE_FORMAT='payalnik-studio';
export const FILE_SCHEMA=3;
export const FILE_EXTENSION='.payalnik';
export const NOTE_LIMIT=500, NOTE_TEXT_LIMIT=2000, NOTE_MIN_W=120, NOTE_MAX_W=800;
export type ProjectFile={format:typeof FILE_FORMAT;schema:typeof FILE_SCHEMA;app:string;savedAt:string;board:BoardId;logic:Project;display:UIProject;notes:Note[]};
export type ParsedProject={doc:EditorDoc;board?:BoardId;schema:1|2|3};

export const emptyDoc=():EditorDoc=>({logic:{version:1,blocks:[],wires:[]},display:newUI(),notes:[]});

export function serializeProject(doc:EditorDoc,board:BoardId,app:string,now=new Date()):string{
 const file:ProjectFile={format:FILE_FORMAT,schema:FILE_SCHEMA,app,savedAt:now.toISOString(),board,logic:doc.logic,display:doc.display,notes:doc.notes};
 return JSON.stringify(file,null,2)+'\n';
}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);

/** One block of a project file (the scheme or a macro). */
const validBlock=(b:unknown):boolean=>isObj(b)&&!(!isKind(b.kind)||typeof b.id!=='string'||!finite(b.x)||!finite(b.y)||b.pins!==undefined&&!(isObj(b.pins)&&Object.values(b.pins).every(Number.isInteger))||b.color!==undefined&&typeof b.color!=='string'||b.device!==undefined&&typeof b.device!=='string'||b.measurement!==undefined&&typeof b.measurement!=='string'||b.screen!==undefined&&!(isObj(b.screen)&&typeof b.screen.text==='string'&&['row','col','width','decimals'].every(k=>Number.isInteger((b.screen as Record<string,unknown>)[k]))))
 &&(b.macro===undefined||typeof b.macro==='string')&&(b.port===undefined||typeof b.port==='string');
const validWire=(w:unknown):boolean=>isObj(w)&&typeof w.source==='string'&&typeof w.target==='string'&&typeof w.port==='string'&&(w.from===undefined||typeof w.from==='string');

export function validateLogic(q:unknown):Project{
 if(!isObj(q)||q.version!==1||!Array.isArray(q.blocks)||!Array.isArray(q.wires))throw Error('Invalid project');
 for(const b of q.blocks)if(!validBlock(b))throw Error('Invalid project');
 for(const w of q.wires)if(!validWire(w))throw Error('Invalid project');
 validateVariables(q.variables);
 if(q.i2c!==undefined)validateI2cConfig(q.i2c);
 validateTftDisplays(q.displays);
 validateScenarios(q.scenarios);
 validateWebPanel(q.web);
 validateBlePanel(q.ble);
 validateLinkConfig(q.link);
 validateModbusConfig(q.modbus);
 validateMacros(q.macros,validBlock,validWire);
 validateModules(q.modules);
 validateFpgaConfig(q.fpga);
 return q as unknown as Project;
}

export function validateNotes(v:unknown):Note[]{
 if(!Array.isArray(v)||v.length>NOTE_LIMIT)throw Error('Invalid notes');
 const ids=new Set<string>();
 for(const n of v){
  if(!isObj(n)||typeof n.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(n.id)||ids.has(n.id)||typeof n.text!=='string'||n.text.length>NOTE_TEXT_LIMIT||!finite(n.x)||!finite(n.y)||!finite(n.w)||n.w<NOTE_MIN_W||n.w>NOTE_MAX_W)throw Error('Invalid notes');
  ids.add(n.id);
 }
 return v as Note[];
}

/**
 * Reads every project format the IDE has written:
 * schema 1 — bare FBD project `{version:1,blocks,wires}`;
 * schema 2 — `{version:2,board,logic,display}` (the former "Зберегти JSON");
 * schema 3 — `.payalnik` file with notes and metadata.
 */
export function parseProject(text:string):ParsedProject{
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{throw Error('Invalid project: not JSON');}
 if(!isObj(raw))throw Error('Invalid project');
 if(raw.format===FILE_FORMAT){
  if(raw.schema!==FILE_SCHEMA)throw Error('Unsupported project schema: '+String(raw.schema));
  if(typeof raw.board!=='string'||!Object.hasOwn(boards,raw.board))throw Error('Invalid project board');
  const display=raw.display as UIProject;validateUI(display);
  return {schema:3,board:raw.board as BoardId,doc:{logic:validateLogic(raw.logic),display,notes:validateNotes(raw.notes??[])}};
 }
 if(raw.version===2){
  if(typeof raw.board!=='string'||!Object.hasOwn(boards,raw.board))throw Error('Invalid project board');
  const display=raw.display as UIProject;validateUI(display);
  return {schema:2,board:raw.board as BoardId,doc:{logic:validateLogic(raw.logic),display,notes:[]}};
 }
 return {schema:1,doc:{logic:validateLogic(raw),display:newUI(),notes:[]}};
}

/** Project name from a file path: no folders, no .payalnik/.json extension. */
export const baseName=(path:string)=>path.split(/[\\/]/).pop()!.replace(/\.(payalnik|json)$/i,'')||'project';
