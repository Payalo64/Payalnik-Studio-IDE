// FPGA resource table check (stage 7): synthesises each block kind alone with Yosys, minus the
// same design without it, for Gowin and Xilinx, and compares with FPGA_COST (src/fpgaCost.ts).
// Prints the measured table; fails when an entry is off by more than max(4, 20 %).
// Needs build/core-check (npm run test:core) and yosys on PATH.
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const f=require('../build/core-check/fpga');
const {FPGA_COST}=require('../build/core-check/fpgaCost');
const {ports,inputType,outputType}=require('../build/core-check/core');
const {fastBlocks,isFastKind}=require('../build/core-check/fastBlocks');
const dir=path.join(__dirname,'..','build','fpga-cost');
fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
const blk=(id,kind,extra={})=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const SYNTH={gowin:'synth_gowin -top payalnik_logic',xilinx:'synth_xilinx -flatten -arch xc7 -top payalnik_logic'};
const CLASS={gowin:[[/^LUT[1-4]$|^ALU$/,'lut'],[/^DFF/,'ff'],[/^MULT|^PADD/,'dsp']],xilinx:[[/^LUT[1-6]$/,'lut'],[/^FD/,'ff'],[/^DSP48/,'dsp']]};
let n=0;
/** Yosys cell counts of a logic module with extra probe ports (so nothing is optimised away). */
function synth(vendor,project,probe,numbers){
 let v=f.verilogLogic(project);
 const extra=['  output wire [31:0] probe_ms',...numbers.map(id=>'  input wire signed [31:0] p_in_'+id),...(probe?['  output wire [31:0] probe']:[])];
 for(const id of numbers)v=v.replace(new RegExp('wire signed \\[31:0\\] v_'+id+' = [^;]+;'),'wire signed [31:0] v_'+id+' = p_in_'+id+';');
 v=v.replace('  input wire clk','  input wire clk,\n'+extra.join(',\n')).replace('  always @(posedge clk) begin','  assign probe_ms = ms;\n'+(probe?'  assign probe = '+probe+';\n':'')+'  always @(posedge clk) begin');
 const file=path.join(dir,'d'+(n++)+'.v'),stat=file+'.json';
 fs.writeFileSync(file,v);
 execFileSync('yosys',['-q','-p','read_verilog '+file+'; '+SYNTH[vendor]+'; tee -q -o '+stat+' stat -json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
 const j=JSON.parse(fs.readFileSync(stat,'utf8'));
 const cells=j.design?.num_cells_by_type??Object.values(j.modules??{})[0]?.num_cells_by_type??{};
 const c={lut:0,ff:0,dsp:0};
 for(const [t,k] of Object.entries(cells))for(const [re,cls] of CLASS[vendor])if(re.test(t)){c[cls]+=k;break;}
 return c;
}
/** One block of a kind with its sources: BOOL inputs from input blocks, NUM inputs from module ports. */
function design(kind){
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
for(const vendor of ['gowin','xilinx']){
 const base=synth(vendor,{version:1,blocks:[],wires:[]},null,[]);
 measured[vendor]={base,kinds:{}};
 for(const kind of f.fpgaKinds()){
  if(['output','constant','number'].includes(kind)){measured[vendor].kinds[kind]={lut:0,ff:0,dsp:0};continue;}
  const d=design(kind);
  const a=synth(vendor,d.with,d.probe,d.numbers),b=synth(vendor,d.without,d.probeBase,d.numbers);
  measured[vendor].kinds[kind]={lut:Math.max(0,a.lut-b.lut),ff:Math.max(0,a.ff-b.ff),dsp:Math.max(0,a.dsp-b.dsp)};
 }
 const table=FPGA_COST[vendor];
 const off=(x,y)=>Math.abs(x-y)>Math.max(4,0.2*Math.max(x,y));
 const check=(name,want,got)=>{if(!want||off(want.lut,got.lut)||off(want.ff,got.ff)||want.dsp!==got.dsp){console.error('FAIL '+vendor+' '+name+': table '+JSON.stringify(want)+', Yosys '+JSON.stringify(got));failures++;}};
 check('base',table.base,base);
 for(const [k,c] of Object.entries(measured[vendor].kinds))check(k,table.kinds[k],c);
}
const lit=c=>'{lut:'+c.lut+',ff:'+c.ff+',dsp:'+c.dsp+'}';
console.log('Measured FPGA_COST:\n'+Object.entries(measured).map(([v,t])=>' '+v+':{base:'+lit(t.base)+',kinds:{'+Object.entries(t.kinds).map(([k,c])=>k+':'+lit(c)).join(',')+'}},').join('\n'));
console.log(failures+' entries off');
process.exit(failures?1:0);
