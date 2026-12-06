import {inputType,outputType,ports,type Block,type Kind,type Project} from './core';
import {expandMacros} from './macros';
import type {Scenario} from './scenarios';
import {FAST_KINDS,fastVerilog,isFastKind,type FastKind} from './fastBlocks';
import {LINK_KINDS,isLinkKind} from './link';
import {FPGA_LINK_PINS,fpgaLinkConfig,fpgaLinkVerilog} from './fpgaLink';

/**
 * FPGA target (stage 7): the same FBD scheme as Verilog for a Gowin FPGA (Sipeed Tang Nano 9K and
 * 20K: Yosys → nextpnr-himbaechel → gowin_pack → openFPGALoader) or the programmable logic of a
 * Xilinx Zynq-7010/7020 (openXC7: Yosys → nextpnr-xilinx → Project X-Ray, or AMD Vivado).
 *
 * Every block works in parallel. Signals: BOOL is one wire, NUM is a signed 32-bit integer (whole
 * numbers; fixed point comes later). Time runs on a millisecond counter from the board clock, and
 * every block repeats the FBD simulator's algorithm with it, so the simulator's scenarios also run
 * against the Verilog (Icarus in CI). Inputs pass a 2-flip-flop synchroniser and a debounce.
 *
 * Generated: module payalnik_logic (logical ports, 1 = on/pressed) and a board top payalnik_top
 * that adds the clock pin and the active-low LEDs and buttons; a .cst constraints file; build
 * scripts.
 */
export type FpgaBoardId='tangnano9k'|'tangnano20k'|'icebreaker'|'ulx3s_12f'|'ulx3s_25f'|'ulx3s_45f'|'ulx3s_85f'|'arty_z7_10'|'arty_z7_20'|'pynq_z2'|'zybo_z7_10'|'zybo_z7_20'|'zynq_custom';
/** A package pin: a number on QFN parts (Gowin, iCE40), a ball like "H16" on BGA parts (Xilinx, ECP5). */
export type FpgaPinName=number|string;
export type FpgaPin={pin:FpgaPinName;name:string;kind:'led'|'button'|'io';activeLow:boolean;ioType:string};
export type FpgaVendor='gowin'|'xilinx'|'lattice';
export type FpgaBoard={name:string;vendor:FpgaVendor;device:string;
 /** Gowin: GW1N-9C / GW2A-18C; Xilinx: zynq7; Lattice: ice40 / ecp5. */ family:string;
 /** nextpnr-ice40 / nextpnr-ecp5 part and package. */ pnr?:string[];
 /** openFPGALoader writes the configuration flash (kept after power-off), not the SRAM. */ flash?:boolean;
 loader:string;clockPin:FpgaPinName;clockHz:number;clockIo:string;pins:FpgaPin[];luts:number;ffs:number;
 /** Multiplier blocks: MULT36X36 on Gowin, DSP48E1 on Xilinx, SB_MAC16 on iCE40, MULT18X18D on ECP5. */
 dsps:number;
 /** Xilinx boards accept any ball of the package typed by hand (Pmod and header pins). */ freePins?:boolean};
const io=(pins:number[],ioType='LVCMOS33'):FpgaPin[]=>pins.map(pin=>({pin,name:'IO '+pin,kind:'io',activeLow:false,ioType}));
const leds=(pins:string[]):FpgaPin[]=>pins.map((pin,i)=>({pin,name:'LED'+i+' · '+pin,kind:'led',activeLow:false,ioType:'LVCMOS33'}));
const btns=(pins:string[],what='BTN'):FpgaPin[]=>pins.map((pin,i)=>({pin,name:what+i+' · '+pin,kind:'button',activeLow:false,ioType:'LVCMOS33'}));
// Arty Z7 and PYNQ-Z2 share the basic I/O (125 MHz on H16); Zybo Z7 has its own (125 MHz on K17).
const arty=(part:string,name:string,loader:string,luts:number,ffs:number):FpgaBoard=>({name,vendor:'xilinx',device:part,family:'zynq7',loader,clockPin:'H16',clockHz:125_000_000,clockIo:'LVCMOS33',luts,ffs,dsps:luts>20000?220:80,freePins:true,
 pins:[...leds(['R14','P14','N16','M14']),...btns(['D19','D20','L20','L19']),...btns(['M20','M19'],'SW')]});
const zybo=(part:string,name:string,loader:string,luts:number,ffs:number):FpgaBoard=>({name,vendor:'xilinx',device:part,family:'zynq7',loader,clockPin:'K17',clockHz:125_000_000,clockIo:'LVCMOS33',luts,ffs,dsps:luts>20000?220:80,freePins:true,
 pins:[...leds(['M14','M15','G14','D18']),...btns(['K18','P16','K19','Y16']),...btns(['G15','P15','W13','T16'],'SW')]});
// Radiona ULX3S (ECP5 in CABGA381, 25 MHz on G2): LEDs active high, FIRE / direction buttons active
// high with pull-downs (the power button is left out), header pins GP/GN 0–3 (radiona ulx3s_v20.lpf).
const ulx3s=(size:12|25|45|85,dsps:number,luts:number):FpgaBoard=>({name:'Radiona ULX3S (LFE5U-'+size+'F)',vendor:'lattice',device:'LFE5U-'+size+'F-6BG381C',family:'ecp5',pnr:['--'+size+'k','--package','CABGA381'],
 loader:'ulx3s',clockPin:'G2',clockHz:25_000_000,clockIo:'LVCMOS33',luts,ffs:luts,dsps,pins:[
  ...['B2','C2','C1','D2','D1','E2','E1','H3'].map((pin,i)=>({pin,name:'LED'+i+' · '+pin,kind:'led' as const,activeLow:false,ioType:'LVCMOS33'})),
  ...[['R1','FIRE1'],['T1','FIRE2'],['R18','UP'],['V1','DOWN'],['U1','LEFT'],['H16','RIGHT']].map(([pin,n])=>({pin,name:n+' · '+pin,kind:'button' as const,activeLow:false,ioType:'LVCMOS33'})),
  ...[['B11','GP0'],['C11','GN0'],['A10','GP1'],['A11','GN1'],['A9','GP2'],['B10','GN2'],['B9','GP3'],['C10','GN3']].map(([pin,n])=>({pin,name:n+' · '+pin,kind:'io' as const,activeLow:false,ioType:'LVCMOS33'}))]});
