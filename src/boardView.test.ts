import {describe,expect,it} from 'vitest';
import {type Block,type Project} from './core';
import {boards,type BoardId} from './boards';
import {boardLayout,boardNets,boardViewModel,boardViewSvg,connectionsCsv,kicadNetlist} from './boardView';
import {examples} from './examples';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const project=(blocks:Block[],extra:Partial<Project>={}):Project=>({version:1,blocks,wires:[],...extra});

describe('board view',()=>{
 it('draws every board with header pins that exist on it, each GPIO once',()=>{
  for(const id of Object.keys(boards) as BoardId[]){
   const l=boardLayout(id),gpios=[...l.left,...l.right].flatMap(h=>h.gpio===undefined?[]:[h.gpio]);
   for(const g of gpios)expect(boards[id].gpio.includes(g),id+' GPIO '+g).toBe(true);
   expect(new Set(gpios).size,id).toBe(gpios.length);
   expect([...l.left,...l.right].some(h=>h.power==='GND'),id).toBe(true);
  }
  // The ESP32 DevKit follows the printed 30-pin header: EN at the top left, 3V3 at the bottom right.
  const esp=boardLayout('esp32dev');
  expect(esp.left[0].label).toBe('EN');expect(esp.right.at(-1)!.power).toBe('3V3');expect(esp.right[2]).toEqual({label:'TX0',gpio:1});
 });
 it('wires signals, supply and ground, and marks what the checks found',()=>{
  const p:Project={version:1,wires:[],link:{transport:'espnow',network:1,wifiChannel:1},
   blocks:[block('adc','pot',{pin:26}),block('linkSend','tx',{number:0,interval:1000}),block('hcsr04','us',{pins:{trig:18,echo:19},interval:100}),block('servo','sv',{pins:{sig:13}})]};
  const vm=boardViewModel(p,'esp32dev',k=>k);
  const sonar=vm.modules.findIndex(m=>m.title.startsWith('HC-SR04'));
  const toSonar=vm.wires.filter(w=>w.module===sonar);
  expect(toSonar.map(w=>w.kind).sort()).toEqual(['ground','in','out','power']);
  // HC-SR04 runs from 5 V: its supply wire starts at VIN, not 3V3.
  const vin=toSonar.find(w=>w.kind==='power')!;
  expect(boardLayout('esp32dev')[vin.from.side][vin.from.row].power).toBe('VIN');
  // Servos get no supply wire from the board, only ground.
  const servo=vm.modules.findIndex(m=>m.title.includes('СЕРВО')||m.title.includes('SERVO')||m.title==='servo');
  expect(vm.wires.filter(w=>w.module===servo).map(w=>w.kind).sort()).toEqual(['ground','out']);
  const badgeAt=(pin:number)=>{const l=boardLayout('esp32dev');return vm.badges.find(b=>l[b.side][b.row].gpio===pin);};
  expect(badgeAt(26)?.level).toBe('error');expect(badgeAt(26)?.message).toContain('ADC2');
  expect(badgeAt(19)?.message).toContain('ECHO');
  const svg=boardViewSvg(vm,0);
  expect(svg.startsWith('<svg')).toBe(true);
  expect((svg.match(/data-wire="/g)??[]).length).toBe(vm.wires.length);
  expect(svg).toContain('ESP-WROOM-32');expect(svg).not.toContain('undefined');expect(svg).not.toContain('NaN');
 });
 it('exports the connections as nets, a KiCad netlist and a table',()=>{
  const p:Project={version:1,wires:[],blocks:[block('input','btn',{pin:4}),block('output','led',{pin:2}),block('hcsr04','us',{pins:{trig:18,echo:19},interval:100})]};
  const vm=boardViewModel(p,'esp32dev',k=>k);
  const nets=boardNets(vm),byName=Object.fromEntries(nets.map(n=>[n.name,n]));
  expect(Object.keys(byName).sort()).toEqual(['+3V3','+5V','GND','GPIO18','GPIO19','GPIO2','GPIO4']);
  // One board GND node for all modules; each module's ground pin on it.
  expect(byName.GND.nodes.filter(n=>n.ref==='U1')).toHaveLength(1);
  expect(byName.GND.nodes.filter(n=>n.ref!=='U1')).toHaveLength(3);
  expect(byName['+5V'].nodes[0]).toEqual({ref:'U1',pin:'L15',name:'VIN'});
  expect(byName.GPIO19.nodes.map(n=>n.name)).toEqual(['D19','ECHO']);
  const net=kicadNetlist(vm,'demo');
  expect(net.startsWith('(export (version "E")')).toBe(true);
  expect(net).toContain('(net (code "1")');expect(net).toContain('(node (ref "U1") (pin "R6") (pinfunction "D19"))');
  expect(net.split('(').length).toBe(net.split(')').length);
  const csv=connectionsCsv(vm).split('\r\n');
  expect(csv[0]).toBe('Net;Board pin;Module;Module pin');
  expect(csv).toContain('GPIO19;D19;HC-SR04 см;ECHO');
 });
 it('treats the LCDWiki RGB LED as part of the board',()=>{
  const p:Project={version:1,wires:[],blocks:[block('output','green',{pin:16}),block('output','relay',{pin:21})]};
  const vm=boardViewModel(p,'lcdwiki-e32r40t',k=>k);
  expect(vm.modules).toHaveLength(1);expect(vm.notes.some(n=>n.includes('GPIO 16')&&n.includes('RGB'))).toBe(true);
  const l=boardLayout('lcdwiki-e32r40t');
  expect(vm.badges.some(b=>l[b.side][b.row].gpio===16)).toBe(false);
 });
 it('draws modules with their real header order',()=>{
  const p:Project={version:1,wires:[],blocks:[block('hcsr04','us',{pins:{trig:18,echo:19},interval:100}),block('servo','sv',{pins:{sig:13}}),block('rfid','rf',{pins:{cs:5,rst:4}}),block('keypad','kp',{pins:{r1:32,r2:33,r3:14,r4:12,c1:15,c2:2,c3:16,c4:17}})]};
  const vm=boardViewModel(p,'esp32dev',k=>k),mod=(kind:string)=>vm.modules.find(m=>m.art===kind)!;
  expect(mod('hcsr04').lines.map(l=>l.label)).toEqual(['VCC','TRIG','ECHO','GND']);
  // Servo lead: brown GND, red VCC, orange signal — and still no supply wire from the board.
  expect(mod('servo').lines.map(l=>l.kind)).toEqual(['ground','power','out']);
  // RC522: SPI pins shown in place but wired by the SPI bus card; 3.3 V last as printed.
  const rc=mod('rfid');
  expect(rc.lines.map(l=>l.label)).toEqual(['SDA','SCK','MOSI','MISO','IRQ','GND','RST','3.3V']);
  expect(rc.lines.filter(l=>l.kind==='free').map(l=>l.label)).toEqual(['SCK','MOSI','MISO','IRQ']);
  // A keypad has no supply pins, so it gets no VCC or GND wire.
  const kp=vm.modules.indexOf(mod('keypad'));
  expect(vm.wires.filter(w=>w.module===kp).every(w=>w.kind==='out'||w.kind==='in')).toBe(true);
  // KY-040 as printed: GND, +, SW, DT, CLK (SW is free here — the block reads only CLK and DT).
  const enc=boardViewModel(project([block('encoder','en',{pins:{clk:32,dt:33}})]),'esp32dev',k=>k).modules[0];
  expect(enc.lines.map(l=>l.label)).toEqual(['GND','+','SW','DT','CLK']);expect(enc.lines[2].kind).toBe('free');
  // A bus with a character LCD is drawn as the LCD backpack: GND, VCC, SDA, SCL.
  const lcd=boardViewModel(project([],{i2c:{bus:{sda:21,scl:22,frequency:100000},devices:[{id:'l',address:0x27,model:'LCD1602'}]}}),'esp32dev',k=>k).modules[0];
  expect(lcd.art).toBe('lcd');expect(lcd.lines.map(l=>l.label)).toEqual(['GND','VCC','SDA','SCL']);
  // Every wire ends on a module pin of a matching kind.
  for(const w of vm.wires){const l=vm.modules[w.module].lines[w.line];expect(l.kind,w.info).toBe(w.kind);}
  const svg=boardViewSvg(vm);
  expect(svg).toContain('class="bv-art"');expect(svg).not.toMatch(/NaN|undefined/);
 });
 it('draws LCDWiki boards from the connector side',()=>{
  const l=boardLayout('lcdwiki-e32r40t'),names=(list:typeof l.left)=>list.map(h=>h.label);
  expect(l.back).toBe(true);expect(l.usb).toBe('top');
  // As printed on lcdwiki.com: SPI CS SCK MISO MOSI; I2C GND SCL SDA 3.3V; UART 5V GND TXD RXD; inputs IO39 IO35.
  expect(names(l.right)).toEqual(['IN','IO39','IO35','SPEAK','SPK','SPK','SPI','IO21 CS','IO18 SCK','IO19 MISO','IO23 MOSI','I2C','GND','IO25 SCL','IO32 SDA','3.3V']);
  expect(names(l.left).slice(0,8)).toEqual(['BAT','BAT−','BAT+','UART','5V','GND','TXD','RXD']);
  // The 3.2″ and 3.5″ drawings show the same connectors; 2.4″/2.8″: SPEAK, SPI with CS on IO27, EXP (GND, –, IO35, 3.3V).
  expect(names(boardLayout('lcdwiki-e32r35t').right)).toEqual(names(l.right));
  expect(names(boardLayout('lcdwiki-e32r28t').right)).toEqual(['SPEAK','SPK','SPK','SPI','IO27 CS','IO18 SCK','IO19 MISO','IO23 MOSI','EXP','GND','NC','IO35','3.3V']);
  // A module wants 5 V: it goes to the UART connector's 5V, its GND to the nearest GND.
  const vm=boardViewModel(project([block('hcsr04','us',{pins:{trig:21,echo:35},interval:100})]),'lcdwiki-e32r40t',k=>k);
  const vcc=vm.wires.find(w=>w.kind==='power')!;expect(vm.layout[vcc.from.side][vcc.from.row].label).toBe('5V');
  expect(boardViewSvg(vm)).toContain('>SPI<');
 });
 it('follows the Espressif DevKit headers',()=>{
  const c6=boardLayout('esp32-c6-devkitc-1'),s3=boardLayout('esp32-s3-devkitc-1'),c3=boardLayout('esp32-c3-devkitm-1');
  expect(c6.left.map(h=>h.label).slice(0,4)).toEqual(['3V3','RST','4','5']);expect(c6.right[1]).toEqual({label:'TX',gpio:16});
  expect(s3.right.slice(10,13).every(h=>h.gpio===undefined)).toBe(true);expect(s3.right[1]).toEqual({label:'TX',gpio:43});
  expect(c3.right[1]).toEqual({label:'TX',gpio:21});
  for(const l of [c6,s3,c3])expect(l.left.length).toBe(l.right.length);
 });
 it('builds a view for every example',()=>{
  for(const e of examples){
   const vm=boardViewModel(e.project as Project,e.board as BoardId,k=>k);
   expect(boardViewSvg(vm)).not.toMatch(/NaN|undefined/);
  }
 });
});
