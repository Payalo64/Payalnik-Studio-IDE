import type {Kind,Project} from './core';
import {expandMacros} from './macros';
import {isLinkKind} from './link';
import {fpgaProject,type FpgaBoard} from './fpga';

/** FPGA resources: LUTs (LUT4 on Gowin, LUT6 on Xilinx, carry/ALU cells counted as LUTs on Gowin), flip-flops, multipliers. */
export type FpgaCost={lut:number;ff:number;dsp:number};
/** The toolchain a table belongs to: Gowin, Xilinx, or the Lattice family. */
export type FpgaCostKey='gowin'|'xilinx'|'ice40'|'ecp5';
export const costKey=(b:FpgaBoard):FpgaCostKey=>b.vendor==='lattice'?(b.family as 'ice40'|'ecp5'):b.vendor;
/**
 * What one block of each kind takes after Yosys, measured by scripts/fpga-cost.cjs (each block
 * alone, minus the same design without it); CI checks the table against Yosys. `base` is the
 * millisecond time base every design has; `link` the UART link engine (receiver, frames,
 * float conversions, transmitter) a scheme with «ЗВ'ЯЗОК» blocks adds once.
 */
export const FPGA_COST:Record<FpgaCostKey,{base:FpgaCost;link:FpgaCost;kinds:Partial<Record<Kind,FpgaCost>>}>={
 // OSS CAD Suite 2026-10-25, synth_gowin. A 32×32 multiplier is one MULT36X36 (four 18×18).
 gowin:{base:{lut:77,ff:64,dsp:0},link:{lut:778,ff:205,dsp:0},kinds:{linkSend:{lut:157,ff:99,dsp:0},linkRecv:{lut:111,ff:32,dsp:0},linkAlive:{lut:144,ff:33,dsp:0},freqMeter:{lut:125,ff:97,dsp:0},pwmGen:{lut:269,ff:32,dsp:0},pulseGen:{lut:253,ff:65,dsp:0},watchdog:{lut:275,ff:66,dsp:0},quadrature:{lut:133,ff:34,dsp:0},input:{lut:67,ff:35,dsp:0},output:{lut:0,ff:0,dsp:0},constant:{lut:0,ff:0,dsp:0},number:{lut:0,ff:0,dsp:0},numberToBool:{lut:11,ff:0,dsp:0},not:{lut:1,ff:0,dsp:0},and:{lut:1,ff:0,dsp:0},or:{lut:1,ff:0,dsp:0},xor:{lut:1,ff:0,dsp:0},nand:{lut:1,ff:0,dsp:0},nor:{lut:1,ff:0,dsp:0},xnor:{lut:1,ff:0,dsp:0},add:{lut:32,ff:0,dsp:0},subtract:{lut:32,ff:0,dsp:0},multiply:{lut:0,ff:0,dsp:1},minimum:{lut:94,ff:0,dsp:0},maximum:{lut:65,ff:0,dsp:0},absolute:{lut:63,ff:0,dsp:0},negate:{lut:32,ff:0,dsp:0},boolToNumber:{lut:0,ff:0,dsp:0},sign:{lut:11,ff:0,dsp:0},greater:{lut:77,ff:0,dsp:0},less:{lut:32,ff:0,dsp:0},equal:{lut:83,ff:0,dsp:0},notEqual:{lut:83,ff:0,dsp:0},greaterEqual:{lut:32,ff:0,dsp:0},lessEqual:{lut:77,ff:0,dsp:0},rising:{lut:1,ff:1,dsp:0},falling:{lut:1,ff:1,dsp:0},sr:{lut:1,ff:1,dsp:0},rs:{lut:1,ff:1,dsp:0},memory:{lut:0,ff:1,dsp:0},toggle:{lut:1,ff:2,dsp:0},counter:{lut:105,ff:33,dsp:0},counterUD:{lut:326,ff:34,dsp:0},timer:{lut:93,ff:33,dsp:0},tof:{lut:93,ff:34,dsp:0},tp:{lut:62,ff:34,dsp:0},blink:{lut:121,ff:34,dsp:0},clock:{lut:122,ff:34,dsp:0}}},
 // OSS CAD Suite, synth_ice40 -dsp. Logic cells: SB_LUT4; multipliers: SB_MAC16.
 ice40:{base:{lut:75,ff:64,dsp:0},link:{lut:821,ff:205,dsp:0},kinds:{freqMeter:{lut:125,ff:97,dsp:0},pwmGen:{lut:123,ff:32,dsp:0},pulseGen:{lut:129,ff:65,dsp:0},watchdog:{lut:150,ff:66,dsp:0},quadrature:{lut:123,ff:34,dsp:0},linkSend:{lut:137,ff:99,dsp:0},linkRecv:{lut:9,ff:32,dsp:0},linkAlive:{lut:72,ff:33,dsp:0},input:{lut:36,ff:35,dsp:0},output:{lut:0,ff:0,dsp:0},constant:{lut:0,ff:0,dsp:0},number:{lut:0,ff:0,dsp:0},numberToBool:{lut:11,ff:0,dsp:0},not:{lut:1,ff:0,dsp:0},and:{lut:1,ff:0,dsp:0},or:{lut:1,ff:0,dsp:0},xor:{lut:1,ff:0,dsp:0},nand:{lut:1,ff:0,dsp:0},nor:{lut:1,ff:0,dsp:0},xnor:{lut:1,ff:0,dsp:0},add:{lut:32,ff:0,dsp:0},subtract:{lut:63,ff:0,dsp:0},multiply:{lut:0,ff:0,dsp:3},minimum:{lut:66,ff:0,dsp:0},maximum:{lut:89,ff:0,dsp:0},absolute:{lut:91,ff:0,dsp:0},negate:{lut:62,ff:0,dsp:0},boolToNumber:{lut:0,ff:0,dsp:0},sign:{lut:11,ff:0,dsp:0},greater:{lut:57,ff:0,dsp:0},less:{lut:32,ff:0,dsp:0},equal:{lut:31,ff:0,dsp:0},notEqual:{lut:31,ff:0,dsp:0},greaterEqual:{lut:32,ff:0,dsp:0},lessEqual:{lut:57,ff:0,dsp:0},rising:{lut:1,ff:1,dsp:0},falling:{lut:1,ff:1,dsp:0},sr:{lut:1,ff:1,dsp:0},rs:{lut:1,ff:1,dsp:0},memory:{lut:0,ff:1,dsp:0},toggle:{lut:1,ff:2,dsp:0},counter:{lut:43,ff:33,dsp:0},counterUD:{lut:150,ff:34,dsp:0},timer:{lut:94,ff:33,dsp:0},tof:{lut:94,ff:34,dsp:0},tp:{lut:62,ff:34,dsp:0},blink:{lut:119,ff:34,dsp:0},clock:{lut:119,ff:34,dsp:0}}},
 // OSS CAD Suite, synth_ecp5. A carry cell (CCU2C) counts as two LUT4; multipliers: MULT18X18D.
 ecp5:{base:{lut:80,ff:64,dsp:0},link:{lut:891,ff:205,dsp:0},kinds:{freqMeter:{lut:138,ff:97,dsp:0},pwmGen:{lut:258,ff:32,dsp:0},pulseGen:{lut:254,ff:65,dsp:0},watchdog:{lut:272,ff:66,dsp:0},quadrature:{lut:127,ff:34,dsp:0},linkSend:{lut:160,ff:99,dsp:0},linkRecv:{lut:40,ff:32,dsp:0},linkAlive:{lut:0,ff:33,dsp:0},input:{lut:62,ff:35,dsp:0},output:{lut:0,ff:0,dsp:0},constant:{lut:0,ff:0,dsp:0},number:{lut:0,ff:0,dsp:0},numberToBool:{lut:8,ff:0,dsp:0},not:{lut:1,ff:0,dsp:0},and:{lut:1,ff:0,dsp:0},or:{lut:1,ff:0,dsp:0},xor:{lut:1,ff:0,dsp:0},nand:{lut:1,ff:0,dsp:0},nor:{lut:1,ff:0,dsp:0},xnor:{lut:1,ff:0,dsp:0},add:{lut:32,ff:0,dsp:0},subtract:{lut:32,ff:0,dsp:0},multiply:{lut:28,ff:0,dsp:3},minimum:{lut:267,ff:0,dsp:0},maximum:{lut:61,ff:0,dsp:0},absolute:{lut:60,ff:0,dsp:0},negate:{lut:32,ff:0,dsp:0},boolToNumber:{lut:12,ff:0,dsp:0},sign:{lut:8,ff:0,dsp:0},greater:{lut:64,ff:0,dsp:0},less:{lut:29,ff:0,dsp:0},equal:{lut:54,ff:0,dsp:0},notEqual:{lut:54,ff:0,dsp:0},greaterEqual:{lut:29,ff:0,dsp:0},lessEqual:{lut:64,ff:0,dsp:0},rising:{lut:1,ff:1,dsp:0},falling:{lut:1,ff:1,dsp:0},sr:{lut:1,ff:1,dsp:0},rs:{lut:1,ff:1,dsp:0},memory:{lut:0,ff:1,dsp:0},toggle:{lut:1,ff:2,dsp:0},counter:{lut:220,ff:33,dsp:0},counterUD:{lut:304,ff:34,dsp:0},timer:{lut:93,ff:33,dsp:0},tof:{lut:93,ff:34,dsp:0},tp:{lut:63,ff:34,dsp:0},blink:{lut:123,ff:34,dsp:0},clock:{lut:119,ff:34,dsp:0}}},
 // openXC7 (pinned image), synth_xilinx -abc9. A 32×32 multiplier is three DSP48E1.
 xilinx:{base:{lut:10,ff:64,dsp:0},link:{lut:521,ff:205,dsp:0},kinds:{linkSend:{lut:123,ff:99,dsp:0},linkRecv:{lut:15,ff:32,dsp:0},linkAlive:{lut:47,ff:33,dsp:0},freqMeter:{lut:80,ff:97,dsp:0},pwmGen:{lut:87,ff:32,dsp:0},pulseGen:{lut:104,ff:65,dsp:0},watchdog:{lut:174,ff:66,dsp:0},quadrature:{lut:34,ff:34,dsp:0},input:{lut:13,ff:35,dsp:0},output:{lut:0,ff:0,dsp:0},constant:{lut:0,ff:0,dsp:0},number:{lut:0,ff:0,dsp:0},numberToBool:{lut:9,ff:0,dsp:0},not:{lut:0,ff:0,dsp:0},and:{lut:1,ff:0,dsp:0},or:{lut:1,ff:0,dsp:0},xor:{lut:1,ff:0,dsp:0},nand:{lut:1,ff:0,dsp:0},nor:{lut:1,ff:0,dsp:0},xnor:{lut:1,ff:0,dsp:0},add:{lut:32,ff:0,dsp:0},subtract:{lut:33,ff:0,dsp:0},multiply:{lut:0,ff:0,dsp:3},minimum:{lut:53,ff:0,dsp:0},maximum:{lut:53,ff:0,dsp:0},absolute:{lut:31,ff:0,dsp:0},negate:{lut:0,ff:0,dsp:0},boolToNumber:{lut:0,ff:0,dsp:0},sign:{lut:12,ff:0,dsp:0},greater:{lut:22,ff:0,dsp:0},less:{lut:22,ff:0,dsp:0},equal:{lut:24,ff:0,dsp:0},notEqual:{lut:22,ff:0,dsp:0},greaterEqual:{lut:22,ff:0,dsp:0},lessEqual:{lut:22,ff:0,dsp:0},rising:{lut:1,ff:1,dsp:0},falling:{lut:1,ff:1,dsp:0},sr:{lut:1,ff:1,dsp:0},rs:{lut:1,ff:1,dsp:0},memory:{lut:0,ff:1,dsp:0},toggle:{lut:1,ff:2,dsp:0},counter:{lut:42,ff:33,dsp:0},counterUD:{lut:61,ff:34,dsp:0},timer:{lut:79,ff:33,dsp:0},tof:{lut:79,ff:34,dsp:0},tp:{lut:48,ff:34,dsp:0},blink:{lut:78,ff:34,dsp:0},clock:{lut:74,ff:34,dsp:0}}},
};
const ZERO:FpgaCost={lut:0,ff:0,dsp:0};
export const blockCost=(key:FpgaCostKey,kind:Kind):FpgaCost=>FPGA_COST[key].kinds[kind]??ZERO;

