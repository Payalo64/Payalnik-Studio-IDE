import {describe,it,expect} from 'vitest';
import {OPENXC7_IMAGE,fpgaConstraints,fpgaLpf,fpgaOpenSteps,fpgaPcf,fpgaXdc,loaderArgs,openxc7Commands,parseNextpnrLog,vivadoTcl,fpgaBuildFiles,parseNextpnrReport,fpgaAutoPins,fpgaBoards,fpgaBuildScript,fpgaCst,fpgaFiles,fpgaSupported,fpgaUnsupported,validateFpgaConfig,validateFpgaPins,verilogLogic,verilogTestbench,verilogTop,type FpgaConfig} from './fpga';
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
  expect(fpgaBuildScript({board:'tangnano20k',pins:{}},true)).toContain('--vopt family=GW2A-18C --vopt cst=payalnik.cst --freq 27 --report report.json || exit /b 1');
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

describe('FPGA on Xilinx Zynq-7010/7020',()=>{
 const zcfg:FpgaConfig={board:'pynq_z2',pins:{btn:'D19',lamp:'R14'}};
 it('places the I/O on the PL balls of the board',()=>{
  expect(fpgaAutoPins(ton,{board:'pynq_z2',pins:{}})).toEqual({btn:'D19',lamp:'R14'});
  expect(fpgaAutoPins(ton,{board:'zybo_z7_10',pins:{}})).toEqual({btn:'K18',lamp:'M14'});
  expect(validateFpgaPins(ton,zcfg)).toEqual(['Zynq: the PL is loaded over JTAG; set the boot jumper to JTAG so the PS does not reload it']);
  expect(validateFpgaPins(ton,{...zcfg,pins:{btn:'D19',lamp:'Y18'}})).toContain('FPGA pin typed by hand: check it on the board schematic: Y18');
  expect(()=>validateFpgaPins(ton,{...zcfg,pins:{btn:'D19',lamp:'H16'}})).toThrow();
  expect(()=>validateFpgaPins(ton,{...zcfg,pins:{btn:'D19',lamp:'r14; x'}})).toThrow();
  expect(localize('FPGA pin typed by hand: check it on the board schematic: Y18')).toContain('Y18');
 });
 it('writes .xdc constraints and an active-high top on a 125 MHz clock',()=>{
  const x=fpgaXdc(ton,zcfg,true);
  expect(x).toContain('set_property PACKAGE_PIN H16 [get_ports clk]');
  expect(x).toContain('set_property PACKAGE_PIN R14 [get_ports pin_lamp]');
  expect(x).toContain('set_property IOSTANDARD LVCMOS33 [get_ports pin_lamp]');
  expect(x).toContain('create_clock -name clk -period 8.000 [get_ports clk]');
  expect(fpgaXdc(ton,zcfg)).not.toContain('create_clock');
  expect(x).toContain('create_generated_clock -name lclk -source [get_ports clk] -divide_by 2 [get_pins {cdiv_reg[0]/Q}]');
  const top=verilogTop(ton,zcfg);
  expect(top).toContain('CLK_HZ(62500000)');
  expect(top).toContain('BUFG lclk_buf (.I(cdiv[0]), .O(lclk));');
  expect(top).toContain('.clk(lclk)');
  expect(verilogTop(ton,cfg)).not.toContain('BUFG');
  expect(verilogTop(ton,zcfg)).not.toContain('~pin_lamp');
  expect(fpgaBuildFiles(ton,zcfg).map(f=>f[0])).toEqual(['payalnik_logic.v','payalnik_top.v','payalnik.xdc']);
 });
 it('builds with openXC7 in Docker or with Vivado',()=>{
  const c=openxc7Commands('xc7z010clg400-1',125);
  expect(c.join('\n')).toContain('synth_xilinx -flatten -abc9 -arch xc7 -top payalnik_top');
  expect(c.join('\n')).toContain('nextpnr-xilinx --chipdb chipdb/xc7z010clg400-1.bin --xdc payalnik.xdc');
  expect(fpgaBuildScript(zcfg)).toContain('--freq 62.5 ');
  expect(c.at(-1)).toContain('--output_file payalnik.bit');
  expect(loaderArgs(zcfg)).toEqual(['-b','pynq_z2']);
  const sh=fpgaBuildScript(zcfg);
  expect(sh).toContain('docker run --rm -v "$PWD":/work -w /work '+OPENXC7_IMAGE);
  expect(sh).toContain('openFPGALoader -b pynq_z2 payalnik.bit');
  expect(vivadoTcl(zcfg,true)).toContain('xc7z020clg400-1');
  const {files,warnings}=fpgaFiles(ton,zcfg);
  for(const n of ['payalnik.xdc','payalnik_vivado.xdc','build_vivado.tcl','build.sh'])expect(files.map(f=>f.name)).toContain(n);
  expect(files.some(f=>f.name==='payalnik.cst')).toBe(false);
  expect(warnings.length).toBe(1);
 });
 it('takes a Zynq board of your own',()=>{
  const own:FpgaConfig={board:'zynq_custom',pins:{btn:'T11',lamp:'T10'},custom:{part:'xc7z010clg400-1',clockPin:'U18',clockHz:50_000_000,ioStandard:'LVCMOS33',cable:'digilent_hs2'}};
  expect(validateFpgaPins(ton,own)).toContain('FPGA pin typed by hand: check it on the board schematic: T11');
  expect(fpgaXdc(ton,own)).toContain('set_property PACKAGE_PIN U18 [get_ports clk]');
  expect(verilogTop(ton,own)).toContain('CLK_HZ(50000000)');
  expect(verilogTop(ton,own)).not.toContain('BUFG');
  expect(verilogTop(ton,{...own,custom:{...own.custom!,clockHz:200_000_000}})).toContain('reg [1:0] cdiv');
  expect(loaderArgs(own)).toEqual(['-c','digilent_hs2','--fpga-part','xc7z010clg400']);
  expect(()=>validateFpgaPins(ton,{...own,custom:{...own.custom!,clockPin:''}})).toThrow('FPGA clock pin not set');
  expect(validateFpgaConfig(own)).toEqual(own);
  for(const custom of [undefined,{...own.custom!,part:'xc7z045'},{...own.custom!,cable:'a b'},{...own.custom!,clockHz:0},{...own.custom!,ioStandard:'HSTL'}])expect(()=>validateFpgaConfig({...own,custom})).toThrow('Invalid FPGA settings');
  expect(()=>validateFpgaConfig({board:'pynq_z2',pins:{x:'../a'}})).toThrow('Invalid FPGA settings');
 });
 it('reads the nextpnr-xilinx log',()=>{
  const log=['Info: Device utilisation:','Info: \t         SLICE_LUTX:    42/35200     0%','Info: \t           SLICE_FFX:    80/35200     0%','Info: \t              PAD:     3/  400     0%','Info: \t             BUFGCTRL:     1/   32     3%','Info: \t             GND:     1/    1   100%',
   "Info: Max frequency for clock '$abc$5308$iopadmap$clk': 2857.14 MHz (PASS at 62.50 MHz)","Info: Max frequency for clock                    'lclk': 58.12 MHz (FAIL at 62.50 MHz)",
   "Info: Max frequency for clock '$abc$5308$iopadmap$clk': 1221.00 MHz (PASS at 62.50 MHz)","Info: Max frequency for clock                    'lclk': 96.17 MHz (PASS at 62.50 MHz)"].join('\n');
  const r=parseNextpnrLog(log)!;
  expect(r.utilization.map(u=>u.name)).toEqual(['BUFGCTRL','PAD','SLICE_FFX','SLICE_LUTX']);
  expect(r.fmax).toEqual([{clock:'$abc$5308$iopadmap$clk',achieved:1221,constraint:62.5},{clock:'lclk',achieved:96.17,constraint:62.5}]);
  expect(parseNextpnrLog('nothing')).toBeNull();
 });
});