export const fpgaBoards:Record<FpgaBoardId,FpgaBoard>={
 tangnano9k:{name:'Sipeed Tang Nano 9K',vendor:'gowin',device:'GW1NR-LV9QN88PC6/I5',family:'GW1N-9C',loader:'tangnano9k',clockPin:52,clockHz:27_000_000,clockIo:'LVCMOS33',luts:8640,ffs:6480,dsps:5,pins:[
  ...[10,11,13,14,15,16].map((pin,i)=>({pin,name:'LED'+i,kind:'led' as const,activeLow:true,ioType:'LVCMOS18'})),
  {pin:3,name:'Кнопка (пін 3)',kind:'button',activeLow:true,ioType:'LVCMOS18'},{pin:4,name:'Кнопка (пін 4)',kind:'button',activeLow:true,ioType:'LVCMOS18'},
  ...io([17,18,19,20,25,26,27,28,29,30])]},
 tangnano20k:{name:'Sipeed Tang Nano 20K',vendor:'gowin',device:'GW2AR-LV18QN88C8/I7',family:'GW2A-18C',loader:'tangnano20k',clockPin:4,clockHz:27_000_000,clockIo:'LVCMOS33',luts:20736,ffs:15552,dsps:12,pins:[
  ...[15,16,17,18,19,20].map((pin,i)=>({pin,name:'LED'+i,kind:'led' as const,activeLow:true,ioType:'LVCMOS33'})),
  {pin:88,name:'Кнопка S1 (пін 88)',kind:'button',activeLow:false,ioType:'LVCMOS33'},{pin:87,name:'Кнопка S2 (пін 87)',kind:'button',activeLow:false,ioType:'LVCMOS33'},
  ...io([25,26,27,28,29,52,53,71,72])]},
 // 1BitSquared iCEBreaker (iCE40UP5K-SG48, 12 MHz on 35; icebreaker.pcf): red / green LEDs and the user
 // button active low, the break-off LED1–5 and BTN1–3 active high, PMOD1A / PMOD1B as I/O.
 icebreaker:{name:'1BitSquared iCEBreaker (iCE40UP5K)',vendor:'lattice',device:'iCE40UP5K-SG48',family:'ice40',pnr:['--up5k','--package','sg48'],flash:true,
  loader:'ice40_generic',clockPin:35,clockHz:12_000_000,clockIo:'LVCMOS33',luts:5280,ffs:5280,dsps:8,pins:[
  {pin:11,name:'LEDR_N · 11',kind:'led',activeLow:true,ioType:'LVCMOS33'},{pin:37,name:'LEDG_N · 37',kind:'led',activeLow:true,ioType:'LVCMOS33'},
  ...[26,27,25,23,21].map((pin,i)=>({pin,name:'LED'+(i+1)+' · '+pin,kind:'led' as const,activeLow:false,ioType:'LVCMOS33'})),
  {pin:10,name:'BTN_N · 10',kind:'button',activeLow:true,ioType:'LVCMOS33'},
  ...[20,19,18].map((pin,i)=>({pin,name:'BTN'+(i+1)+' · '+pin,kind:'button' as const,activeLow:false,ioType:'LVCMOS33'})),
  ...[[4,'P1A1'],[2,'P1A2'],[47,'P1A3'],[45,'P1A4'],[3,'P1A7'],[48,'P1A8'],[46,'P1A9'],[44,'P1A10'],[43,'P1B1'],[38,'P1B2'],[34,'P1B3'],[31,'P1B4'],[42,'P1B7'],[36,'P1B8'],[32,'P1B9'],[28,'P1B10']]
   .map(([pin,n])=>({pin,name:n+' · '+pin,kind:'io' as const,activeLow:false,ioType:'LVCMOS33'}))]},
 ulx3s_12f:ulx3s(12,28,12288),
 ulx3s_25f:ulx3s(25,28,24288),
 ulx3s_45f:ulx3s(45,72,43848),
 ulx3s_85f:ulx3s(85,156,83640),
 arty_z7_10:arty('xc7z010clg400-1','Digilent Arty Z7-10 (Zynq-7010)','arty_z7_10',17600,35200),
 arty_z7_20:arty('xc7z020clg400-1','Digilent Arty Z7-20 (Zynq-7020)','arty_z7_20',53200,106400),
 pynq_z2:arty('xc7z020clg400-1','TUL PYNQ-Z2 (Zynq-7020)','pynq_z2',53200,106400),
 zybo_z7_10:zybo('xc7z010clg400-1','Digilent Zybo Z7-10 (Zynq-7010)','zybo_z7_10',17600,35200),
 zybo_z7_20:zybo('xc7z020clg400-1','Digilent Zybo Z7-20 (Zynq-7020)','zybo_z7_20',53200,106400),
 zynq_custom:{name:'Інша плата Zynq-7010 / 7020',vendor:'xilinx',device:'xc7z020clg400-1',family:'zynq7',loader:'',clockPin:'',clockHz:50_000_000,clockIo:'LVCMOS33',luts:53200,ffs:106400,dsps:220,freePins:true,pins:[]},
};
export const isFpgaBoard=(v:unknown):v is FpgaBoardId=>typeof v==='string'&&Object.hasOwn(fpgaBoards,v);
/** Zynq parts the open flow (openXC7) and Vivado both build. */
export const ZYNQ_PARTS={'xc7z010clg400-1':{luts:17600,ffs:35200,dsps:80},'xc7z020clg400-1':{luts:53200,ffs:106400,dsps:220},'xc7z020clg484-1':{luts:53200,ffs:106400,dsps:220}} as const;
export type ZynqPart=keyof typeof ZYNQ_PARTS;
/** A board of your own: part, PL clock pin and frequency, I/O standard, and the openFPGALoader cable. */
export type FpgaCustom={part:ZynqPart;clockPin:string;clockHz:number;ioStandard:'LVCMOS33'|'LVCMOS25'|'LVCMOS18';cable:string};
/**
 * Project setting: the FPGA board and the FPGA pin of each input/output block (MCU pins stay as they
 * are). `fast`: inputs without the debounce (still synchronised), for frequency meters and encoders.
 */
export type FpgaConfig={board:FpgaBoardId;pins:Record<string,FpgaPinName>;debounceMs?:number;fast?:string[];custom?:FpgaCustom};
export const FPGA_DEBOUNCE_MS=10;
/**
 * The scheme's 32-bit arithmetic does not settle at 125 MHz on a Zynq -1 (openXC7 gives 85–125 MHz
 * for the examples), so on Xilinx the logic runs on the board clock halved through a global
 * buffer until it is at most 65 MHz: 62.5 MHz on the Zynq boards.
 */
export const FPGA_LOGIC_MAX_HZ=65_000_000;
export function fpgaClockDiv(board:FpgaBoard):number{let d=1;if(board.vendor==='xilinx')while(board.clockHz/d>FPGA_LOGIC_MAX_HZ)d*=2;return d;}
export const fpgaLogicHz=(board:FpgaBoard)=>Math.round(board.clockHz/fpgaClockDiv(board));
export const XILINX_BALL=/^[A-Z]{1,2}[0-9]{1,2}$/;
/** The board as configured: a custom Zynq board takes its part, clock and cable from the settings. */
export function boardOf(cfg:FpgaConfig):FpgaBoard{
 const b=fpgaBoards[cfg.board];
 if(cfg.board!=='zynq_custom')return b;
 const c=cfg.custom??{part:'xc7z020clg400-1',clockPin:'',clockHz:50_000_000,ioStandard:'LVCMOS33',cable:'digilent'};
 return {...b,device:c.part,clockPin:c.clockPin,clockHz:c.clockHz,clockIo:c.ioStandard,luts:ZYNQ_PARTS[c.part].luts,ffs:ZYNQ_PARTS[c.part].ffs,dsps:ZYNQ_PARTS[c.part].dsps};
}
/** The resource a pin stands for on the board, or a free ball typed by hand on a Xilinx board. */
function resolvePin(board:FpgaBoard,pin:FpgaPinName,io:string):FpgaPin|undefined{
 const r=board.pins.find(x=>x.pin===pin);
 if(r)return r;
 if(board.freePins&&typeof pin==='string'&&XILINX_BALL.test(pin))return {pin,name:pin,kind:'io',activeLow:false,ioType:io};
 return undefined;
}

