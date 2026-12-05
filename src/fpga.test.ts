import {describe,it,expect} from 'vitest';
import {fpgaBuildFiles,parseNextpnrReport,fpgaAutoPins,fpgaBoards,fpgaBuildScript,fpgaCst,fpgaFiles,fpgaSupported,fpgaUnsupported,validateFpgaConfig,validateFpgaPins,verilogLogic,verilogTestbench,verilogTop,type FpgaConfig} from './fpga';
import type {Block,Kind,Project} from './core';
import {examples} from './examples';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {localize} from './messages';

const b=(id:string,kind:Kind,extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const ton:Project={version:1,blocks:[b('btn','input',{pin:2}),b('t','timer',{interval:3000}),b('lamp','output',{pin:13})],wires:[{source:'btn',target:'t',port:'a'},{source:'t',target:'lamp',port:'a'}],
 scenarios:[{name:'TON',steps:[{op:'set',block:'btn',value:true},{op:'wait',ms:2990},{op:'expect',block:'lamp',value:false},{op:'wait',ms:10},{op:'expect',block:'lamp',value:true}]}]};
const cfg:FpgaConfig={board:'tangnano9k',pins:{btn:3,lamp:10}};

describe('FPGA target',()=>{
 it('turns the scheme into Verilog with a millisecond time base',()=>{
  const v=verilogLogic(ton);
  for(const s of ['module payalnik_logic #(','input wire in_btn','output wire out_lamp','localparam integer TICKS = CLK_HZ / 1000 > 0 ? CLK_HZ / 1000 : 1;',
   'wire v_btn = SYNC ? db_btn : in_btn;',"wire [31:0] stn_t = (v_btn && !run_t) ? ms : st_t;","wire v_t = v_btn && (ms - stn_t) >= 32'd3000;",'assign out_lamp = v_t;',
   'sy_btn <= {sy_btn[0], in_btn};','run_t <= v_btn;',"reg pause = 1'b0;","if (!pause) begin if (tick)",'endmodule'])expect(v).toContain(s);
  expect(v.indexOf('wire v_btn')).toBeLessThan(v.indexOf('wire v_t'));
 });
 it('wraps the board: clock, active-low LEDs and buttons, constraints and scripts',()=>{
  const top=verilogTop(ton,cfg);
  expect(top).toContain('.in_btn(!pin_btn)');
  expect(top).toContain('assign pin_lamp = !q_lamp;');
  expect(top).toContain('.CLK_HZ(27000000)');
  const cst=fpgaCst(ton,cfg);
  expect(cst).toContain('IO_LOC "clk" 52;');
  expect(cst).toContain('IO_LOC "pin_btn" 3;\nIO_PORT "pin_btn" IO_TYPE=LVCMOS18 PULL_MODE=UP;');
  expect(cst).toContain('IO_LOC "pin_lamp" 10;');
  const big=verilogTop(ton,{board:'tangnano20k',pins:{btn:88,lamp:15}});
  expect(big).toContain('.in_btn(pin_btn)');
  const sh=fpgaBuildScript(cfg);
  expect(sh).toContain('synth_gowin -top payalnik_top');
  expect(sh).toContain('--device GW1NR-LV9QN88PC6/I5 --vopt family=GW1N-9C');
  expect(sh).toContain('gowin_pack -d GW1N-9C');
  expect(sh).toContain('openFPGALoader -b tangnano9k payalnik.fs');
  expect(fpgaBuildScript({board:'tangnano20k',pins:{}},true)).toContain('--vopt family=GW2A-18C --vopt cst=payalnik.cst || exit /b 1');
 });
 it('writes scenario testbenches at one clock per millisecond',()=>{
  const tb=verilogTestbench(ton,ton.scenarios![0]);
  expect(tb).toContain('payalnik_logic #(.CLK_HZ(1000), .DEBOUNCE_MS(0), .SYNC(0)) dut');
  expect(tb).toContain("    commit;\n    in_btn = 1'b1; #1;");
  expect(tb).toContain("task commit; begin dut.pause = 1'b1; @(posedge clk); #1; dut.pause = 1'b0; end endtask");
  expect(tb).toContain('repeat (2990) @(posedge clk); #1;');
  expect(tb).toContain("if (!(dut.out_lamp == 1'b1))");
  expect(tb).toContain('$display("PASS TON")');
  expect(()=>verilogTestbench(ton,{name:'x',steps:[{op:'set',block:'t',value:true}]})).toThrow('not a button');
 });
 it('checks pins against the board',()=>{
  expect(validateFpgaPins(ton,cfg)).toEqual([]);
  expect(()=>validateFpgaPins(ton,{...cfg,pins:{btn:3}})).toThrow('FPGA pin not set: lamp');
  expect(()=>validateFpgaPins(ton,{...cfg,pins:{btn:10,lamp:11}})).toThrow('FPGA pin does not fit the block: btn');
  expect(()=>validateFpgaPins(ton,{...cfg,pins:{btn:3,lamp:3}})).toThrow();
  expect(()=>validateFpgaPins(ton,{...cfg,pins:{btn:3,lamp:99}})).toThrow('FPGA pin not on the board: lamp');
  expect(fpgaAutoPins(ton,{board:'tangnano9k',pins:{}})).toEqual({btn:3,lamp:10});
  expect(fpgaAutoPins(ton,{board:'tangnano20k',pins:{gone:5}})).toEqual({btn:88,lamp:15});
  expect(localize('FPGA pin not set: lamp')).toContain('пін ПЛІС');
 });
 it('marks blocks without hardware and refuses fractions',()=>{
  for(const k of ['and','sr','tof','tp','blink','clock','toggle','counter','counterUD','add','greater','boolToNumber'] as Kind[])expect(fpgaSupported(k)).toBe(true);
  for(const k of ['adc','pwm','divide','sqrt','pid','lowPass','ds18b20Temp','servo'] as Kind[])expect(fpgaSupported(k)).toBe(false);
  const dimmer=examples.find(e=>e.id==='dimmer')!.project;
  expect(fpgaUnsupported(dimmer).map(x=>x.kind)).toContain('adc');
  expect(()=>verilogLogic(dimmer)).toThrow('Block not available on FPGA');
  expect(()=>verilogLogic({version:1,blocks:[b('n','number',{number:1.5}),b('g','greater'),b('z','number',{number:0}),b('o','output')],wires:[{source:'n',target:'g',port:'a'},{source:'z',target:'g',port:'b'},{source:'g',target:'o',port:'a'}]})).toThrow('whole numbers');
 });
 it('covers the logic examples, macros included',()=>{
  const ok=examples.filter(e=>fpgaUnsupported(e.project).length===0).map(e=>e.id);
  for(const id of ['button-led','ton-relay','blink','parts-counter','two-motors'])expect(ok).toContain(id);
  const two=verilogLogic(examples.find(e=>e.id==='two-motors')!.project);
  expect(two).toContain('q_m1_latch');
  expect(two).toContain('q_m2_latch');
  for(const id of ok)for(const s of examples.find(e=>e.id===id)!.project.scenarios??[])expect(verilogTestbench(examples.find(e=>e.id===id)!.project,s)).toContain('PASS');
 });
 it('packs the archive and keeps settings in the project file',()=>{
  const {files,warnings}=fpgaFiles(ton,cfg);
  expect(warnings).toEqual([]);
  expect(files.map(f=>f.name)).toEqual(['payalnik_logic.v','payalnik_top.v','payalnik.cst','build.sh','build.bat','test/tb_1.v','test/run.sh','README.txt']);
  const text=serializeProject({...emptyDoc(),logic:{...ton,fpga:cfg}},'uno','test');
  expect(parseProject(text).doc.logic.fpga).toEqual(cfg);
  expect(validateFpgaConfig(undefined)).toBeUndefined();
  for(const bad of [{board:'nano',pins:{}},{board:'tangnano9k',pins:{x:-1}},{board:'tangnano9k',pins:{'1x':3}},{board:'tangnano9k',pins:{},debounceMs:5000}])expect(()=>validateFpgaConfig(bad)).toThrow('Invalid FPGA settings');
  expect(Object.values(fpgaBoards).every(x=>x.pins.every(p=>!x.pins.some(o=>o!==p&&o.pin===p.pin)&&p.pin!==x.clockPin))).toBe(true);
 });
});

describe('FPGA build report',()=>{
 it('reads nextpnr utilization and fmax',()=>{
  const r=parseNextpnrReport(JSON.stringify({utilization:{LUT4:{used:120,available:8640},DFF:{used:300,available:6480},IOB:{used:3,available:71},PLL:{used:0,available:2},VCC:{used:1,available:1}},fmax:{'clk':{achieved:118.4,constraint:27}}}))!;
  expect(r.utilization.map(u=>u.name)).toEqual(['DFF','IOB','LUT4']);
  expect(r.fmax).toEqual([{clock:'clk',achieved:118.4,constraint:27}]);
  expect(parseNextpnrReport('not json')).toBeNull();
  expect(parseNextpnrReport(null)).toBeNull();
  expect(parseNextpnrReport('{}')).toEqual({utilization:[],fmax:[]});
 });
 it('sends exactly the three design files',()=>{
  expect(fpgaBuildFiles(ton,cfg).map(f=>f[0])).toEqual(['payalnik_logic.v','payalnik_top.v','payalnik.cst']);
 });
});