describe('ESP32 + FPGA hybrid: the UART link',()=>{
 const link={transport:'uart' as const,network:7,uart:{tx:1,rx:3,baud:115200 as const}};
 const p:Project={version:1,link,blocks:[b('r','linkRecv',{number:3}),b('al','linkAlive',{number:3,interval:150}),b('one','number',{number:1}),b('sum','add'),b('s','linkSend',{number:5,interval:100}),b('o','output')],
  wires:[{source:'r',target:'sum',port:'a'},{source:'one',target:'sum',port:'b'},{source:'sum',target:'s',port:'a'},{source:'al',target:'o',port:'a'}]};
 it('adds link_rx / link_tx and the blocks over the engine',()=>{
  const v=verilogLogic(p);
  expect(v).toContain('  input wire link_rx');
  expect(v).toContain('  output wire link_tx');
  expect(v).toContain('localparam integer LK_BAUD = 115200;');
  expect(v).toContain("wire signed [31:0] v_r = lrv_3;");
  expect(v).toContain("wire v_al = lrs_3 && (ms - lrt_3) < 32'd150;");
  expect(v).toContain("(ms - ls_t_s) >= 32'd50");
  expect(v).toContain("lk_fnet == 8'd7");
  expect(v.indexOf('reg signed [31:0] lrv_3')).toBeLessThan(v.indexOf('wire signed [31:0] v_r'));
  expect(fpgaUnsupported(p)).toEqual([]);
 });
 it('needs UART: ESP-NOW is radio',()=>{
  const radio={...p,link:{transport:'espnow' as const,network:1,wifiChannel:1}};
  expect(fpgaUnsupported(radio).map(x=>x.id)).toEqual(['r','al','s']);
  expect(()=>verilogLogic(radio)).toThrow();
  expect(localize('FPGA link needs the UART transport')).toContain('UART');
 });
 it('puts RX and TX on plain I/O pins with a pull-up on RX',()=>{
  const cfg:FpgaConfig={board:'tangnano9k',pins:{}};
  const pins=fpgaAutoPins(p,cfg);
  expect(pins).toEqual({link_rx:17,link_tx:18,o:10});
  const c={...cfg,pins};
  expect(fpgaCst(p,c)).toContain('IO_LOC "pin_link_rx" 17;\nIO_PORT "pin_link_rx" IO_TYPE=LVCMOS33 PULL_MODE=UP;');
  expect(verilogTop(p,c)).toContain('.link_rx(pin_link_rx)');
  expect(verilogTop(p,c)).toContain('assign pin_link_tx = q_link_tx;');
  expect(()=>validateFpgaPins(p,{...c,pins:{...pins,link_rx:3}})).toThrow('FPGA pin does not fit the block: link_rx');
  expect(localize('FPGA pin does not fit the block: link_rx')).toContain('RX');
  const z:FpgaConfig={board:'pynq_z2',pins:{o:'R14',link_rx:'Y18',link_tx:'Y19'}};
  expect(fpgaXdc(p,z)).toContain('set_property PULLUP true [get_ports pin_link_rx]');
  expect(()=>verilogLogic({...p,blocks:[...p.blocks,b('link_tx','input')]})).toThrow('Block name reserved on FPGA: link_tx');
 });
 it('runs scenario testbenches with the link idle',()=>{
  const tb=verilogTestbench(p,{name:'idle',steps:[{op:'wait',ms:10},{op:'expect',block:'o',value:false}]});
  expect(tb).toContain(".link_rx(1'b1)");
 });
});

