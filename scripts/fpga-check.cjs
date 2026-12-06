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
const {linkFrame,parseLinkStream}=require('../build/core-check/link');
// ESP32 + FPGA hybrid: the FPGA on the boards' UART link. Receives channel 3, sends channel 3 + 1 on
// channel 5, and shows on a LED whether channel 3 is alive. Synthesised and placed like an example,
// and checked bit by bit on Icarus below.
const blk=(id,kind,extra={})=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const LINK_DEMO={id:'link-hybrid',project:{version:1,link:{transport:'uart',network:7,uart:{tx:1,rx:3,baud:115200}},
 blocks:[blk('r','linkRecv',{number:3}),blk('al','linkAlive',{number:3,interval:150}),blk('one','number',{number:1}),blk('sum','add'),blk('s','linkSend',{number:5,interval:100}),blk('o','output')],
 wires:[{source:'r',target:'sum',port:'a'},{source:'one',target:'sum',port:'b'},{source:'sum',target:'s',port:'a'},{source:'al',target:'o',port:'a'}]}};
const require_tools=process.argv.includes('--require-tools');
// --pnr <OSS CAD Suite folder>: place, route and pack like the desktop build (fpga_tools.rs).
const pnrAt=process.argv.indexOf('--pnr'),suite=pnrAt>0?process.argv[pnrAt+1]:null;
const PNR_EXAMPLES=new Set(['ton-relay','blink','two-motors','parts-counter','fast-blocks','link-hybrid']);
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
for(const e of [...examples,LINK_DEMO]){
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
  // On Zynq the link takes header balls typed by hand (the boards list only LEDs, buttons and switches).
  const cfg={board,pins:xilinx&&e.id==='link-hybrid'?{link_rx:'Y18',link_tx:'Y19'}:{}};cfg.pins=f.fpgaAutoPins(e.project,cfg);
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
if(iverilog)failures+=linkCheck();
/** The link on Icarus: frames from an ESP32 in, frames to it out, checked with link.ts (the boards' rules). */
function linkCheck(){
 const p=LINK_DEMO.project,dir=path.join(root,'link-tb');fs.mkdirSync(dir,{recursive:true});
 const CLK=2764800,BIT=1e9/115200;
 const bytes=f=>Array.from(f);
 const bad=bytes(linkFrame(7,3,100));bad[8]^=1;
 // [bytes to send, expected channel 3 value, expected alive]
 const steps=[[bytes(linkFrame(7,3,41.7)),41,1],[bad,41,1],[bytes(linkFrame(8,3,100)),41,1],[[0xA5,...bytes(linkFrame(7,3,-5.5))],-5,1],
  [bytes(linkFrame(7,3,3e9)),2147483647,1],[bytes(linkFrame(7,3,-3e9)),-2147483648,1],[bytes(linkFrame(7,3,16777217)),16777216,1],[bytes(linkFrame(7,3,0.001)),0,1]];
 const tb=['`timescale 1ns/1ps','module tb;',"  reg clk = 1'b0; reg rx = 1'b1; wire tx; wire out_o;",
  '  payalnik_logic #(.CLK_HZ('+CLK+')) dut (.clk(clk), .out_o(out_o), .link_rx(rx), .link_tx(tx));',
  '  always #'+(1e9/CLK/2).toFixed(3)+' clk = !clk;',
  '  task send(input [7:0] b); integer i; begin rx = 1\'b0; #'+BIT.toFixed(3)+'; for (i = 0; i < 8; i = i + 1) begin rx = b[i]; #'+BIT.toFixed(3)+'; end rx = 1\'b1; #'+BIT.toFixed(3)+'; end endtask',
  '  integer k; reg [7:0] c;',
  '  initial forever begin @(negedge tx); #'+(BIT*1.5).toFixed(3)+'; for (k = 0; k < 8; k = k + 1) begin c[k] = tx; #'+BIT.toFixed(3)+'; end $display("TX %02x", c); end',
  '  initial begin','    #2000000;',
  // 60 ms apart: a sender waits 50 ms after a frame before it sends a change.
  ...steps.flatMap(([b])=>[...b.map(x=>'    send(8\'h'+x.toString(16).padStart(2,'0')+');'),'    #3000000;','    $display("R %0d %0d", $signed(dut.v_r), out_o);','    #57000000;']),
  '    #250000000;','    $display("R %0d %0d", $signed(dut.v_r), out_o);','    $finish;','  end','endmodule'].join('\n')+'\n';
 fs.writeFileSync(path.join(dir,'tb.v'),tb);fs.writeFileSync(path.join(dir,'payalnik_logic.v'),f.verilogLogic(p));
 execFileSync('iverilog',['-g2012','-Wall','-o',path.join(dir,'tb.vvp'),path.join(dir,'tb.v'),path.join(dir,'payalnik_logic.v')],{stdio:'inherit'});
 const out=execFileSync('vvp',['-n',path.join(dir,'tb.vvp')],{encoding:'utf8'}).split('\n');
 const rs=out.filter(l=>l.startsWith('R ')).map(l=>l.split(' ').slice(1).map(Number));
 const want=[...steps.map(s=>[s[1],s[2]]),[0,0]];
 const tx=parseLinkStream(out.filter(l=>l.startsWith('TX ')).map(l=>parseInt(l.slice(3),16)),7);
 const sent=new Set(tx.filter(x=>x.channel===5).map(x=>x.value));
 // channel 3 + 1 as the FPGA sends it: a 32-bit sum (wrapping), then the nearest float32.
 const expSent=[0,41,-5,2147483647,-2147483648,16777216].map(v=>Math.fround((v+1)|0));
 const txBytes=out.filter(l=>l.startsWith('TX ')).length;
 let fail=0;
 const check=(ok,what)=>{console.log((ok?'ok   ':'FAIL ')+'link / '+what);if(!ok)fail++;};
 check(JSON.stringify(rs)===JSON.stringify(want),'receive: '+JSON.stringify(rs));
 check(expSent.every(v=>sent.has(v)),'send: '+[...sent].join(', '));
 check(txBytes>0&&txBytes%9===0&&tx.length===txBytes/9,'every sent frame valid ('+tx.length+' frames)');
 check(tx.length>=8,'repeats every 100 ms ('+tx.length+' frames in 0.73 s)');
 return fail;
}
console.log(designs+' FPGA designs, '+scenarios+' scenarios'+(iverilog?'':' (generated only: no iverilog)')+', '+failures+' failures');
if(designs<5){console.error('Too few FPGA examples');process.exit(1);}
process.exit(failures?1:0);