const BOOL_LOGIC:Partial<Record<Kind,(a:string,b:string)=>string>>={not:a=>'!'+a,and:(a,b)=>a+' && '+b,or:(a,b)=>a+' || '+b,xor:(a,b)=>a+' ^ '+b,
 nand:(a,b)=>'!('+a+' && '+b+')',nor:(a,b)=>'!('+a+' || '+b+')',xnor:(a,b)=>'!('+a+' ^ '+b+')'};
const NUM_MATH:Partial<Record<Kind,(a:string,b:string)=>string>>={add:(a,b)=>a+' + '+b,subtract:(a,b)=>a+' - '+b,multiply:(a,b)=>a+' * '+b,
 minimum:(a,b)=>'('+a+' < '+b+') ? '+a+' : '+b,maximum:(a,b)=>'('+a+' > '+b+') ? '+a+' : '+b,absolute:a=>'('+a+' < 0) ? -'+a+' : '+a,negate:a=>'-'+a,
 boolToNumber:a=>a+" ? 32'sd1 : 32'sd0",sign:a=>'('+a+" > 0) ? 32'sd1 : ("+a+" < 0) ? -32'sd1 : 32'sd0"};
const NUM_COMPARE:Partial<Record<Kind,string>>={greater:'>',less:'<',equal:'==',notEqual:'!=',greaterEqual:'>=',lessEqual:'<='};
const TIMED=new Set<Kind>(['timer','tof','tp','blink','clock']);
const STATE=new Set<Kind>(['rising','falling','sr','rs','memory','toggle','counter','counterUD',...TIMED]);
/** Blocks with a hardware implementation. */
export const fpgaSupported=(k:Kind)=>isFastKind(k)||isLinkKind(k)||k==='input'||k==='output'||k==='constant'||k==='number'||k==='numberToBool'||k in BOOL_LOGIC||k in NUM_MATH||k in NUM_COMPARE||STATE.has(k);

/** Every block kind with a hardware implementation (for the resource table and its check). */
export const fpgaKinds=():Kind[]=>[...FAST_KINDS,...LINK_KINDS,'input','output','constant','number','numberToBool',...Object.keys(BOOL_LOGIC) as Kind[],...Object.keys(NUM_MATH) as Kind[],...Object.keys(NUM_COMPARE) as Kind[],...STATE];
/** Blocks that keep a project off the FPGA, for the editor to mark. */
export function fpgaUnsupported(p:Project):Block[]{
 let q:Project;try{q=expandMacros(p);}catch{q=p;}
 // «ЗВ'ЯЗОК» blocks reach the FPGA over the UART link only (ESP-NOW is radio).
 const uart=p.link?.transport==='uart';
 return q.blocks.filter(b=>!fpgaSupported(b.kind)||isLinkKind(b.kind)&&!uart);
}
const ident=(id:string)=>id.replace(/[^A-Za-z0-9_]/g,'_');
const lit=(n:number)=>n<0?"-32'sd"+(-n):"32'sd"+n;
const ms=(n:number)=>"32'd"+n;

/** Checks the project for the FPGA; returns the expanded project. */
export function fpgaProject(p:Project):Project{
 const q=expandMacros(p);
 const bad=q.blocks.find(b=>!fpgaSupported(b.kind));
 if(bad)throw Error('Block not available on FPGA: '+bad.id);
 fpgaLinkConfig({...q,link:p.link});
 const clash=q.blocks.find(b=>(FPGA_LINK_PINS as readonly string[]).includes(b.id));
 if(clash)throw Error('Block name reserved on FPGA: '+clash.id);
 for(const b of q.blocks){
  if(b.kind==='number'&&!(Number.isInteger(b.number)&&Math.abs(b.number!)<=2147483647))throw Error('FPGA numbers are whole numbers: '+b.id);
  if(TIMED.has(b.kind)&&!(Number.isInteger(b.interval)&&b.interval!>=1&&b.interval!<=2147483647))throw Error('Invalid timer interval');
 }
 return q;
}

/**
 * The logic module. Inputs in_<id>, outputs out_<id> (logical levels); every block value is a
 * wire v_<id>, so a testbench can read any of them.
 */
