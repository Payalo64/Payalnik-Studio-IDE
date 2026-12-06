import {describe,it,expect} from 'vitest';
import {generate,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {isIPv4,modbusCrc,modbusSilence,validateModbusConfig,validateModbusBlocks,type ModbusConfig} from './modbus';
import {Simulator} from './simulator';
import {standParts} from './stand';
import {pinUses} from './pinMap';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

const B=(id:string,kind:string,o:Partial<Block>={})=>({id,kind,pin:0,value:false,x:0,y:0,...o}) as Block;
const slave=(o:Partial<ModbusConfig>={}):ModbusConfig=>({mode:'slave',uart:{tx:17,rx:16,baud:9600,format:'8E1'},de:4,address:3,points:[{id:'temp',table:'input',address:0,type:'s16',scale:10},{id:'sp',table:'holding',address:1,type:'f32'},{id:'run',table:'coil',address:0}],...o});
const master=(o:Partial<ModbusConfig>={}):ModbusConfig=>({mode:'master',uart:{tx:17,rx:16,baud:19200,format:'8N1'},period:500,timeout:200,points:[{id:'kw',table:'input',address:12,slave:1,type:'f32'},{id:'speed',table:'holding',address:8192,slave:2,type:'u16',scale:100},{id:'on',table:'coil',address:0,slave:2}],...o});
const slaveProject=(cfg=slave()):Project=>({version:1,modbus:cfg,blocks:[B('k','number',{number:21.7}),B('w','mbWrite',{device:'temp'}),B('r','mbRead',{device:'sp'}),B('c','mbRead',{device:'run'}),B('ok','mbOk',{interval:5000})],wires:[{source:'k',target:'w',port:'a'}]});
const masterProject=(cfg=master()):Project=>({version:1,modbus:cfg,blocks:[B('k','number',{number:12.5}),B('w','mbWrite',{device:'speed'}),B('r','mbRead',{device:'kw'}),B('ok','mbOk',{device:'kw'})],wires:[{source:'k',target:'w',port:'a'}]});

describe('Modbus basics',()=>{
 it('computes the RTU CRC and inter-frame silence',()=>{
  // 01 03 00 00 00 0A → CRC C5 CD (low byte first on the wire).
  expect(modbusCrc([1,3,0,0,0,0x0A])).toBe(0xCDC5);
  expect(modbusSilence(9600)).toBe(4011);
  expect(modbusSilence(115200)).toBe(1750);
 });
 it('validates settings and point maps',()=>{
  expect(validateModbusConfig(slave())).toBeTruthy();
  expect(validateModbusConfig(master())).toBeTruthy();
  const bad:unknown[]=[{...slave(),mode:'x'},{...slave(),address:0},{...slave(),uart:{tx:1,rx:1,baud:9600,format:'8N1'}},{...slave(),uart:{tx:1,rx:2,baud:250000,format:'8N1'}},{...slave(),de:17},
   slave({points:[{id:'a',table:'holding',address:0,type:'u16',scale:3}]}),slave({points:[{id:'a',table:'coil',address:0,type:'u16'}]}),slave({points:[{id:'1a',table:'holding',address:0,type:'u16',scale:1}]}),
   slave({points:[{id:'a',table:'holding',address:0,slave:1,type:'u16',scale:1}]}),master({points:[{id:'a',table:'holding',address:0,type:'u16',scale:1}]}),{...master(),timeout:1}];
  for(const c of bad)expect(()=>validateModbusConfig(c),JSON.stringify(c)).toThrow('Invalid Modbus settings');
  expect(()=>validateModbusConfig(slave({points:[{id:'a',table:'holding',address:0,type:'f32'},{id:'b',table:'holding',address:1,type:'u16',scale:1}]}))).toThrow('overlap: a, b');
  validateModbusConfig(slave({points:[{id:'a',table:'holding',address:0,type:'f32'},{id:'b',table:'input',address:1,type:'u16',scale:1}]}));
 });
 it('checks blocks against points',()=>{
  expect(()=>validateModbusBlocks({...slaveProject(),modbus:undefined})).toThrow('need Modbus settings');
  expect(()=>validateModbusBlocks({...slaveProject(),blocks:[B('r','mbRead',{device:'temp'})]})).toThrow('written by this board');
  expect(()=>validateModbusBlocks({...masterProject(),blocks:[B('k','number',{number:1}),B('w','mbWrite',{device:'kw'})],wires:[{source:'k',target:'w',port:'a'}]})).toThrow('read-only');
  expect(()=>validateModbusBlocks({...masterProject(),blocks:[B('r','mbRead',{device:'nope'})]})).toThrow('Missing Modbus point');
  expect(()=>validateModbusBlocks({...masterProject(),blocks:[...masterProject().blocks,B('r2','mbRead',{device:'speed'})]})).toThrow('both read and written: speed');
 });
});

describe('Modbus firmware',()=>{
 it('generates a slave with a register map and the RS-485 direction pin',()=>{
  const c=generate(slaveProject());
  for(const s of ['#define STUDIO_MB_BEGIN() Serial1.begin(9600, SERIAL_8E1, 16, 17)','static uint16_t studio_mb_reg[3];','static uint8_t studio_mb_bit[1];','if (ok && (studio_mb_buf[0] == 3 || studio_mb_buf[0] == 0)) {','4011UL','digitalWrite(4, HIGH);','  pinMode(4, OUTPUT);',
   'studio_mb_encode(1, 10.0, ','double v_r = studio_mb_decode(2, 1.0, studio_mb_reg[1], studio_mb_reg[2]);','double v_c = studio_mb_decode(3, 1.0, studio_mb_bit[0], 0);','bool v_ok = studio_mb_heard && (uint32_t)(studio_now - studio_mb_seen) < 5000UL;','studio_mb_poll(studio_now);'])expect(c,s).toContain(s);
  // Slots follow the point order: input 0 (temp) → 0, holding 1–2 (sp, f32) → 1–2.
  expect(c).toMatch(/case 0:\n {3}switch \(a\) \{\n {6}case 1: return 1;\n {6}case 2: return 2;/);
 });
 it('generates a master with a request table',()=>{
  const c=generate(masterProject());
  for(const s of ['{1, 4, 12, 2, 2, 1.0},  // kw','{2, 6, 8192, 1, 0, 100.0},  // speed (write)','{2, 1, 0, 1, 3, 1.0},  // on','>= 200UL','< 500UL','double v_r = studio_mb_val[0];','bool v_ok = studio_mb_good[0] && studio_mb_fail[0] < 3;','studio_mb_dirty[1] = true;'])expect(c,s).toContain(s);
  expect(c).not.toContain('digitalWrite(');
 });
 it('validates the serial port per board',()=>{
  expect(validateBoard(slaveProject(),'esp32dev').join('|')).not.toContain('DE pin');
  expect(validateBoard(masterProject(),'esp32dev').join('|')).toContain('without a DE pin');
  const mega=slave({uart:{tx:18,rx:19,baud:19200,format:'8E1'},de:22});
  validateBoard(slaveProject(mega),'megaatmega2560');
  expect(()=>validateBoard(slaveProject(slave({uart:{tx:4,rx:5,baud:19200,format:'8E1'},de:6})),'megaatmega2560')).toThrow('Arduino Mega Modbus needs a hardware UART');
  expect(()=>validateBoard(slaveProject(slave({uart:{tx:4,rx:5,baud:9600,format:'8E1'},de:6})),'uno')).toThrow('supports only 8N1');
  validateBoard(slaveProject(slave({uart:{tx:4,rx:5,baud:9600,format:'8N1'},de:6})),'uno');
  expect(()=>validateBoard(slaveProject(slave({uart:{tx:2,rx:3,baud:9600,format:'8E1'},de:6})),'rpipico')).toThrow('RP2040/RP2350 Modbus');
  validateBoard(slaveProject(slave({uart:{tx:4,rx:5,baud:9600,format:'8E1'},de:6})),'rpipico');
  expect(()=>validateBoard(slaveProject(slave({uart:{tx:4,rx:5,baud:9600,format:'8N1'},de:6})),'attiny85')).toThrow();
  const both={...slaveProject(),link:{transport:'uart' as const,network:1,uart:{tx:25,rx:26,baud:9600 as const}},blocks:[...slaveProject().blocks,B('l','linkRecv',{number:1})]};
  expect(()=>validateBoard(both,'esp32dev')).toThrow('cannot share the board');
  const taken={...slaveProject(),blocks:[...slaveProject().blocks,B('led','output',{pin:4})]};
  expect(()=>validateBoard(taken,'esp32dev')).toThrow('duplicate GPIO: 4');
  expect(pinUses(slaveProject(),'esp32dev',k=>k).filter(u=>u.kind.startsWith('modbus.')).map(u=>u.pin)).toEqual([17,16,4]);
 });
});

describe('Modbus on the bench and in files',()=>{
 it('lets the stand play the other side of the bus',()=>{
  const p=slaveProject(),sim=new Simulator(p);
  expect(sim.step({},100).values).toMatchObject({w:21.7,r:0,ok:false});
  expect(sim.step({r:55.5,ok:true},100).values).toMatchObject({r:55.5,ok:true});
  const {inputs,outputs}=standParts(p);
  expect(inputs.filter(x=>x.kind==='linkIn').map(x=>x.kind==='linkIn'&&x.label)).toEqual(['Modbus run','Modbus ','Modbus sp']);
  expect(outputs.find(x=>x.kind==='linkOut')).toMatchObject({blockId:'w',label:'Modbus temp'});
 });
 it('saves the settings in the project file',()=>{
  const doc={...emptyDoc(),logic:masterProject()};
  expect(parseProject(serializeProject(doc,'esp32dev','test')).doc.logic.modbus).toEqual(master());
 });
});

describe('Modbus TCP',()=>{
 const web={title:'T',hostname:'t',mode:'sta' as const,apSsid:'T',widgets:[]};
 const tcpSlave=(o:Partial<ModbusConfig>={}):ModbusConfig=>{const {uart:_u,de:_d,...rest}=slave();return {...rest,transport:'tcp',tcp:{port:502},...o};};
 const tcpMaster=(o:Partial<ModbusConfig>={}):ModbusConfig=>{const {uart:_u,...rest}=master();return {...rest,transport:'tcp',tcp:{port:502,host:'192.168.1.20'},...o};};
 it('validates the TCP settings',()=>{
  expect([isIPv4('192.168.1.20'),isIPv4('10.0.0.256'),isIPv4('1.2.3'),isIPv4('01.2.3.4')]).toEqual([true,false,false,false]);
  validateModbusConfig(tcpSlave({readOnly:true}));
  validateModbusConfig(tcpMaster({points:[{id:'gw',table:'holding',address:0,slave:255,type:'u16',scale:1}]}));
  for(const bad of [tcpSlave({tcp:{port:0}}),tcpSlave({tcp:{port:502,host:'1.2.3.4'}}),tcpMaster({tcp:{port:502}}),tcpMaster({tcp:{port:502,host:'pc.local'}}),{...tcpSlave(),uart:slave().uart},tcpMaster({readOnly:true}),{...slave(),transport:'udp'}])
   expect(()=>validateModbusConfig(bad),JSON.stringify(bad)).toThrow('Invalid Modbus settings');
 });
 it('generates a server with MBAP framing and a read-only switch',()=>{
  const c=generate(slaveProject(tcpSlave({readOnly:true})));
  for(const s of ['#include <WiFi.h>','static WiFiServer studio_mbt_server(502, 2);','studio_mbt_server.begin();','studio_mbt_server.accept();','unit == 3 || unit == 0 || unit == 255','if (b[2] || b[3] || len < 2 || len > 254) { c.stop(); n = 0; continue; }','const bool writes = false;'])expect(c,s).toContain(s);
  expect(c).not.toContain('studio_mb_crc');
  expect(generate(slaveProject(tcpSlave())).includes('const bool writes = true;')).toBe(true);
 });
 it('generates a client that keeps one connection',()=>{
  const c=generate(masterProject(tcpMaster()));
  for(const s of ['const IPAddress host(192, 168, 1, 20);','studio_mbt.connect(host, 502, 200)','studio_mbt_tid++','== studio_mbt_tid','static const uint8_t studio_mb_at = 6;'])expect(c,s).toContain(s);
 });
 it('needs an ESP board and the web panel, and warns about writes',()=>{
  const p={...slaveProject(tcpSlave()),web};
  expect(validateBoard(p,'esp32dev').join('|')).toContain('anyone on the Wi-Fi network can write');
  expect(validateBoard({...p,modbus:tcpSlave({readOnly:true})},'esp32dev').join('|')).toContain('keep the device on a trusted network');
  validateBoard(p,'d1_mini');
  expect(()=>validateBoard({...p,web:undefined},'esp32dev')).toThrow('needs the web panel');
  expect(()=>validateBoard(p,'uno')).toThrow('ESP32 or ESP8266');
  expect(pinUses(p,'esp32dev',k=>k).filter(u=>u.kind.startsWith('modbus.'))).toEqual([]);
  const both={...p,link:{transport:'uart' as const,network:1,uart:{tx:25,rx:26,baud:9600 as const}},blocks:[...p.blocks,B('l','linkRecv',{number:1})]};
  validateBoard(both,'esp32dev');
 });
});
