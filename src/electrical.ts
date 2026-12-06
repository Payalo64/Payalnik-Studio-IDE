import {usesPin,type Block,type Project} from './core';
import {boards,isLcdwiki,type BoardId} from './boards';
import {isPeripheral,peripheralPins,type PeripheralKind} from './peripherals';
import {isSensor} from './sensors';
import {isLinkKind} from './link';
import {spiPins} from './spiBus';
import {expandMacros} from './macros';
import {tr} from './i18n';

/**
 * Electrical checks of the wiring the project implies — what code alone cannot catch: an ADC2 pin
 * that stops reading once Wi-Fi is on, a 5 V module signal into a 3.3 V pin (or the reverse), more
 * current from the board's supply pins than its regulator gives, servos and LED strips that need
 * their own supply. Estimates are typical module currents, not measurements; each issue names the
 * pins it is about, so the board view can mark them.
 */
export type ElectricalCode='adc2Wifi'|'echo5v'|'ws2812Level'|'max7219Level'|'rc522Level'|'servoSupply'|'stripSupply'|'railBudget'|'sdSupply'|'i2cPullup5v'|'rail3v3';
export type ElectricalIssue={code:ElectricalCode;level:'error'|'warning';message:string;pins:number[];blockId?:string};

/** ADC2 channels: the Wi-Fi driver owns ADC2, so analogRead on them fails while Wi-Fi runs. */
const ADC2:Partial<Record<string,number[]>>={classic:[0,2,4,12,13,14,15,25,26,27],s3:[11,12,13,14,15,16,17,18,19,20],c3:[5]};
const ADC1:Partial<Record<string,number[]>>={classic:[32,33,34,35,36,39],s3:[1,2,3,4,5,6,7,8,9,10],c3:[0,1,2,3,4]};
function espFamily(id:BoardId):string|null{
 if(id==='esp32dev'||isLcdwiki(id))return 'classic';
 if(id==='esp32-s3-devkitc-1')return 's3';
 if(id.startsWith('esp32-c3'))return 'c3';
 return null;
}
/** What turns Wi-Fi on in the generated firmware, for the message. */
function wifiUse(p:Project):string|null{
 if(p.web)return p.web.ota?tr('веб-панель і оновлення по Wi-Fi'):tr('веб-панель');
 if(p.link?.transport==='espnow'&&p.blocks.some(b=>isLinkKind(b.kind)))return 'ESP-NOW';
 return null;
}

/** Current a board can give its modules, mA: from the logic-voltage pin (3V3 or 5V) and from 5V/VIN on USB. */
function budget(id:BoardId):{logic:number;usb5:number}{
 const b=boards[id];
 if(id==='attiny85'||id==='esp01_1m')return {logic:0,usb5:0}; // powered by whatever the user wires: unknown
 if(b.platform==='atmelavr')return {logic:450,usb5:450};       // 5 V logic straight from USB
 if(isLcdwiki(id))return {logic:250,usb5:450};                // the panel and backlight share the regulator
 if(id==='esp32-c3-supermini')return {logic:300,usb5:450};
 if(b.platform==='espressif8266')return {logic:350,usb5:450};
 if(b.platform==='raspberrypi')return {logic:300,usb5:450};   // 3V3(OUT): «keep under 300 mA»
 return {logic:500,usb5:450};                                  // ESP32 dev boards: 800 mA LDO minus the chip
}
/** Typical module draw, mA, and the pin it is fed from: the board's logic voltage or 5 V. */
function draw(b:Block,boardV:number):{mA:number;rail:'logic'|'5v'}|null{
 const logic=(mA:number)=>({mA,rail:'logic' as const}),five=(mA:number)=>({mA,rail:boardV===5?'logic' as const:'5v' as const});
 switch(b.kind){
  case 'rfid':return logic(30);
  case 'sdlog':return five(100); // the common 6-pin module regulates 5 V down to 3.3 V itself
  case 'tm1637':return logic(30);
  case 'hx711':case 'pir':case 'encoder':case 'joystick':case 'hc165':return logic(2);
  case 'hc595':return logic(5);
  case 'hcsr04':return five(15);
  case 'dfplayer':return five(100);
  case 'max7219':return five(150);
  case 'uln2003':return five(240);
  default:return isSensor(b.kind)?logic(2):null;
 }
}