/** How heavy a block is, for sorting: a flip-flop is half a LUT, a multiplier block counts as 64. */
export const costWeight=(c:FpgaCost)=>c.lut+c.ff/2+c.dsp*64;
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
 const total={...FPGA_COST[costKey(board)].base};
 if(q.blocks.some(b=>isLinkKind(b.kind))){const l=FPGA_COST[costKey(board)].link;total.lut+=l.lut;total.ff+=l.ff;total.dsp+=l.dsp;}
 for(const b of expandMacros(q).blocks){
  const c=blockCost(costKey(board),b.kind),id=owner(b.id);
  const r=rows.get(id)??{id,kinds:[],cost:{...ZERO}};
  if(!r.kinds.includes(b.kind))r.kinds.push(b.kind);
  r.cost.lut+=c.lut;r.cost.ff+=c.ff;r.cost.dsp+=c.dsp;rows.set(id,r);
  total.lut+=c.lut;total.ff+=c.ff;total.dsp+=c.dsp;
 }
 const blocks=[...rows.values()].filter(r=>r.cost.lut+r.cost.ff+r.cost.dsp>0).sort((a,b)=>costWeight(b.cost)-costWeight(a.cost));
 const use={lut:total.lut/board.luts,ff:total.ff/board.ffs};
 return {blocks,total,use,fits:use.lut<=1&&use.ff<=1&&total.dsp<=board.dsps};
}
