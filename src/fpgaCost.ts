import type {Kind,Project} from './core';
import {expandMacros} from './macros';
import {fpgaProject,type FpgaBoard} from './fpga';

/** FPGA resources: LUTs (LUT4 on Gowin, LUT6 on Xilinx, carry/ALU cells counted as LUTs on Gowin), flip-flops, multipliers. */
export type FpgaCost={lut:number;ff:number;dsp:number};
export type FpgaVendor=FpgaBoard['vendor'];
/**
 * What one block of each kind takes after Yosys, measured by scripts/fpga-cost.cjs (each block
 * alone, minus the same design without it); CI checks the table against Yosys. `base` is the
 * millisecond time base every design has.
 */
export const FPGA_COST:Record<FpgaVendor,{base:FpgaCost;kinds:Partial<Record<Kind,FpgaCost>>}>={
 gowin:{base:{lut:0,ff:0,dsp:0},kinds:{}},
 xilinx:{base:{lut:0,ff:0,dsp:0},kinds:{}},
};
const ZERO:FpgaCost={lut:0,ff:0,dsp:0};
export const blockCost=(vendor:FpgaVendor,kind:Kind):FpgaCost=>FPGA_COST[vendor].kinds[kind]??ZERO;

export type FpgaEstimate={
 /** Per block of the scheme (a macro is one row), heaviest first. */
 blocks:{id:string;kinds:Kind[];cost:FpgaCost}[];
 total:FpgaCost;
 /** Share of the board, 0..1 and more. */
 use:{lut:number;ff:number};
 fits:boolean;
};
/** Estimated resources of the scheme on a board: fast, before any synthesis; the build report has the real numbers. */
export function fpgaEstimate(p:Project,board:FpgaBoard):FpgaEstimate{
 const q=fpgaProject(p),top=new Set(p.blocks.map(b=>b.id));
 // Blocks inside a macro come out as <instance>_<inner id>.
 const owner=(id:string)=>top.has(id)?id:top.has(id.split('_')[0])?id.split('_')[0]:id;
 const rows=new Map<string,{id:string;kinds:Kind[];cost:FpgaCost}>();
 const total={...FPGA_COST[board.vendor].base};
 for(const b of expandMacros(q).blocks){
  const c=blockCost(board.vendor,b.kind),id=owner(b.id);
  const r=rows.get(id)??{id,kinds:[],cost:{...ZERO}};
  if(!r.kinds.includes(b.kind))r.kinds.push(b.kind);
  r.cost.lut+=c.lut;r.cost.ff+=c.ff;r.cost.dsp+=c.dsp;rows.set(id,r);
  total.lut+=c.lut;total.ff+=c.ff;total.dsp+=c.dsp;
 }
 const blocks=[...rows.values()].filter(r=>r.cost.lut+r.cost.ff+r.cost.dsp>0).sort((a,b)=>b.cost.lut+b.cost.ff/2-(a.cost.lut+a.cost.ff/2));
 const use={lut:total.lut/board.luts,ff:total.ff/board.ffs};
 return {blocks,total,use,fits:use.lut<=1&&use.ff<=1};
}