describe('FPGA on Lattice: iCEBreaker (iCE40UP5K) and ULX3S (ECP5)',()=>{
 it('places the I/O on the board and writes .pcf / .lpf',()=>{
  const ice:FpgaConfig={board:'icebreaker',pins:{}};ice.pins=fpgaAutoPins(ton,ice);
  expect(ice.pins).toEqual({btn:10,lamp:11});
  expect(fpgaConstraints(ton,ice)).toEqual({name:'payalnik.pcf',data:'# 1BitSquared iCEBreaker (iCE40UP5K): constraints generated by Payalnik Studio\nset_io clk 35\nset_io -pullup yes pin_btn 10\nset_io pin_lamp 11\n'});
  expect(verilogTop(ton,ice)).toContain('CLK_HZ(12000000)');
  expect(verilogTop(ton,ice)).toContain('assign pin_lamp = !q_lamp;');
  const ecp:FpgaConfig={board:'ulx3s_85f',pins:{}};ecp.pins=fpgaAutoPins(ton,ecp);
  expect(ecp.pins).toEqual({btn:'R1',lamp:'B2'});
  const lpf=fpgaConstraints(ton,ecp);
  expect(lpf.name).toBe('payalnik.lpf');
  expect(lpf.data).toContain('LOCATE COMP "clk" SITE "G2";\nIOBUF PORT "clk" IO_TYPE=LVCMOS33 PULLMODE=NONE;\nFREQUENCY PORT "clk" 25 MHZ;');
  expect(lpf.data).toContain('IOBUF PORT "pin_btn" IO_TYPE=LVCMOS33 PULLMODE=DOWN;');
  expect(verilogTop(ton,ecp)).toContain('assign pin_lamp = q_lamp;');
  expect(fpgaBuildFiles(ton,ecp).map(f=>f[0])).toEqual(['payalnik_logic.v','payalnik_top.v','payalnik.lpf']);
 });
 it('builds with the same steps as the desktop build (fpga_tools.rs tests the other side)',()=>{
  const line=(c:FpgaConfig)=>fpgaOpenSteps(c,true).map(s=>[s.tool,...s.args].join(' '));
  expect(line({board:'icebreaker',pins:{}})).toEqual([
   'yosys -q -l yosys.log -p read_verilog payalnik_logic.v payalnik_top.v; synth_ice40 -dsp -top payalnik_top -json payalnik.json; tee -o stat.txt stat',
   'nextpnr-ice40 --up5k --package sg48 --json payalnik.json --pcf payalnik.pcf --asc payalnik.asc --freq 12 --report report.json',
   'icepack payalnik.asc payalnik.bin',
   'openFPGALoader -b ice40_generic payalnik.bin']);
  expect(line({board:'ulx3s_85f',pins:{}})).toEqual([
   'yosys -q -l yosys.log -p read_verilog payalnik_logic.v payalnik_top.v; synth_ecp5 -top payalnik_top -json payalnik.json; tee -o stat.txt stat',
   'nextpnr-ecp5 --85k --package CABGA381 --json payalnik.json --lpf payalnik.lpf --textcfg payalnik.config --freq 25 --report report.json',
   'ecppack --compress payalnik.config payalnik.bit',
   'openFPGALoader -b ulx3s payalnik.bit']);
  expect(line({board:'tangnano9k',pins:{}})[1]).toBe('nextpnr-himbaechel --json payalnik.json --write payalnik_pnr.json --device GW1NR-LV9QN88PC6/I5 --vopt family=GW1N-9C --vopt cst=payalnik.cst --freq 27 --report report.json');
  expect(fpgaOpenSteps({board:'ulx3s_12f',pins:{}},false)[1].args[0]).toBe('--12k');
  expect(()=>fpgaOpenSteps({board:'pynq_z2',pins:{}},false)).toThrow();
  expect(fpgaBuildScript({board:'icebreaker',pins:{}})).toContain('yosys -q -l yosys.log -p "read_verilog payalnik_logic.v payalnik_top.v; synth_ice40 -dsp');
  const {files}=fpgaFiles(ton,{board:'icebreaker',pins:{btn:10,lamp:11}});
  expect(files.find(f=>f.name==='README.txt')!.data).toContain('writes the configuration flash');
  expect(fpgaBoards.icebreaker.flash).toBe(true);
 });
 it('takes the link on plain I/O pins: PMOD on iCEBreaker, GP/GN on ULX3S',()=>{
  const link={transport:'uart' as const,network:1,uart:{tx:1,rx:3,baud:115200 as const}};
  const p:Project={version:1,link,blocks:[b('r','linkRecv',{number:0}),b('n','numberToBool'),b('o','output')],wires:[{source:'r',target:'n',port:'a'},{source:'n',target:'o',port:'a'}]};
  expect(fpgaAutoPins(p,{board:'icebreaker',pins:{}})).toEqual({link_rx:4,link_tx:2,o:11});
  expect(fpgaPcf(p,{board:'icebreaker',pins:{link_rx:4,link_tx:2,o:11}})).toContain('set_io -pullup yes pin_link_rx 4');
  expect(fpgaAutoPins(p,{board:'ulx3s_45f',pins:{}})).toEqual({link_rx:'B11',link_tx:'C11',o:'B2'});
  expect(fpgaLpf(p,{board:'ulx3s_45f',pins:{link_rx:'B11',link_tx:'C11',o:'B2'}})).toContain('IOBUF PORT "pin_link_rx" IO_TYPE=LVCMOS33 PULLMODE=UP;');
 });
});
