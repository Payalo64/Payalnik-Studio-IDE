// FPGA resource table check (stage 7): synthesises each block kind alone with the desktop build's
// Yosys, minus the same design without it, and compares with FPGA_COST (src/fpgaCost.ts).
//   --suite <OSS CAD Suite folder>: Gowin, iCE40 and ECP5, with the pinned OSS CAD Suite (fpga_tools.rs);
//   --openxc7: Xilinx, with the Yosys of the pinned openXC7 image (Docker).
// Prints the measured table; fails when an entry is off by more than max(4, 20 %).
// Needs build/core-check (npm run test:core).
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const f=require('../build/core-check/fpga');
const {FPGA_COST}=require('../build/core-check/fpgaCost');
const {ports,inputType,outputType}=require('../build/core-check/core');
const {fastBlocks,isFastKind}=require('../build/core-check/fastBlocks');
const {isLinkKind}=require('../build/core-check/link');
const dir=path.join(__dirname,'..','build','fpga-cost');
fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
const blk=(id,kind,extra={})=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
// The same synthesis as the desktop build (fpga_tools.rs / openxc7Commands).
const SYNTH={gowin:'synth_gowin -top payalnik_logic',ice40:'synth_ice40 -dsp -top payalnik_logic',ecp5:'synth_ecp5 -top payalnik_logic',xilinx:'synth_xilinx -flatten -abc9 -arch xc7 -top payalnik_logic'};
const suiteAt=process.argv.indexOf('--suite'),suite=suiteAt>0?path.resolve(process.argv[suiteAt+1]):null;
const keys=suite?['gowin','ice40','ecp5']:process.argv.includes('--openxc7')?['xilinx']:null;
let vendor;
if(!keys){console.error('usage: fpga-cost.cjs --suite <OSS CAD Suite> | --openxc7');process.exit(2);}
function yosys(script){
 if(suite)return execFileSync(path.join(suite,'bin','yosys'),['-q','-p',script],{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe'],
  env:{...process.env,PATH:path.join(suite,'bin')+path.delimiter+process.env.PATH,YOSYSHQ_ROOT:suite}});
 return execFileSync('docker',['run','--rm','-v',dir+':/work','-w','/work',f.OPENXC7_IMAGE,'yosys','-q','-p',script],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
}
// Cell type → resource (and how many of it the cell takes).
const CLASS={gowin:[[/^LUT[1-4]$|^ALU$/,'lut',1],[/^DFF/,'ff',1],[/^MULT|^PADD/,'dsp',1]],xilinx:[[/^LUT[1-6]$/,'lut',1],[/^FD/,'ff',1],[/^DSP48/,'dsp',1]],
 ice40:[[/^SB_LUT4$/,'lut',1],[/^SB_DFF/,'ff',1],[/^SB_MAC16$/,'dsp',1]],ecp5:[[/^LUT4$/,'lut',1],[/^CCU2C$/,'lut',2],[/^TRELLIS_FF$/,'ff',1],[/^MULT18X18D$/,'dsp',1]]};
let n=0;
/** Yosys cell counts of a logic module with extra probe ports (so nothing is optimised away). */
function synth(project,probe,numbers){
 let v=f.verilogLogic(project);
 const extra=['  output wire [31:0] probe_ms',...numbers.map(id=>'  input wire signed [31:0] p_in_'+id),...(probe?['  output wire [63:0] probe']:[])];
 for(const id of numbers)v=v.replace(new RegExp('wire signed \\[31:0\\] v_'+id+' = [^;]+;'),'wire signed [31:0] v_'+id+' = p_in_'+id+';');
 v=v.replace('  input wire clk','  input wire clk,\n'+extra.join(',\n')).replace('  always @(posedge clk) begin','  assign probe_ms = ms;\n'+(probe?'  assign probe = '+probe+';\n':'')+'  always @(posedge clk) begin');
 const name='d'+(n++)+'.v';
 fs.writeFileSync(path.join(dir,name),v);
 yosys('read_verilog '+name+'; '+SYNTH[vendor]+'; tee -q -o '+name+'.json stat -json');
 const j=JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
 const cells=j.design?.num_cells_by_type??Object.values(j.modules??{})[0]?.num_cells_by_type??{};
 const c={lut:0,ff:0,dsp:0};
 for(const [t,k] of Object.entries(cells))for(const [re,cls,w] of CLASS[vendor])if(re.test(t)){c[cls]+=k*w;break;}
 return c;
}
/** One block of a kind with its sources: BOOL inputs from input blocks, NUM inputs from module ports. */
// The link engine (UART, frames, conversions) is shared: a link block is measured on top of a design
// that already has one receiver and one sender, and the engine is what that design adds.
const LINK={transport:'uart',network:1,uart:{tx:1,rx:3,baud:115200}};
const ENGINE=[blk('r0','linkRecv',{number:7}),blk('n9','number',{number:9}),blk('s0','linkSend',{number:8,interval:1000})];
const ENGINE_WIRES=[{source:'n9',target:'s0',port:'a'}];
function design(kind){
 if(isLinkKind(kind)){
  const extra=kind==='linkSend'?[blk('n0','number',{number:5}),blk('x',kind,{number:3,interval:1000})]:[blk('x',kind,{number:3,interval:1000})];
  const wires=kind==='linkSend'?[{source:'n0',target:'x',port:'a'}]:[];
  return {with:{version:1,link:LINK,blocks:[...ENGINE,...extra],wires:[...ENGINE_WIRES,...wires]},without:{version:1,link:LINK,blocks:ENGINE,wires:ENGINE_WIRES},
   numbers:kind==='linkSend'?['n9','n0']:['n9'],numbersBase:['n9'],probe:kind==='linkSend'?'v_r0':'{v_r0, v_x}',probeBase:'v_r0'};
 }
 const extra={};
 if(isFastKind(kind))for(const prm of fastBlocks[kind].params)extra[prm.field]=prm.default;
 if(kind==='input')return {with:{version:1,blocks:[blk('x','input')],wires:[]},without:{version:1,blocks:[],wires:[]},numbers:[],probe:'v_x',probeBase:null};
 const srcs=ports(kind).map((port,i)=>inputType(kind)==='number'?blk('n'+i,'number',{number:5+i}):blk('s'+i,'input'));
 const wires=ports(kind).map((port,i)=>({source:srcs[i].id,target:'x',port}));
 const numbers=srcs.filter(s=>s.kind==='number').map(s=>s.id);
 const bools=srcs.filter(s=>s.kind==='input').map(s=>'v_'+s.id);
 const block=blk('x',kind,extra);
 return {with:{version:1,blocks:[...srcs,block],wires},without:{version:1,blocks:srcs,wires:[]},numbers,
  probe:outputType(kind)?'v_x':null,probeBase:bools.length?'{'+bools.join(', ')+'}':null};
}
const measured={};
let failures=0;
for(vendor of keys){
 const base=synth({version:1,blocks:[],wires:[]},null,[]);
 measured[vendor]={base,kinds:{}};
 for(const kind of f.fpgaKinds()){
  if(['output','constant','number'].includes(kind)){measured[vendor].kinds[kind]={lut:0,ff:0,dsp:0};continue;}
  const d=design(kind);
  const a=synth(d.with,d.probe,d.numbers),b=synth(d.without,d.probeBase,d.numbersBase??d.numbers);
  measured[vendor].kinds[kind]={lut:Math.max(0,a.lut-b.lut),ff:Math.max(0,a.ff-b.ff),dsp:Math.max(0,a.dsp-b.dsp)};
 }
 const e=synth({version:1,link:LINK,blocks:ENGINE,wires:ENGINE_WIRES},'v_r0',['n9']),k=measured[vendor].kinds;
 measured[vendor].link={lut:Math.max(0,e.lut-base.lut-k.linkRecv.lut-k.linkSend.lut),ff:Math.max(0,e.ff-base.ff-k.linkRecv.ff-k.linkSend.ff),dsp:Math.max(0,e.dsp-base.dsp)};
 const table=FPGA_COST[vendor];
 const off=(x,y)=>Math.abs(x-y)>Math.max(4,0.2*Math.max(x,y));
 const check=(name,want,got)=>{if(!want||off(want.lut,got.lut)||off(want.ff,got.ff)||want.dsp!==got.dsp){console.error('FAIL '+vendor+' '+name+': table '+JSON.stringify(want)+', Yosys '+JSON.stringify(got));failures++;}};
 check('base',table.base,base);
 check('link',table.link,measured[vendor].link);
 for(const [k,c] of Object.entries(measured[vendor].kinds))check(k,table.kinds[k],c);
}
const lit=c=>'{lut:'+c.lut+',ff:'+c.ff+',dsp:'+c.dsp+'}';
console.log('Measured FPGA_COST:\n'+Object.entries(measured).map(([v,t])=>' '+v+':{base:'+lit(t.base)+',link:'+lit(t.link)+',kinds:{'+Object.entries(t.kinds).map(([k,c])=>k+':'+lit(c)).join(',')+'}},').join('\n'));
console.log(failures+' entries off');
process.exit(failures?1:0);
