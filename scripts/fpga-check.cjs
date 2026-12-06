// FPGA check (stage 7): every example that fits the FPGA becomes Verilog; each of its scenarios
// runs on Icarus Verilog against the generated logic (the same steps the FBD simulator passes),
// and Yosys synthesises the board top for the Tang Nano 9K and 20K and the Zynq-7010/7020 boards.
// Needs build/core-check (npm run test:core). Without iverilog/yosys it only generates, unless
// --require-tools is given (CI).
const fs=require('fs'),path=require('path'),{execFileSync,spawnSync}=require('child_process');
const {examples}=require('../build/core-check/examples');
const f=require('../build/core-check/fpga');
const {runScenario}=require('../build/core-check/scenarios');
const {fpgaEstimate}=require('../build/core-check/fpgaCost');
const require_tools=process.argv.includes('--require-tools');
// --pnr <OSS CAD Suite folder>: place, route and pack like the desktop build (fpga_tools.rs).
const pnrAt=process.argv.indexOf('--pnr'),suite=pnrAt>0?process.argv[pnrAt+1]:null;
const PNR_EXAMPLES=new Set(['ton-relay','blink','two-motors','parts-counter','fast-blocks']);
// --openxc7 <chip database folder>: the open Zynq flow in the pinned openXC7 image (Docker), like
// the desktop build; the chip databases are kept in that folder between runs.
const xcAt=process.argv.indexOf('--openxc7'),xcdb=xcAt>0?path.resolve(process.argv[xcAt+1]):null;
const XC_BOARDS=new Set(['zybo_z7_10','pynq_z2']),XC_EXAMPLES=new Set(['blink','fast-blocks']);
const BOARDS={tangnano9k:['GW1NR-LV9QN88PC6/I5','GW1N-9C'],tangnano20k:['GW2AR-LV18QN88C8/I7','GW2A-18C']};
const has=t=>spawnSync(t,['-V'],{stdio:'ignore'}).status!==null||spawnSync(t,['--version'],{stdio:'ignore'}).status!==null;
const iverilog=has('iverilog'),yosys=has('yosys');
if(require_tools&&(!iverilog||!yosys)){console.error('iverilog and yosys are required');process.exit(1);}
const root=path.join(__dirname,'..','build','fpga');
fs.rmSync(root,{recursive:true,force:true});
let failures=0,scenarios=0,designs=0;
for(const e of examples){
 if(f.fpgaUnsupported(e.project).length)continue;
 designs++;
 const dir=path.join(root,e.id);fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'payalnik_logic.v'),f.verilogLogic(e.project));
 for(const [n,s] of (e.project.scenarios??[]).entries()){
  // The FBD simulator must pass first: the Verilog is compared with a scenario that is right.
  if(!runScenario(e.project,s).passed){console.error('FBD scenario fails: '+e.id+' / '+s.name);failures++;continue;}
  const tb=path.join(dir,'tb_'+n+'.v');
  fs.writeFileSync(tb,f.verilogTestbench(e.project,s));
  scenarios++;
  if(!iverilog)continue;
  const out=path.join(dir,'tb_'+n+'.vvp');
  execFileSync('iverilog',['-g2012','-Wall','-o',out,tb,path.join(dir,'payalnik_logic.v')],{stdio:'inherit'});
  const r=execFileSync('vvp',['-n',out],{encoding:'utf8'});
  const ok=r.split('\n').some(l=>l.startsWith('PASS '));
  console.log((ok?'ok   ':'FAIL ')+e.id+' / '+s.name+(ok?'':'\n'+r.trim()));
  if(!ok)failures++;
 }
 for(const board of Object.keys(f.fpgaBoards)){
  if(board==='zynq_custom')continue;
  const xilinx=f.fpgaBoards[board].vendor==='xilinx';
  const cfg={board,pins:{}};cfg.pins=f.fpgaAutoPins(e.project,cfg);
  let top;try{top=f.verilogTop(e.project,cfg);}catch(err){console.log('skip '+e.id+' on '+board+': '+err.message);continue;}
  const bd=path.join(dir,board);fs.mkdirSync(bd,{recursive:true});
  fs.writeFileSync(path.join(bd,'payalnik_top.v'),top);
  if(xilinx)fs.writeFileSync(path.join(bd,'payalnik.xdc'),f.fpgaXdc(e.project,cfg));
  else fs.writeFileSync(path.join(bd,'payalnik.cst'),f.fpgaCst(e.project,cfg));
  fs.copyFileSync(path.join(dir,'payalnik_logic.v'),path.join(bd,'payalnik_logic.v'));
  if(xilinx&&xcdb&&XC_BOARDS.has(board)&&XC_EXAMPLES.has(e.id)){
   const b=f.fpgaBoards[board];
   const r=spawnSync('docker',['run','--rm','-v',bd+':/work','-v',xcdb+':/work/chipdb','-w','/work',f.OPENXC7_IMAGE,'sh','-c',f.openxc7Commands(b.device,f.fpgaLogicHz(b)/1e6).join(' && ')],{encoding:'utf8',maxBuffer:64<<20});
   const bit=path.join(bd,'payalnik.bit'),size=fs.existsSync(bit)?fs.statSync(bit).size:0;
   const rep=fs.existsSync(path.join(bd,'nextpnr.log'))?f.parseNextpnrLog(fs.readFileSync(path.join(bd,'nextpnr.log'),'utf8')):null;
   if(r.status!==0||!rep||!rep.utilization.length||!rep.fmax.length||!rep.fmax.some(x=>x.clock==='lclk')||rep.fmax.some(x=>x.achieved<x.constraint)||size<100000){console.error('FAIL openxc7 '+e.id+' on '+board+'\n'+((r.stdout??'')+(r.stderr??'')).slice(-6000));failures++;continue;}
   const est=fpgaEstimate(e.project,b).total;
   console.log('xc7  '+e.id+' on '+board+': '+rep.utilization.map(u=>u.name+' '+u.used+'/'+u.available).join(', ')+'; fmax '+rep.fmax.map(x=>x.achieved.toFixed(1)).join(', ')+' MHz; bitstream '+size+' B; estimate '+est.lut+' LUT, '+est.ff+' FF');
   continue;
  }
  if(!xilinx&&suite&&PNR_EXAMPLES.has(e.id)){
   // The same steps and arguments as the desktop build.
   const env={...process.env,PATH:path.join(suite,'bin')+path.delimiter+path.join(suite,'lib')+path.delimiter+process.env.PATH,YOSYSHQ_ROOT:suite};
   const run=(tool,args)=>execFileSync(path.join(suite,'bin',tool),args,{cwd:bd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
   const [device,family]=BOARDS[board];
   run('yosys',['-q','-l','yosys.log','-p','read_verilog payalnik_logic.v payalnik_top.v; synth_gowin -top payalnik_top -json payalnik.json; tee -o stat.txt stat']);
   run('nextpnr-himbaechel',['--json','payalnik.json','--write','payalnik_pnr.json','--device',device,'--vopt','family='+family,'--vopt','cst=payalnik.cst','--freq','27','--report','report.json']);
   run('gowin_pack',['-d',family,'-o','payalnik.fs','payalnik_pnr.json']);
   const r=f.parseNextpnrReport(fs.readFileSync(path.join(bd,'report.json'),'utf8'));
   const size=fs.statSync(path.join(bd,'payalnik.fs')).size;
   if(!r||!r.utilization.length||!r.fmax.length||r.fmax.some(x=>x.achieved<x.constraint)||size<1000){console.error('FAIL pnr '+e.id+' on '+board);failures++;continue;}
   // The resource estimate (fpgaCost.ts) against place and route: LUT4 + ALU and flip-flops within 50 %.
   const est=fpgaEstimate(e.project,f.fpgaBoards[board]).total,used=n=>r.utilization.filter(u=>n.includes(u.name)).reduce((s,u)=>s+u.used,0);
   const lut=used(['LUT4','ALU']),ff=used(['DFF']),far=(a,b)=>Math.abs(a-b)>0.5*b;
   console.log('pnr  '+e.id+' on '+board+': '+r.utilization.map(u=>u.name+' '+u.used+'/'+u.available).join(', ')+'; fmax '+r.fmax.map(x=>x.achieved.toFixed(1)).join(', ')+' MHz; bitstream '+size+' B; estimate '+est.lut+'/'+lut+' LUT, '+est.ff+'/'+ff+' FF');
   if(far(est.lut,lut)||far(est.ff,ff)){console.error('FAIL estimate '+e.id+' on '+board);failures++;}
   continue;
  }
  if(!yosys||xcdb||suite)continue;
  const synth=xilinx?'synth_xilinx -flatten -arch xc7 -top payalnik_top':'synth_gowin -top payalnik_top';
  execFileSync('yosys',['-q','-p','read_verilog '+path.join(dir,'payalnik_logic.v')+' '+path.join(bd,'payalnik_top.v')+'; '+synth+'; write_json '+path.join(bd,'payalnik.json')],{encoding:'utf8'});
  console.log('synth '+e.id+' on '+board);
 }
}
console.log(designs+' FPGA designs, '+scenarios+' scenarios'+(iverilog?'':' (generated only: no iverilog)')+', '+failures+' failures');
if(designs<5){console.error('Too few FPGA examples');process.exit(1);}
process.exit(failures?1:0);
