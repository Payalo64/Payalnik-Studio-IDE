import {boards,digitalPins,isLcdwiki,type BoardId} from './boards';
import {hasI2c,i2cDefaultPins} from './i2cBus';

/**
 * Board tester: a stand-alone sketch that checks a board without the project. It scans the I²C bus,
 * then every two seconds reads each free pin with the pull-up and (where the chip has one) the
 * pull-down, plus the ADC value, and prints one line per pin. Three-byte commands framed like the
 * debug protocol (0xA5, command, argument) make a pin blink (to find it with an LED or a meter),
 * stop the blinking or rescan I²C. The panel parses the lines back into a table.
 *
 * Line format (115200 baud): `PAYALNIK-TEST 1 <board>`, `I2C BEGIN`, `I2C <addr>`, `I2C END`,
 * `PINS BEGIN`, `PIN <n> <with pull-up> <with pull-down> <without pulls>` (0, 1 or «-» when not
 * tested), `ADC <n> <raw>`, `PINS END`, `BLINK <n>`.
 */
export const TESTER_BAUD=115200;
export const TESTER_VERSION=1;
/** Pins the serial console (UART0) or the chip's own USB use: testing them would cut the link. */
const LINK_PINS:Partial<Record<BoardId,number[]>>={
 esp32dev:[1,3],'esp32-s3-devkitc-1':[19,20,43,44],'esp32-c3-devkitm-1':[18,19,20,21],'esp32-c3-supermini':[18,19,20,21],'esp32-c6-devkitc-1':[12,13,16,17],
 nodemcuv2:[1,3],d1_mini:[1,3],esp01_1m:[1,3],uno:[0,1],nanoatmega328:[0,1],nanoatmega328new:[0,1],nanoatmega168:[0,1],megaatmega2560:[0,1],lgt8f328p:[0,1],
};
/** Boards the tester runs on: everything with a serial console (the ATtiny85 has none). */
export const testerSupported=(id:BoardId)=>id!=='attiny85';
export type TesterPlan={pins:number[];adc:number[];noPull:number[];pullDown:boolean;sda?:number;scl?:number;skipped:{pin:number;why:'link'|'i2c'}[]};
/** What the tester will touch on a board; the I²C bus pins are the project's when it has a bus. */
export function testerPlan(id:BoardId,bus?:{sda:number;scl:number}):TesterPlan{
 const b=boards[id],link=new Set(LINK_PINS[id]??(isLcdwiki(id)?[1,3]:[]));
 const i2c=hasI2c(id)?(bus?[bus.sda,bus.scl] as [number,number]:i2cDefaultPins(id)):undefined;
 const skipped:TesterPlan['skipped']=[];
 const pins=digitalPins(b).filter(p=>{if(link.has(p)){skipped.push({pin:p,why:'link'});return false;}if(i2c?.includes(p)){skipped.push({pin:p,why:'i2c'});return false;}return true;});
 return {pins,adc:b.adc.filter(p=>!link.has(p)&&!i2c?.includes(p)),
  // Classic ESP32 input-only pins have no internal pull resistors; AVR has no pull-down at all.
  noPull:b.platform==='espressif32'?b.inputOnly:b.platform==='espressif8266'?[16]:[],pullDown:b.platform==='espressif32'||b.platform==='raspberrypi',
  ...(i2c?{sda:i2c[0],scl:i2c[1]}:{}),skipped};
}
const list=(xs:number[])=>xs.length?xs.join(','):'255';
export function testerSketch(id:BoardId,bus?:{sda:number;scl:number}):string{
 if(!testerSupported(id))throw Error('Board tester needs a serial console');
 const plan=testerPlan(id,bus),platform=boards[id].platform;
 const wire=plan.sda===undefined?'':platform==='atmelavr'?' Wire.begin();\n':platform==='raspberrypi'?' Wire.setSDA('+plan.sda+');Wire.setSCL('+plan.scl+');Wire.begin();\n':' Wire.begin('+plan.sda+','+plan.scl+');\n';
 return `// Payalnik Studio — board tester ${TESTER_VERSION} for ${id}. Not your project: flash the project again afterwards.
#include <Arduino.h>
${plan.sda===undefined?'':'#include <Wire.h>\n'}
const uint8_t PINS[]={${list(plan.pins)}};
const uint8_t NPINS=${plan.pins.length};
const uint8_t ADCS[]={${list(plan.adc)}};
const uint8_t NADCS=${plan.adc.length};
const uint8_t NOPULL[]={${list(plan.noPull)}};
const uint8_t NNOPULL=${plan.noPull.length};
int blinkPin=-1;bool level=false;unsigned long lastBlink=0,lastScan=0;
static bool inList(const uint8_t*l,uint8_t n,uint8_t p){for(uint8_t i=0;i<n;i++)if(l[i]==p)return true;return false;}
static void scanI2c(){
 Serial.println(F("I2C BEGIN"));
${plan.sda===undefined?'':' for(uint8_t a=1;a<127;a++){Wire.beginTransmission(a);if(Wire.endTransmission()==0){Serial.print(F("I2C "));Serial.println(a);}}\n'} Serial.println(F("I2C END"));
}
static void pv(int v){Serial.print(' ');if(v<0)Serial.print('-');else Serial.print(v);}
static void scanPins(){
 Serial.println(F("PINS BEGIN"));
 for(uint8_t i=0;i<NPINS;i++){
  uint8_t p=PINS[i];if((int)p==blinkPin)continue;
  pinMode(p,INPUT);delayMicroseconds(300);int plain=digitalRead(p),up=-1,down=-1;
  if(!inList(NOPULL,NNOPULL,p)){
   pinMode(p,INPUT_PULLUP);delayMicroseconds(300);up=digitalRead(p);
${plan.pullDown?'   pinMode(p,INPUT_PULLDOWN);delayMicroseconds(300);down=digitalRead(p);\n':''}   pinMode(p,INPUT);
  }
  Serial.print(F("PIN "));Serial.print(p);pv(up);pv(down);pv(plain);Serial.println();
 }
 for(uint8_t i=0;i<NADCS;i++){if((int)ADCS[i]==blinkPin)continue;Serial.print(F("ADC "));Serial.print(ADCS[i]);Serial.print(' ');Serial.println(analogRead(ADCS[i]));}
 Serial.println(F("PINS END"));
}
void setup(){
 Serial.begin(${TESTER_BAUD});
 unsigned long t=millis();while(!Serial&&millis()-t<2000){}
 delay(300);
${wire} Serial.println(F("PAYALNIK-TEST ${TESTER_VERSION} ${id}"));
 scanI2c();
}
void loop(){
 // Commands: 0xA5 'B' pin — blink a pin; 0xA5 'S' 0 — stop; 0xA5 'I' 0 — rescan I2C.
 while(Serial.available()>=3){
  if(Serial.read()!=0xA5)continue;
  char c=Serial.read();int a=Serial.read();
  if(c=='B'&&inList(PINS,NPINS,a)&&!inList(NOPULL,NNOPULL,a)){if(blinkPin>=0)pinMode(blinkPin,INPUT);blinkPin=a;pinMode(a,OUTPUT);Serial.print(F("BLINK "));Serial.println(a);}
  else if(c=='S'){if(blinkPin>=0)pinMode(blinkPin,INPUT);blinkPin=-1;Serial.println(F("BLINK -1"));}
  else if(c=='I')scanI2c();
 }
 if(blinkPin>=0&&millis()-lastBlink>=500){lastBlink=millis();level=!level;digitalWrite(blinkPin,level);}
 if(millis()-lastScan>=2000){lastScan=millis();scanPins();}
}
`;
}
/** Command frames for the running tester (sent with debug_write). */
export const testerCommand=(c:'B'|'S'|'I',arg=0)=>[0xa5,c.charCodeAt(0),arg&0xff];