export function electricalIssues(project:Project,id:BoardId):ElectricalIssue[]{
 const board=boards[id];if(!board)return [];
 const p=expandMacros(project),out:ElectricalIssue[]=[],v=board.voltage;
 const pinsOf=(b:Block)=>isPeripheral(b.kind)?peripheralPins(b as Block&{kind:PeripheralKind}):[];
 // ADC2 and Wi-Fi
 const fam=espFamily(id),wifi=wifiUse(p);
 if(fam&&wifi){
  const adc2=ADC2[fam]!,free=ADC1[fam]!.filter(x=>board.adc.includes(x));
  const analog=[...p.blocks.filter(b=>b.kind==='adc'&&usesPin(b.kind)).map(b=>({b,pin:b.pin})),
   ...p.blocks.flatMap(b=>pinsOf(b).filter(x=>x.role.mode==='adc').map(x=>({b,pin:x.pin})))];
  for(const {b,pin} of analog)if(adc2.includes(pin))out.push({code:'adc2Wifi',level:'error',pins:[pin],blockId:b.id,
   message:tr('GPIO {0} — канал ADC2, а проєкт вмикає Wi-Fi ({1}): поки Wi-Fi працює, ADC2 не читається. Перенесіть аналоговий вхід на ADC1{2}.',pin,wifi,free.length?': GPIO '+free.join(', '):'')});
 }
 for(const b of p.blocks){
  const pins=pinsOf(b),at=(role:string)=>pins.find(x=>x.role.role===role)?.pin;
  if(b.kind==='hcsr04'&&v<5){const echo=at('echo');if(echo!==undefined)out.push({code:'echo5v',level:'warning',pins:[echo],blockId:b.id,message:tr('HC-SR04 ECHO на GPIO {0} видає 5 В, а плата — 3,3 В: поставте дільник 1 кОм / 2 кОм.',echo)});}
  if(b.kind==='ws2812'&&v<5){const din=at('din');if(din!==undefined)out.push({code:'ws2812Level',level:'warning',pins:[din],blockId:b.id,message:tr('WS2812 DIN на GPIO {0}: сигнал 3,3 В для стрічки на 5 В на межі розпізнавання. Поставте перетворювач рівня (74AHCT125) або живіть першу мікросхему від ~4,5 В.',din)});}
  if(b.kind==='max7219'&&v<5)out.push({code:'max7219Level',level:'warning',pins:pins.map(x=>x.pin),blockId:b.id,message:tr('MAX7219 від 5 В чекає на входах щонайменше 3,5 В, а плата дає 3,3 В: поставте перетворювач рівня на DIN, CLK і CS.')});
  if(b.kind==='rfid'&&v>=5){
   const spi=spiPins[id],lines=[...pins.map(x=>x.pin),...(spi?[spi.sck,spi.mosi]:[])];
   out.push({code:'rc522Level',level:'warning',pins:lines,blockId:b.id,message:tr('RC522 — модуль на 3,3 В: живлення лише від 3V3, а лінії SDA/CS, RST, SCK і MOSI від 5-вольтової плати — через перетворювач рівня або дільники.')});
  }
 }
 // microSD: the common 6-pin module (AMS1117 + 74LVC125) needs 5 V on VCC; from 3V3 the card is underfed.
 const sd=p.blocks.find(b=>b.kind==='sdlog');
 if(sd&&v<5)out.push({code:'sdSupply',level:'warning',pins:pinsOf(sd).map(x=>x.pin),blockId:sd.id,message:tr('Модуль microSD зі стабілізатором (6 пінів, AMS1117) живіть від 5V/VIN, а не від 3V3 — інакше картці бракує напруги. Модуль без стабілізатора — навпаки, лише від 3V3.')});
 // I²C backpacks for character LCDs run from 5 V and pull SDA/SCL up to 5 V.
 const lcd=(p.i2c?.devices??[]).filter(d=>d.model==='LCD1602'||d.model==='LCD2004');
 if(lcd.length&&v<5&&p.i2c)out.push({code:'i2cPullup5v',level:'warning',pins:[p.i2c.bus.sda,p.i2c.bus.scl],message:tr('{0} з I²C-перехідником (PCF8574) живиться від 5 В і підтягує SDA/SCL до 5 В: для плати на 3,3 В поставте перетворювач рівня або замініть підтяжки на 4,7 кОм до 3V3.',lcd.map(d=>d.model).join(', '))});
 // 3.3 V modules on a 5 V board hang on its small 3V3 pin: on a Nano that is the USB chip's ~50 mA.
 const rf=p.blocks.find(b=>b.kind==='rfid');
 if(rf&&v===5&&id.startsWith('nano'))out.push({code:'rail3v3',level:'warning',pins:[],blockId:rf.id,message:tr('RC522 живиться від 3V3, а вивід 3V3 у Nano дає лише близько 50 мА (від мікросхеми USB), а RC522 при передаванні бере до 100 мА: поставте окремий стабілізатор 3,3 В (наприклад, AMS1117-3.3 від 5V).')});
 // Supply: servos and long strips need their own; the rest is summed per supply pin.
 const servos=p.blocks.filter(b=>b.kind==='servo');
 if(servos.length)out.push({code:'servoSupply',level:'warning',pins:servos.flatMap(s=>pinsOf(s).map(x=>x.pin)),blockId:servos[0].id,message:tr('Сервоприводи ({0} шт.) на старті й під навантаженням беруть сотні мА (SG90 у заклиненні — до ~650 мА, MG996R — понад 1 А): живіть їх від окремого джерела 5 В, GND з\'єднайте з платою.',servos.length)});
 let stripMa=0;const strips=p.blocks.filter(b=>b.kind==='ws2812');
 for(const s of strips)stripMa+=Math.max(1,Math.round(Number(s.number)||1))*60;
 if(stripMa>400)out.push({code:'stripSupply',level:'warning',pins:strips.flatMap(s=>pinsOf(s).map(x=>x.pin)),blockId:strips[0].id,message:tr('Стрічки WS2812 на повній яскравості білим беруть до {0} мА: понад ~400 мА живіть їх від окремого джерела 5 В, GND спільний.',stripMa)});
 const lim=budget(id);
 if(lim.logic){
  const sum={logic:0,'5v':0};
  for(const b of p.blocks){const d=draw(b,v);if(d)sum[d.rail]+=d.mA;}
  if(!isLcdwiki(id))sum.logic+=(p.displays?.length??0)*80; // external TFT with backlight
  for(const d of p.i2c?.devices??[])sum.logic+=/SSD1306|SH1106|OLED/i.test(d.model??'')?20:3;
  const pinName=v===5?'5V':'3V3';
  if(sum.logic>lim.logic)out.push({code:'railBudget',level:'warning',pins:[],message:tr('Модулі від виводу {0} беруть орієнтовно {1} мА, а плата безпечно дає близько {2} мА: живіть частину модулів від окремого джерела (GND спільний).',pinName,sum.logic,lim.logic)});
  if(v<5&&sum['5v']>lim.usb5)out.push({code:'railBudget',level:'warning',pins:[],message:tr('Модулі від виводу 5V (VIN) беруть орієнтовно {0} мА, а USB дає близько {1} мА: потрібне окреме джерело 5 В (GND спільний).',sum['5v'],lim.usb5)});
 }
 return out;
}