export function verilogLogic(p:Project):string{
 const q=fpgaProject(p);
 const byId=new Map(q.blocks.map(b=>[b.id,b]));
 const incoming=new Map<string,string>();
 for(const w of q.wires){
  const s=byId.get(w.source),t=byId.get(w.target);
  if(!s||!t||!ports(t.kind).includes(w.port)||incoming.has(w.target+':'+w.port))throw Error('Invalid or duplicate connection');
  if(outputType(s.kind)!==inputType(t.kind))throw Error('Signal type mismatch');
  incoming.set(w.target+':'+w.port,w.source);
 }
 // Topological order (the scheme has no cycles; MEMORY breaks none either, as in the FBD core).
 const order:Block[]=[],state=new Map<string,number>();
 const visit=(b:Block)=>{const s=state.get(b.id);if(s===2)return;if(s===1)throw Error('Cycle detected');state.set(b.id,1);
  for(const port of ports(b.kind)){const src=incoming.get(b.id+':'+port);if(!src)throw Error('Missing input: '+b.id+'.'+port);visit(byId.get(src)!);}
  state.set(b.id,2);order.push(b);};
 q.blocks.forEach(visit);
 const v=(b:Block)=>'v_'+ident(b.id);
 const arg=(b:Block,port:string)=>'v_'+ident(incoming.get(b.id+':'+port)!);
 const inputs=q.blocks.filter(b=>b.kind==='input'),outputs=q.blocks.filter(b=>b.kind==='output');
 const lk=fpgaLinkVerilog({...q,link:p.link},arg,ident),hasLink=q.blocks.some(b=>isLinkKind(b.kind));
 const decl:string[]=[...lk.decl],comb:string[]=[],seq:string[]=[];
 for(const b of order){
  const id=ident(b.id),a=ports(b.kind).length?arg(b,ports(b.kind)[0]):'',bb=ports(b.kind)[1]?arg(b,ports(b.kind)[1]):'';
  const T=ms(b.interval??0);
  const wireB=(e:string)=>comb.push('  wire '+v(b)+' = '+e+';');
  const wireN=(e:string)=>comb.push('  wire signed [31:0] '+v(b)+' = '+e+';');
  const reg=(name:string,width='',init='0')=>decl.push('  reg '+width+(width?' ':'')+name+'_'+id+' = '+init+';');
  const k=b.kind;
  if(k==='input'){
   decl.push('  reg [1:0] sy_'+id+' = 2\'b00;','  reg db_'+id+' = 1\'b0;','  reg [31:0] dc_'+id+' = 32\'d0;');
   seq.push('    sy_'+id+' <= {sy_'+id+'[0], in_'+id+'};',
    '    if (sy_'+id+'[1] == db_'+id+') dc_'+id+' <= 32\'d0;',
    '    else if (dc_'+id+' >= DEBOUNCE_MS) begin db_'+id+' <= sy_'+id+'[1]; dc_'+id+' <= 32\'d0; end',
    '    else if (tick) dc_'+id+' <= dc_'+id+' + 32\'d1;');
   wireB('SYNC ? '+(q.fpga?.fast?.includes(b.id)?'sy_'+id+'[1]':'db_'+id)+' : in_'+id);
  }
  else if(k==='output')comb.push('  assign out_'+id+' = '+a+';');
  else if(k==='constant')wireB(b.value?"1'b1":"1'b0");
  else if(k==='number')wireN(lit(b.number!));
  else if(k==='numberToBool')wireB(a+' != 0');
  else if(BOOL_LOGIC[k])wireB(BOOL_LOGIC[k]!(a,bb));
  else if(NUM_MATH[k])wireN(NUM_MATH[k]!(a,bb));
  else if(NUM_COMPARE[k])wireB(a+' '+NUM_COMPARE[k]+' '+bb);
  else if(isLinkKind(k))comb.push(...lk.block(b));
  else if(isFastKind(k)){const r=fastVerilog(b as Block&{kind:FastKind},a,bb,v(b),id);decl.push(...r.decl);comb.push(...r.comb);seq.push(...r.seq);}
  else switch(k){
   case 'rising':reg('pr');wireB(a+' && !pr_'+id);seq.push('    pr_'+id+' <= '+a+';');break;
   case 'falling':reg('pr');wireB('!'+a+' && pr_'+id);seq.push('    pr_'+id+' <= '+a+';');break;
   case 'sr':reg('q');wireB(a+' || (q_'+id+' && !'+bb+')');seq.push('    q_'+id+' <= '+v(b)+';');break;
   case 'rs':reg('q');wireB('!'+bb+' && ('+a+' || q_'+id+')');seq.push('    q_'+id+' <= '+v(b)+';');break;
   case 'memory':reg('q');wireB('q_'+id);seq.push('    q_'+id+' <= '+a+';');break;
   case 'toggle':reg('q');reg('pr');wireB('('+a+' && !pr_'+id+') ? !q_'+id+' : q_'+id);seq.push('    q_'+id+' <= '+v(b)+';','    pr_'+id+' <= '+a+';');break;
   case 'timer':reg('run');reg('st','[31:0]',"32'd0");
    comb.push('  wire [31:0] stn_'+id+' = ('+a+' && !run_'+id+') ? ms : st_'+id+';');
    wireB(a+' && (ms - stn_'+id+') >= '+T);seq.push('    run_'+id+' <= '+a+';','    st_'+id+' <= stn_'+id+';');break;
   case 'tof':reg('q');reg('pr');reg('st','[31:0]',"32'd0");
    comb.push('  wire [31:0] stn_'+id+' = ('+a+' || pr_'+id+') ? ms : st_'+id+';');
    wireB('('+a+' || q_'+id+') && !(!'+a+' && (ms - stn_'+id+') >= '+T+')');
    seq.push('    q_'+id+' <= '+v(b)+';','    pr_'+id+' <= '+a+';','    st_'+id+' <= stn_'+id+';');break;
   case 'tp':reg('q');reg('pr');reg('st','[31:0]',"32'd0");
    comb.push('  wire q1_'+id+' = q_'+id+' && !((ms - st_'+id+') >= '+T+');','  wire fire_'+id+' = '+a+' && !pr_'+id+' && !q1_'+id+';');
    wireB('fire_'+id+' || q1_'+id);
    seq.push('    q_'+id+' <= '+v(b)+';','    pr_'+id+' <= '+a+';','    if (fire_'+id+') st_'+id+' <= ms;');break;
   case 'blink':case 'clock':{
    const en=k==='blink'?a:"1'b1";
    reg('q');reg('pr');reg('st','[31:0]',"32'd0");
    // Parity of (now − start) / T, stepped every millisecond: toggle each time T more have passed.
    comb.push('  wire flip_'+id+' = pr_'+id+' && (ms - st_'+id+') >= '+T+';');
    wireB(en+' && (!pr_'+id+' ? 1\'b1 : (flip_'+id+' ? !q_'+id+' : q_'+id+'))');
    seq.push('    q_'+id+' <= '+v(b)+';','    pr_'+id+' <= '+en+';','    if ('+en+' && !pr_'+id+') st_'+id+' <= ms; else if (flip_'+id+') st_'+id+' <= st_'+id+' + '+T+';');break;}
   case 'counter':reg('pr');reg('cnt','[31:0]',"32'd0");
    comb.push('  wire [31:0] cn_'+id+' = ('+a+' && !pr_'+id+" && cnt_"+id+" != 32'hFFFFFFFF) ? cnt_"+id+" + 32'd1 : cnt_"+id+';');
    wireN('$signed(cn_'+id+')');seq.push('    pr_'+id+' <= '+a+';','    cnt_'+id+' <= cn_'+id+';');break;
   case 'counterUD':{reg('up');reg('dn');reg('ud','signed [31:0]',"32'sd0");
    const up=a+' && !up_'+id,dn=bb+' && !dn_'+id,rst=arg(b,'reset');
    wireN(rst+" ? 32'sd0 : (("+up+') != ('+dn+')) ? (('+up+") && ud_"+id+" != 32'sh7FFFFFFF) ? ud_"+id+" + 32'sd1 : (("+dn+") && ud_"+id+" != 32'sh80000000) ? ud_"+id+" - 32'sd1 : ud_"+id+' : ud_'+id);
    seq.push('    up_'+id+' <= '+a+';','    dn_'+id+' <= '+bb+';','    ud_'+id+' <= '+v(b)+';');break;}
   default:throw Error('Block not available on FPGA: '+b.id);
  }
 }
 comb.push(...lk.comb);seq.push(...lk.seq);
 const portList=['  input wire clk',...inputs.map(b=>'  input wire in_'+ident(b.id)),...outputs.map(b=>'  output wire out_'+ident(b.id)),...(hasLink?['  input wire link_rx','  output wire link_tx']:[])];
 return [
  '// Generated by Payalnik Studio: FBD logic for an FPGA. Do not edit; change the scheme.',
  '`default_nettype none',
  'module payalnik_logic #(',
  '  parameter integer CLK_HZ = 27000000,',
  '  parameter integer DEBOUNCE_MS = '+FPGA_DEBOUNCE_MS+',',
  '  // 0 only in simulation: inputs skip the synchroniser and debounce.',
  '  parameter integer SYNC = 1',
  ') (',
  portList.join(',\n'),
  ');',
  '  // Millisecond time base: every timer counts these.',
  '  localparam integer TICKS = CLK_HZ / 1000 > 0 ? CLK_HZ / 1000 : 1;',
  "  reg [31:0] div = 32'd0;",
  "  reg [31:0] ms = 32'd0;",
  '  wire tick = div == TICKS - 1;',
  '  // Testbenches only: a clock edge that commits state without time passing (a step of the FBD simulator).',
  "  reg pause = 1'b0;",
  ...decl,
  ...comb,
  '  always @(posedge clk) begin',
  "    if (!pause) begin if (tick) begin div <= 32'd0; ms <= ms + 32'd1; end else div <= div + 32'd1; end",
  ...seq,
  '  end',
  'endmodule',
  '`default_nettype wire',
 ].join('\n')+'\n';
}

/** Checks the FPGA pins of the project's inputs and outputs. */
/**
 * The design's FPGA pins: a pin per «ВХІД» / «ВИХІД» block (key = block id, logic port in_/out_<id>),
 * and the link's RX and TX when the scheme has «ЗВ'ЯЗОК» blocks (key and logic port link_rx / link_tx).
 */