export type PinReading={pin:number;up:number|null;down:number|null;plain:number|null;adc?:number};
export type TesterState={board?:string;version?:number;i2c:number[]|null;pins:Map<number,PinReading>;blink:number;scans:number;partial:string;i2cScan?:number[];pinScan?:Map<number,PinReading>};
export const testerState=():TesterState=>({i2c:null,pins:new Map(),blink:-1,scans:0,partial:''});
/** Feeds received text; complete scans replace the shown ones, so a half-received scan never shows. */
export function feedTester(s:TesterState,text:string):TesterState{
 const lines=(s.partial+text).split(/\r?\n/);const partial=lines.pop()??'';
 const n:TesterState={...s,partial};
 for(const raw of lines){
  const l=raw.trim(),w=l.split(/\s+/);
  if(w[0]==='PAYALNIK-TEST'){n.version=Number(w[1]);n.board=w[2];}
  else if(l==='I2C BEGIN')n.i2cScan=[];
  else if(w[0]==='I2C'&&n.i2cScan&&/^\d+$/.test(w[1]??''))n.i2cScan=[...n.i2cScan,Number(w[1])];
  else if(l==='I2C END'&&n.i2cScan){n.i2c=n.i2cScan;n.i2cScan=undefined;}
  else if(l==='PINS BEGIN')n.pinScan=new Map();
  else if(w[0]==='PIN'&&n.pinScan&&w.length===5){const v=(x:string)=>x==='-'?null:Number(x);n.pinScan.set(Number(w[1]),{pin:Number(w[1]),up:v(w[2]),down:v(w[3]),plain:v(w[4])});}
  else if(w[0]==='ADC'&&n.pinScan&&w.length===3){const p=Number(w[1]),old=n.pinScan.get(p);n.pinScan.set(p,{...(old??{pin:p,up:null,down:null,plain:null}),adc:Number(w[2])});}
  // The blinking pin is not read while it blinks: keep its last reading so it stays in the table.
  else if(l==='PINS END'&&n.pinScan){const keep=n.pins.get(n.blink);if(keep&&!n.pinScan.has(n.blink))n.pinScan.set(n.blink,keep);n.pins=n.pinScan;n.pinScan=undefined;n.scans=s.scans+1;}
  else if(w[0]==='BLINK')n.blink=Number(w[1]);
 }
 return n;
}
/**
 * What a reading says about the pin:
 * free — follows both pulls (nothing attached, or a high-impedance input);
 * high — stays HIGH against the pull-down (a pull-up on the board, a module output, a button to 3V3);
 * low — stays LOW against the pull-up (tied to GND, a pressed button, an LED to GND, a short);
 * pulledUp — HIGH with the pull-up where there is no pull-down to try (AVR): free or held high;
 * unknown — no internal pulls (classic ESP32 GPIO 34–39): only the plain level is known.
 */
export type PinVerdict='free'|'high'|'low'|'pulledUp'|'unknown';
export function pinVerdict(r:PinReading):PinVerdict{
 if(r.up===null)return 'unknown';
 if(r.up===0)return 'low';
 if(r.down===null)return 'pulledUp';
 return r.down===1?'high':'free';
}
