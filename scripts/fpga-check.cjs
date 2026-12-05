// FPGA check (stage 7): every example that fits the FPGA becomes Verilog; each of its scenarios
// runs on Icarus Verilog against the generated logic (the same steps the FBD simulator passes),
// and Yosys synthesises the board top for the Tang Nano 9K and 20K.
// Needs build/core-check (npm run test:core). Without iverilog/yosys it only generates, unless
// --require-tools is given (CI).
const fs=require('fs'),path=require('path'),{execFileSync,spawnSync}=require('child_process');
const {examples}=require('../build/core-check/examples');
const f=require('../build/core-check/fpga');
const {runScenario}=require('../build/core-check/scenarios');
const require_tools=process.argv.includes('--require-tools');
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
  const cfg={board,pins:{}};cfg.pins=f.fpgaAutoPins(e.project,cfg);
  let top;try{top=f.verilogTop(e.project,cfg);}catch(err){console.log('skip '+e.id+' on '+board+': '+err.message);continue;}
  const bd=path.join(dir,board);fs.mkdirSync(bd,{recursive:true});
  fs.writeFileSync(path.join(bd,'payalnik_top.v'),top);
  fs.writeFileSync(path.join(bd,'payalnik.cst'),f.fpgaCst(e.project,cfg));
  if(!yosys)continue;
  const log=execFileSync('yosys',['-q','-p','read_verilog '+path.join(dir,'payalnik_logic.v')+' '+path.join(bd,'payalnik_top.v')+'; synth_gowin -top payalnik_top -json '+path.join(bd,'payalnik.json')+'; stat'],{encoding:'utf8'});
  const cells=/Number of cells:\s+(\d+)/.exec(log)?.[1];
  console.log('synth '+e.id+' on '+board+(cells?': '+cells+' cells':''));
 }
}
console.log(designs+' FPGA designs, '+scenarios+' scenarios'+(iverilog?'':' (generated only: no iverilog)')+', '+failures+' failures');
if(designs<5){console.error('Too few FPGA examples');process.exit(1);}
process.exit(failures?1:0);