export type FpgaIo={key:string;dir:'in'|'out';port:string;logic:string;link:boolean};
export function fpgaIo(q:Project):FpgaIo[]{
 const io:FpgaIo[]=q.blocks.filter(b=>b.kind==='input'||b.kind==='output').map(b=>({key:b.id,dir:b.kind==='input'?'in':'out',port:'pin_'+ident(b.id),logic:(b.kind==='input'?'in_':'out_')+ident(b.id),link:false}));
 if(q.blocks.some(b=>isLinkKind(b.kind)))io.push({key:'link_rx',dir:'in',port:'pin_link_rx',logic:'link_rx',link:true},{key:'link_tx',dir:'out',port:'pin_link_tx',logic:'link_tx',link:true});
 return io;
}
export function validateFpgaPins(p:Project,cfg:FpgaConfig):string[]{
 const board=boardOf(cfg),q=fpgaProject(p),warnings:string[]=[];
 if(cfg.board==='zynq_custom'){
  const c=cfg.custom;
  if(!c||!XILINX_BALL.test(c.clockPin))throw Error('FPGA clock pin not set');
  if(!Number.isInteger(c.clockHz)||c.clockHz<1_000_000||c.clockHz>450_000_000)throw Error('Invalid FPGA settings');
 }
 const used=new Map<FpgaPinName,string>();
 for(const x of fpgaIo(q)){
  const pin=cfg.pins[x.key];
  if(pin===undefined||pin==='')throw Error('FPGA pin not set: '+x.key);
  const r=resolvePin(board,pin,board.clockIo);
  if(!r)throw Error('FPGA pin not on the board: '+x.key);
  // The link takes plain I/O pins: an on-board LED or button would load the line.
  if(x.dir==='in'&&r.kind==='led'||x.dir==='out'&&r.kind==='button'||x.link&&r.kind!=='io')throw Error('FPGA pin does not fit the block: '+x.key);
  if(used.has(pin)||pin===board.clockPin)throw Error('FPGA pin used twice: '+pin);
  used.set(pin,x.key);
  if(board.vendor==='xilinx'&&!board.pins.some(x=>x.pin===pin))warnings.push('FPGA pin typed by hand: check it on the board schematic: '+pin);
 }
 if(!q.blocks.some(b=>b.kind==='output'))warnings.push('No outputs: synthesis removes all logic');
 if(board.vendor==='xilinx')warnings.push('Zynq: the PL is loaded over JTAG; set the boot jumper to JTAG so the PS does not reload it');
 return warnings;
}

/** Free FPGA pins for inputs (buttons first) and outputs (LEDs first), for blocks without one. */
export function fpgaAutoPins(p:Project,cfg:FpgaConfig):Record<string,FpgaPinName>{
 const board=boardOf(cfg),q=expandMacros(p),pins={...cfg.pins},io=fpgaIo(q);
 for(const id of Object.keys(pins))if(!io.some(x=>x.key===id))delete pins[id];
 const taken=new Set(Object.values(pins));
 // The link first, so it gets plain I/O pins before the blocks fall back to them.
 for(const x of [...io.filter(x=>x.link),...io.filter(x=>!x.link)]){
  if(pins[x.key]!==undefined)continue;
  const pref=x.link?['io']:x.dir==='in'?['button','io']:['led','io'];
  const free=pref.flatMap(k=>board.pins.filter(y=>y.kind===k&&!taken.has(y.pin)));
  if(free.length){pins[x.key]=free[0].pin;taken.add(free[0].pin);}
 }
 return pins;
}

/** Board top: clock pin, active-low LEDs and buttons where the board has them, and the logic module. */
export function verilogTop(p:Project,cfg:FpgaConfig):string{
 validateFpgaPins(p,cfg);
 const board=boardOf(cfg),q=fpgaProject(p);
 const io=fpgaIo(q),ins=io.filter(x=>x.dir==='in'),outs=io.filter(x=>x.dir==='out');
 const pinOf=(x:FpgaIo)=>resolvePin(board,cfg.pins[x.key],board.clockIo)!;
 const div=fpgaClockDiv(board),bits=Math.log2(div);
 return [
  '// Board top for '+board.name+' ('+board.device+').',
  'module payalnik_top (',
  ['  input wire clk',...ins.map(x=>'  input wire '+x.port),...outs.map(x=>'  output wire '+x.port)].join(',\n'),
  ');',
  ...outs.map(x=>'  wire q_'+x.port.slice(4)+';'),
  ...(div>1?['  // The logic runs at '+fpgaLogicHz(board)/1e6+' MHz: the board clock divided by '+div+' through a global buffer.',
   '  reg ['+(bits-1)+':0] cdiv = 0;','  always @(posedge clk) cdiv <= cdiv + 1\'b1;','  wire lclk;','  BUFG lclk_buf (.I(cdiv['+(bits-1)+']), .O(lclk));']:[]),
  '  payalnik_logic #(.CLK_HZ('+fpgaLogicHz(board)+'), .DEBOUNCE_MS('+(cfg.debounceMs??FPGA_DEBOUNCE_MS)+')) logic_i (',
  ['    .clk('+(div>1?'lclk':'clk')+')',...ins.map(x=>'    .'+x.logic+'('+(pinOf(x).activeLow?'!':'')+x.port+')'),...outs.map(x=>'    .'+x.logic+'(q_'+x.port.slice(4)+')')].join(',\n'),
  '  );',
  ...outs.map(x=>'  assign '+x.port+' = '+(pinOf(x).activeLow?'!':'')+'q_'+x.port.slice(4)+';'),
  'endmodule',
 ].join('\n')+'\n';
}

/** Gowin constraints (.cst) for the board top. */
export function fpgaCst(p:Project,cfg:FpgaConfig):string{
 validateFpgaPins(p,cfg);
 const board=boardOf(cfg),q=fpgaProject(p);
 if(board.vendor!=='gowin')throw Error('Invalid FPGA settings');
 const line=(name:string,pin:FpgaPinName,attrs:string)=>'IO_LOC "'+name+'" '+pin+';\nIO_PORT "'+name+'" '+attrs+';';
 return ['// '+board.name+': constraints generated by Payalnik Studio',line('clk',board.clockPin,'IO_TYPE='+board.clockIo+' PULL_MODE=UP'),
  ...fpgaIo(q).map(x=>{const r=resolvePin(board,cfg.pins[x.key],board.clockIo)!;
   // A UART line idles high: the link RX is pulled up, as an active-low button is.
   return line(x.port,r.pin,'IO_TYPE='+r.ioType+(x.dir==='in'?(r.activeLow||x.link?' PULL_MODE=UP':' PULL_MODE=DOWN'):' PULL_MODE=UP DRIVE=8'));})].join('\n')+'\n';
}

/** iCE40 constraints (.pcf): pins; pull-ups for active-low buttons and the link RX (iCE40 has no pull-downs). */
export function fpgaPcf(p:Project,cfg:FpgaConfig):string{
 validateFpgaPins(p,cfg);
 const board=boardOf(cfg),q=fpgaProject(p);
 if(board.family!=='ice40')throw Error('Invalid FPGA settings');
 return ['# '+board.name+': constraints generated by Payalnik Studio','set_io clk '+board.clockPin,
  ...fpgaIo(q).map(x=>{const r=resolvePin(board,cfg.pins[x.key],board.clockIo)!;return 'set_io '+(x.dir==='in'&&(r.activeLow||x.link)?'-pullup yes ':'')+x.port+' '+r.pin;})].join('\n')+'\n';
}
/** ECP5 constraints (.lpf): pins, I/O standard, pull-up / pull-down as the board's buttons need. */
export function fpgaLpf(p:Project,cfg:FpgaConfig):string{
 validateFpgaPins(p,cfg);
 const board=boardOf(cfg),q=fpgaProject(p);
 if(board.family!=='ecp5')throw Error('Invalid FPGA settings');
 const pin=(name:string,site:FpgaPinName,attrs:string)=>'LOCATE COMP "'+name+'" SITE "'+site+'";\nIOBUF PORT "'+name+'" '+attrs+';';
 return ['# '+board.name+': constraints generated by Payalnik Studio',pin('clk',board.clockPin,'IO_TYPE='+board.clockIo+' PULLMODE=NONE'),
  'FREQUENCY PORT "clk" '+board.clockHz/1e6+' MHZ;',
  ...fpgaIo(q).map(x=>{const r=resolvePin(board,cfg.pins[x.key],board.clockIo)!;
   return pin(x.port,r.pin,'IO_TYPE='+r.ioType+(x.dir==='in'?(r.activeLow||x.link?' PULLMODE=UP':' PULLMODE=DOWN'):' PULLMODE=NONE DRIVE=4'));})].join('\n')+'\n';
}
/** The board's constraints file for the open flow. */
export function fpgaConstraints(p:Project,cfg:FpgaConfig):{name:string;data:string}{
 const b=boardOf(cfg);
 if(b.vendor==='xilinx')return {name:'payalnik.xdc',data:fpgaXdc(p,cfg)};
 if(b.family==='ice40')return {name:'payalnik.pcf',data:fpgaPcf(p,cfg)};
 if(b.family==='ecp5')return {name:'payalnik.lpf',data:fpgaLpf(p,cfg)};
 return {name:'payalnik.cst',data:fpgaCst(p,cfg)};
}
/**
 * The open flow for Gowin and Lattice boards (OSS CAD Suite), run in the design folder: the same
 * steps and arguments as the desktop build (fpga_tools.rs) and CI. The bitstream is the last file.
 */
export function fpgaOpenSteps(cfg:FpgaConfig,load:boolean):{tool:string;args:string[];out?:string}[]{
 const b=boardOf(cfg),mhz=String(b.clockHz/1e6);
 const yosys=(synth:string)=>({tool:'yosys',args:['-q','-l','yosys.log','-p','read_verilog payalnik_logic.v payalnik_top.v; '+synth+' -top payalnik_top -json payalnik.json; tee -o stat.txt stat']});
 let steps:{tool:string;args:string[];out?:string}[],bit:string;
 if(b.family==='ice40'){bit='payalnik.bin';steps=[yosys('synth_ice40 -dsp'),
  {tool:'nextpnr-ice40',args:[...b.pnr!,'--json','payalnik.json','--pcf','payalnik.pcf','--asc','payalnik.asc','--freq',mhz,'--report','report.json']},
  {tool:'icepack',args:['payalnik.asc',bit],out:bit}];}
 else if(b.family==='ecp5'){bit='payalnik.bit';steps=[yosys('synth_ecp5'),
  {tool:'nextpnr-ecp5',args:[...b.pnr!,'--json','payalnik.json','--lpf','payalnik.lpf','--textcfg','payalnik.config','--freq',mhz,'--report','report.json']},
  {tool:'ecppack',args:['--compress','payalnik.config',bit],out:bit}];}
 else if(b.vendor==='gowin'){bit='payalnik.fs';steps=[yosys('synth_gowin'),
  {tool:'nextpnr-himbaechel',args:['--json','payalnik.json','--write','payalnik_pnr.json','--device',b.device,'--vopt','family='+b.family,'--vopt','cst=payalnik.cst','--freq',mhz,'--report','report.json']},
  {tool:'gowin_pack',args:['-d',b.family,'-o',bit,'payalnik_pnr.json'],out:bit}];}
 else throw Error('Invalid FPGA settings');
 return load?[...steps,{tool:'openFPGALoader',args:['-b',b.loader,bit]}]:steps;
}

/**
 * Xilinx constraints (.xdc): pins and I/O standards. `timing` adds the clock for Vivado; the open
 * flow (nextpnr-xilinx) reads only pins and takes the frequency from --freq.
 */
export function fpgaXdc(p:Project,cfg:FpgaConfig,timing=false):string{
 validateFpgaPins(p,cfg);
 const board=boardOf(cfg),q=fpgaProject(p);
 if(board.vendor!=='xilinx')throw Error('Invalid FPGA settings');
 const pin=(name:string,ball:FpgaPinName,io:string)=>'set_property PACKAGE_PIN '+ball+' [get_ports '+name+']\nset_property IOSTANDARD '+io+' [get_ports '+name+']';
 return ['# '+board.name+' ('+board.device+'): constraints generated by Payalnik Studio',
  pin('clk',board.clockPin,board.clockIo),
  ...(timing?['create_clock -name clk -period '+(1e9/board.clockHz).toFixed(3)+' [get_ports clk]',
   ...(fpgaClockDiv(board)>1?['create_generated_clock -name lclk -source [get_ports clk] -divide_by '+fpgaClockDiv(board)+' [get_pins {cdiv_reg['+(Math.log2(fpgaClockDiv(board))-1)+']/Q}]']:[])]:[]),
  ...fpgaIo(q).flatMap(x=>{const r=resolvePin(board,cfg.pins[x.key],board.clockIo)!;return [pin(x.port,r.pin,r.ioType),...(x.key==='link_rx'?['set_property PULLUP true [get_ports '+x.port+']']:[])];})].join('\n')+'\n';
}

/** openXC7 container (yosys, nextpnr-xilinx, Project X-Ray), pinned by digest. */
export const OPENXC7_IMAGE='regymm/openxc7@sha256:eced1cdd4727549f2d983328e0cf170fb6f6f67d87f19b2bf24365163368c70c';
/** The open Zynq flow inside the openXC7 container: chip database (once per part), synthesis, place and route, bitstream. */
export function openxc7Commands(part:string,mhz:number):string[]{
 const db='/nextpnr-xilinx/xilinx/external/prjxray-db/zynq7';
 return [
  'mkdir -p chipdb',
  'test -f chipdb/'+part+'.bin || (pypy3 /nextpnr-xilinx/xilinx/python/bbaexport.py --device '+part+' --bba chipdb/'+part+'.bba && bbasm -l chipdb/'+part+'.bba chipdb/'+part+'.bin && rm -f chipdb/'+part+'.bba)',
  'yosys -q -l yosys.log -p "read_verilog payalnik_logic.v payalnik_top.v; synth_xilinx -flatten -abc9 -arch xc7 -top payalnik_top; write_json payalnik.json"',
  'nextpnr-xilinx --chipdb chipdb/'+part+'.bin --xdc payalnik.xdc --json payalnik.json --fasm payalnik.fasm --freq '+mhz+' 2>&1 | tee nextpnr.log',
  'fasm2frames --part '+part+' --db-root '+db+' payalnik.fasm > payalnik.frames',
  'xc7frames2bit --part_file '+db+'/'+part+'/part.yaml --part_name '+part+' --frm_file payalnik.frames --output_file payalnik.bit',
 ];
}
/** openFPGALoader for a board: by board name, or by cable and part on a board of your own. */
export function loaderArgs(cfg:FpgaConfig):string[]{
 const b=boardOf(cfg);
 if(cfg.board==='zynq_custom')return ['-c',cfg.custom?.cable||'digilent','--fpga-part',b.device.replace(/-\d$/,'')];
 return ['-b',b.loader];
}
/** Vivado batch script: the same design, for those who use AMD's (free WebPACK) tools. */
export function vivadoTcl(cfg:FpgaConfig,load:boolean):string{
 const b=boardOf(cfg);
 return ['# Payalnik Studio: Vivado batch build for '+b.name+' — vivado -mode batch -source build_vivado.tcl',
  'read_verilog payalnik_logic.v payalnik_top.v','read_xdc payalnik_vivado.xdc',
  'synth_design -top payalnik_top -part '+b.device,'opt_design','place_design','route_design',
  'report_utilization -file utilization.txt','report_timing_summary -file timing.txt','write_bitstream -force payalnik.bit',
  ...(load?['open_hw_manager','connect_hw_server','open_hw_target','set dev [lindex [get_hw_devices xc7z*] 0]','current_hw_device $dev','set_property PROGRAM.FILE payalnik.bit $dev','program_hw_devices $dev','close_hw_manager']:[])].join('\n')+'\n';
}

/** Build script for the board's open toolchain. */
export function fpgaBuildScript(cfg:FpgaConfig,windows=false):string{
 const b=boardOf(cfg);
 if(b.vendor==='xilinx'){
  const inner=openxc7Commands(b.device,fpgaLogicHz(b)/1e6).join(' && ');
  const run='docker run --rm -v "'+(windows?'%cd%':'$PWD')+'":/work -w /work '+OPENXC7_IMAGE+' sh -c '+(windows?'"'+inner.replace(/"/g,'\\"')+'"':"'"+inner+"'");
  const load='openFPGALoader '+loaderArgs(cfg).join(' ')+' payalnik.bit';
  return windows?['@echo off','rem Payalnik Studio: open Zynq flow (openXC7 in Docker) for '+b.name,run+' || exit /b 1',load+' || exit /b 1'].join('\r\n')+'\r\n'
   :['#!/bin/sh','# Payalnik Studio: open Zynq flow (openXC7 in Docker) for '+b.name,'set -e',run,load].join('\n')+'\n';
 }
 const q=(a:string)=>/^[A-Za-z0-9_.=\/+-]+$/.test(a)?a:'"'+a+'"';
 const cmds=fpgaOpenSteps(cfg,true).map(s=>[s.tool,...s.args.map(q)].join(' '));
 return windows?['@echo off','rem Payalnik Studio: build and load for '+b.name+' (OSS CAD Suite on PATH)',...cmds.map(c=>c+' || exit /b 1')].join('\r\n')+'\r\n'
  :['#!/bin/sh','# Payalnik Studio: build and load for '+b.name+' (OSS CAD Suite on PATH)','set -e',...cmds].join('\n')+'\n';
}

/**
 * Icarus testbench for a scenario: 1 kHz clock (one clock per millisecond), no synchroniser,
 * the same set / wait / expect steps as the FBD simulator. Prints PASS or FAIL lines.
 */
export function verilogTestbench(p:Project,s:Scenario):string{
 const q=fpgaProject(p),byId=new Map(q.blocks.map(b=>[b.id,b]));
 const ins=q.blocks.filter(b=>b.kind==='input'),outs=q.blocks.filter(b=>b.kind==='output');
 const lines:string[]=[];
 s.steps.forEach((t,i)=>{
  const n=i+1;
  if(t.op==='set'){
   const b=byId.get(t.block);
   if(!b||b.kind!=='input')throw Error('FPGA scenario sets an input that is not a button: '+t.block);
   // The FBD simulator committed the previous evaluation before this input changed: one clock edge with time paused.
   lines.push('    commit;','    in_'+ident(b.id)+' = '+(t.value?"1'b1":"1'b0")+'; #1;');
  }else if(t.op==='wait')lines.push('    repeat ('+t.ms+') @(posedge clk); #1;');
  else{
   if(t.block===undefined)throw Error('FPGA scenario checks a variable: step '+n);
   const b=byId.get(t.block);if(!b)throw Error('Unknown block '+t.block);
   const sig=b.kind==='output'?'dut.out_'+ident(b.id):'dut.v_'+ident(b.id);
   const cond=t.value!==undefined?(typeof t.value==='boolean'?sig+' == '+(t.value?"1'b1":"1'b0"):'$signed('+sig+') == '+Math.trunc(t.value))
    :[t.min!==undefined?'$signed('+sig+') >= '+Math.ceil(t.min):'',t.max!==undefined?'$signed('+sig+') <= '+Math.floor(t.max):''].filter(Boolean).join(' && ')||'1';
   lines.push('    if (!('+cond+')) begin $display("FAIL step '+n+': '+t.block+' = %0d at %0d ms", '+(outputType(b.kind)==='number'?'$signed('+sig+')':sig)+', dut.ms); failed = failed + 1; end');
  }
 });
 return [
  '`timescale 1us/1ns',
  'module tb;',
  "  reg clk = 1'b0;",
  ...ins.map(b=>"  reg in_"+ident(b.id)+" = 1'b0;"),
  ...outs.map(b=>'  wire out_'+ident(b.id)+';'),
  '  integer failed = 0;',
  '  payalnik_logic #(.CLK_HZ(1000), .DEBOUNCE_MS(0), .SYNC(0)) dut (',
  ['    .clk(clk)',...ins.map(b=>'    .in_'+ident(b.id)+'(in_'+ident(b.id)+')'),...outs.map(b=>'    .out_'+ident(b.id)+'(out_'+ident(b.id)+')'),...(q.blocks.some(b=>isLinkKind(b.kind))?["    .link_rx(1'b1)",'    .link_tx()']:[])].join(',\n'),
  '  );',
  '  always #500 clk = !clk;',
  "  task commit; begin dut.pause = 1'b1; @(posedge clk); #1; dut.pause = 1'b0; end endtask",
  '  initial begin',
  '    #1;',
  ...lines,
  '    if (failed == 0) $display("PASS '+s.name.replace(/["\\]/g,'')+'"); else $display("FAILED '+s.name.replace(/["\\]/g,'')+'");',
  '    $finish;',
  '  end',
  'endmodule',
 ].join('\n')+'\n';
}

/** Everything for the board in one archive: Verilog, constraints, build scripts and testbenches. */
export function fpgaFiles(p:Project,cfg:FpgaConfig):{files:{name:string;data:string}[];warnings:string[]}{
 const warnings=validateFpgaPins(p,cfg),b=boardOf(cfg),x=b.vendor==='xilinx';
 const tests=(p.scenarios??[]).flatMap((s,i)=>{try{return [{name:'test/tb_'+(i+1)+'.v',data:verilogTestbench(p,s)}];}catch{warnings.push('Scenario not checked on FPGA: '+s.name);return [];}});
 const run=tests.map(t=>'iverilog -g2012 -o '+t.name.replace(/\.v$/,'.vvp')+' '+t.name+' payalnik_logic.v && vvp -n '+t.name.replace(/\.v$/,'.vvp'));
 return {warnings,files:[
  {name:'payalnik_logic.v',data:verilogLogic(p)},
  {name:'payalnik_top.v',data:verilogTop(p,cfg)},
  fpgaConstraints(p,cfg),
  ...(x?[{name:'payalnik_vivado.xdc',data:fpgaXdc(p,cfg,true)},{name:'build_vivado.tcl',data:vivadoTcl(cfg,true)}]:[]),
  {name:'build.sh',data:fpgaBuildScript(cfg)},
  {name:'build.bat',data:fpgaBuildScript(cfg,true)},
  ...tests,
  ...(tests.length?[{name:'test/run.sh',data:'#!/bin/sh\n# Scenario testbenches on Icarus Verilog (run from the archive folder)\nset -e\n'+run.join('\n')+'\n'}]:[]),
  {name:'README.txt',data:[
   'Payalnik Studio: FPGA project for '+b.name+' ('+b.device+')','',
   ...(x?['Open flow (openXC7: yosys, nextpnr-xilinx, Project X-Ray) in Docker, then openFPGALoader:',
     '  Linux/macOS: sh build.sh        Windows (Docker Desktop): build.bat',
     'The first build makes the chip database for the part (several minutes), kept in chipdb/.','',
     'Or AMD Vivado (free WebPACK covers the 7010 and 7020): vivado -mode batch -source build_vivado.tcl','',
     'Zynq: the PL is loaded over JTAG; set the boot jumper to JTAG so the processor does not reload it.']
    :['Build and load with the open toolchain (OSS CAD Suite: '+fpgaOpenSteps(cfg,true).map(s=>s.tool).join(', ')+' on PATH):',
     '  Linux/macOS: sh build.sh        Windows: build.bat',
     ...(b.flash?['openFPGALoader writes the configuration flash: the design stays after power-off.']:['openFPGALoader writes the SRAM: the design runs until power-off.'])]),'',
   ...(p.link?.transport==='uart'&&fpgaIo(fpgaProject(p)).some(x=>x.link)?['Link with a board (ESP32 and others): UART '+p.link.uart!.baud+' baud 8N1, network '+p.link.network+', the boards\' LINK frames.',
    '  Board TX -> pin_link_rx, pin_link_tx -> board RX, common ground, 3.3 V levels. Numbers on the FPGA are whole (a received fraction is dropped).','']:[]),
   'Scenario tests (Icarus Verilog): sh test/run.sh — every line must print PASS.','',
   'Files: payalnik_logic.v (the scheme), payalnik_top.v (board pins and clock), '+(x?'payalnik.xdc (pins), payalnik_vivado.xdc (pins and clock)':fpgaConstraints(p,cfg).name+' (pin constraints)')+'.',
  ].join('\n')+'\n'},
 ]};
}

/** Shape check for project files. */
export function validateFpgaConfig(v:unknown):FpgaConfig|undefined{
 if(v===undefined)return undefined;
 const o=v as Record<string,unknown>,c=o?.custom as Record<string,unknown>|undefined;
 const pin=(x:unknown)=>Number.isInteger(x)&&(x as number)>=0&&(x as number)<=999||typeof x==='string'&&(x===''||XILINX_BALL.test(x));
 const ok=typeof v==='object'&&v!==null&&!Array.isArray(v)&&isFpgaBoard(o.board)&&typeof o.pins==='object'&&o.pins!==null&&!Array.isArray(o.pins)
  &&Object.entries(o.pins as Record<string,unknown>).length<=256&&Object.entries(o.pins as Record<string,unknown>).every(([k,x])=>/^[A-Za-z][A-Za-z0-9_]*$/.test(k)&&pin(x))
  &&(o.debounceMs===undefined||Number.isInteger(o.debounceMs)&&(o.debounceMs as number)>=0&&(o.debounceMs as number)<=1000)
  &&(o.fast===undefined||Array.isArray(o.fast)&&o.fast.length<=256&&o.fast.every(x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]*$/.test(x)))
  &&(c===undefined||typeof c==='object'&&c!==null&&Object.hasOwn(ZYNQ_PARTS,c.part as string)&&typeof c.clockPin==='string'&&(c.clockPin===''||XILINX_BALL.test(c.clockPin))
   &&Number.isInteger(c.clockHz)&&(c.clockHz as number)>=1_000_000&&(c.clockHz as number)<=450_000_000&&['LVCMOS33','LVCMOS25','LVCMOS18'].includes(c.ioStandard as string)
   &&typeof c.cable==='string'&&/^[a-z0-9_]{1,24}$/.test(c.cable))&&(o.board!=='zynq_custom'||c!==undefined);
 if(!ok)throw Error('Invalid FPGA settings');
 return v as FpgaConfig;
}

export type FpgaReport={utilization:{name:string;used:number;available:number}[];fmax:{clock:string;achieved:number;constraint:number}[]};
/** nextpnr's --report JSON: resources in use (most used first; constants like VCC/GND/GSR left out) and the clock limits. */
export function parseNextpnrReport(text:string|null|undefined):FpgaReport|null{
 if(!text)return null;
 let j:unknown;try{j=JSON.parse(text);}catch{return null;}
 if(typeof j!=='object'||j===null)return null;
 const o=j as {utilization?:Record<string,{used?:unknown;available?:unknown}>;fmax?:Record<string,{achieved?:unknown;constraint?:unknown}>};
 const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
 const utilization=Object.entries(o.utilization??{}).map(([name,u])=>({name,used:num(u?.used),available:num(u?.available)})).filter(u=>u.used>0&&u.available>1)
  .sort((a,b)=>b.used/b.available-a.used/a.available);
 const fmax=Object.entries(o.fmax??{}).map(([clock,f])=>({clock,achieved:num(f?.achieved),constraint:num(f?.constraint)}));
 return {utilization,fmax};
}
/** Files the desktop build sends to the toolchain. */
export const fpgaBuildFiles=(p:Project,cfg:FpgaConfig):[string,string][]=>[['payalnik_logic.v',verilogLogic(p)],['payalnik_top.v',verilogTop(p,cfg)],
 (({name,data})=>[name,data] as [string,string])(fpgaConstraints(p,cfg))];
/** nextpnr's text log (nextpnr-xilinx has no JSON report): device utilisation and the clock's maximum frequency. */
export function parseNextpnrLog(text:string|null|undefined):FpgaReport|null{
 if(!text)return null;
 const utilization:FpgaReport['utilization']=[],fmax:FpgaReport['fmax']=[];
 const util=text.slice(text.lastIndexOf('Device utilisation:'));
 if(text.includes('Device utilisation:'))for(const m of util.matchAll(/^Info:\s+([A-Za-z0-9_]+):\s+(\d+)\s*\/\s*(\d+)/gm)){const used=Number(m[2]),available=Number(m[3]);if(used>0&&available>1&&!utilization.some(u=>u.name===m[1]))utilization.push({name:m[1],used,available});}
 for(const m of text.matchAll(/Max frequency for clock\s+'([^']+)':\s*([\d.]+) MHz \((PASS|FAIL) at ([\d.]+) MHz\)/g)){const i=fmax.findIndex(f=>f.clock===m[1]);const row={clock:m[1],achieved:Number(m[2]),constraint:Number(m[4])};if(i>=0)fmax[i]=row;else fmax.push(row);}
 if(!utilization.length&&!fmax.length)return null;
 utilization.sort((a,b)=>b.used/b.available-a.used/a.available);
 return {utilization,fmax};
}
