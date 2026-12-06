/**
 * Modules as they look: the pin header in the order printed on the real module (VCC, GND and
 * signals in their places, unused pins shown but not wired) and a small drawing of the part.
 * `ref` ties a header pin to a wiring line: a signal label from the module card, 'VCC', 'GND', or
 * nothing for a pin the project leaves free. Pin orders follow the common breakout boards (HC-SR04,
 * KY-040, KY-001 DS18B20, the 3-pin DHT module, RC522, Catalex microSD, TM1637, MAX7219, SSD1306
 * GND-first); clones from other makers may differ, which the board view says in its notes.
 */
export type ArtPin={label:string;ref?:string;hint?:string};
export type ModuleArt={name:string;pins:ArtPin[];body:string;draw:(x:number,y:number,w:number,h:number)=>string};

const r=(x:number,y:number,w:number,h:number,fill:string,extra='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" '+extra+'/>';
const c=(x:number,y:number,rad:number,fill:string,extra='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+rad+'" fill="'+fill+'" '+extra+'/>';
const t=(x:number,y:number,s:string,size=8,fill='#f1f3f5',extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" text-anchor="middle" '+extra+'>'+s+'</text>';
const P=(label:string,ref?:string,hint?:string):ArtPin=>({label,ref,hint});
/** SPI lines come from the «Шина SPI» card, which wires them for every SPI module. */
const SPI=(label:string)=>P(label,undefined,'SPI');

/** The drawing fits the box (x, y, w, h); everything is plain SVG shapes. */
const ART:Record<string,Omit<ModuleArt,'name'>>={
 hcsr04:{body:'#1864ab',pins:[P('VCC','VCC'),P('TRIG','TRIG'),P('ECHO','ECHO'),P('GND','GND')],
  draw:(x,y,w,h)=>{const rr=Math.min(w/4.6,h/2.6);return r(x,y,w,h,'#1864ab','rx="4"')+[x+w*0.27,x+w*0.73].map(cx=>c(cx,y+h/2,rr,'#ced4da','stroke="#868e96" stroke-width="2"')+c(cx,y+h/2,rr*0.62,'#495057')+c(cx,y+h/2,rr*0.3,'#adb5bd')).join('')+r(x+w/2-6,y+4,12,8,'#e9ecef','rx="1"');}},
 servo:{body:'#1c7ed6',pins:[P('GND','GND'),P('VCC','VCC'),P('SIG','SIG')],
  draw:(x,y,w,h)=>r(x+4,y+h*0.25,w-8,h*0.5,'#1c7ed6','rx="3"')+c(x+w*0.3,y+h/2,Math.min(w,h)*0.14,'#f8f9fa')+r(x+w*0.3-4,y+h*0.2,8,h*0.6,'#f8f9fa','rx="4"')+t(x+w*0.68,y+h/2+3,'SG90',9,'#e7f5ff')
   +['#8b5a2b','#e03131','#fd7e14'].map((col,i)=>r(x,y+h*0.42+i*4,8,3,col)).join('')},
 ws2812:{body:'#212529',pins:[P('5V','VCC'),P('DIN','DIN'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x,y+h*0.3,w,h*0.4,'#f8f9fa','rx="2"')+[0,1,2,3].map(i=>r(x+6+i*(w-12)/4,y+h*0.36,(w-12)/4-6,h*0.28,'#fff9db','stroke="#adb5bd"')+c(x+6+i*(w-12)/4+((w-12)/4-6)/2,y+h/2,3,'#ffd43b')).join('')},
 tm1637:{body:'#1864ab',pins:[P('CLK','CLK'),P('DIO','DIO'),P('VCC','VCC'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#1864ab','rx="3"')+r(x+5,y+h*0.2,w-10,h*0.6,'#212529')+t(x+w/2,y+h/2+6,'8.8:8.8',Math.min(16,h*0.4),'#ff6b6b','font-family="monospace" font-weight="700"')},
 max7219:{body:'#1864ab',pins:[P('VCC','VCC'),P('GND','GND'),P('DIN','DIN'),P('CS','CS'),P('CLK','CLK')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#1864ab','rx="3"')+r(x+4,y+h*0.25,w-8,h*0.5,'#212529')+t(x+w/2,y+h/2+5,'88888888',Math.min(13,w/8),'#ff6b6b','font-family="monospace" font-weight="700"')},
 joystick:{body:'#212529',pins:[P('GND','GND'),P('+5V','VCC'),P('VRx','VRx / VRy'),P('VRy'),P('SW')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.8;return r(x+(w-s)/2,y+(h-s)/2,s,s,'#212529','rx="4"')+c(x+w/2,y+h/2,s*0.36,'#343a40')+c(x+w/2,y+h/2,s*0.24,'#495057','stroke="#868e96"');}},
 pir:{body:'#2b8a3e',pins:[P('VCC','VCC'),P('OUT','OUT'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x,y+h*0.1,w,h*0.8,'#2b8a3e','rx="3"')+c(x+w/2,y+h/2,Math.min(w,h)*0.36,'#f8f9fa','stroke="#dee2e6"')+c(x+w/2,y+h/2,Math.min(w,h)*0.22,'#e9ecef')},
 hx711:{body:'#2b8a3e',pins:[P('GND','GND'),P('DT','DOUT'),P('SCK','SCK'),P('VCC','VCC')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#2b8a3e','rx="3"')+r(x+w*0.3,y+h*0.3,w*0.4,h*0.4,'#212529')+t(x+w/2,y+h/2+3,'HX711',8,'#adb5bd')},
 uln2003:{body:'#2b8a3e',pins:[P('IN1','IN1'),P('IN2','IN2'),P('IN3','IN3'),P('IN4','IN4'),P('−','GND'),P('+','VCC')],
  draw:(x,y,w,h)=>r(x,y,w*0.55,h,'#2b8a3e','rx="3"')+r(x+6,y+h*0.25,w*0.3,h*0.5,'#212529')+[0,1,2,3].map(i=>c(x+w*0.5,y+h*0.2+i*h*0.2,3,'#ff6b6b')).join('')
   +c(x+w*0.8,y+h/2,Math.min(w*0.2,h*0.4),'#ced4da','stroke="#868e96"')+t(x+w*0.8,y+h/2+3,'28BYJ',7,'#343a40')},
 rfid:{body:'#1864ab',pins:[P('SDA','SDA/CS'),SPI('SCK'),SPI('MOSI'),SPI('MISO'),P('IRQ'),P('GND','GND'),P('RST','RST'),P('3.3V','VCC')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#1864ab','rx="3"')+'<rect x="'+(x+8)+'" y="'+(y+8)+'" width="'+(w-16)+'" height="'+(h-16)+'" fill="none" stroke="#e9ecef" stroke-width="2" rx="6"/>'+'<rect x="'+(x+14)+'" y="'+(y+14)+'" width="'+(w-28)+'" height="'+(h-28)+'" fill="none" stroke="#e9ecef" stroke-width="1.5" rx="4"/>'+t(x+w/2,y+h/2+3,'RC522',8)},
 sdlog:{body:'#1864ab',pins:[P('CS','CS'),SPI('SCK'),SPI('MOSI'),SPI('MISO'),P('VCC','VCC'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#1864ab','rx="3"')+r(x+w*0.25,y+h*0.2,w*0.5,h*0.6,'#ced4da','rx="2"')+r(x+w*0.32,y+h*0.3,w*0.36,h*0.4,'#343a40','rx="2"')+t(x+w/2,y+h/2+3,'microSD',7,'#adb5bd')},
 dfplayer:{body:'#212529',pins:[P('VCC','VCC'),P('RX','TX → RX'),P('TX'),P('DAC_R'),P('DAC_L'),P('SPK1'),P('GND','GND'),P('SPK2'),P('BUSY','BUSY')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#212529','rx="3"')+r(x+w*0.2,y+h*0.15,w*0.6,h*0.35,'#adb5bd','rx="2"')+t(x+w/2,y+h*0.75,'DFPlayer',8)},
 keypad:{body:'#212529',pins:[P('R1','R1'),P('R2','R2'),P('R3','R3'),P('R4','R4'),P('C1','C1'),P('C2','C2'),P('C3','C3'),P('C4','C4')],
  draw:(x,y,w,h)=>{const k=['1','2','3','A','4','5','6','B','7','8','9','C','*','0','#','D'],s=Math.min(w,h)/4.4;return r(x,y,s*4.4,s*4.4,'#212529','rx="4"')+k.map((v,i)=>r(x+s*0.2+(i%4)*s*1.05,y+s*0.2+Math.floor(i/4)*s*1.05,s*0.9,s*0.9,i%4===3?'#e03131':'#1c7ed6','rx="2"')+t(x+s*0.65+(i%4)*s*1.05,y+s*0.85+Math.floor(i/4)*s*1.05,v,Math.max(6,s*0.5))).join('');}},
 encoder:{body:'#212529',pins:[P('GND','GND'),P('+','VCC'),P('SW'),P('DT','DT'),P('CLK','CLK')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.8;return r(x+(w-s)/2,y+(h-s)/2,s,s,'#212529','rx="3"')+c(x+w/2,y+h/2,s*0.3,'#adb5bd')+c(x+w/2,y+h/2,s*0.18,'#495057')+r(x+w/2-1.5,y+h/2-s*0.18,3,s*0.18,'#ced4da');}},
 buzzer:{body:'#212529',pins:[P('+','OUT'),P('−','GND')],
  draw:(x,y,w,h)=>c(x+w/2,y+h/2,Math.min(w,h)*0.4,'#212529','stroke="#495057" stroke-width="2"')+c(x+w/2,y+h/2,3,'#868e96')+t(x+w/2,y+h/2-Math.min(w,h)*0.18,'+',9,'#adb5bd')},
 hc595:{body:'#212529',pins:[P('VCC','VCC'),P('DS','DS'),P('OE',undefined,'→ GND'),P('ST_CP','ST_CP'),P('SH_CP','SH_CP'),P('MR',undefined,'→ VCC'),P('Q7′'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x+w*0.25,y+4,w*0.5,h-8,'#212529','rx="2"')+c(x+w/2,y+8,3,'#495057')+t(x+w/2,y+h/2,'74HC595',8,'#adb5bd','transform="rotate(90 '+(x+w/2)+' '+(y+h/2)+')"')},
 hc165:{body:'#212529',pins:[P('VCC','VCC'),P('PL','PL (SH/LD)'),P('CP','CP (CLK)'),P('CE',undefined,'→ GND'),P('Q7','Q7'),P('GND','GND')],
  draw:(x,y,w,h)=>r(x+w*0.25,y+4,w*0.5,h-8,'#212529','rx="2"')+c(x+w/2,y+8,3,'#495057')+t(x+w/2,y+h/2,'74HC165',8,'#adb5bd','transform="rotate(90 '+(x+w/2)+' '+(y+h/2)+')"')},
 stepper:{body:'#c92a2a',pins:[P('EN',undefined,'→ GND'),P('MS1'),P('MS2'),P('MS3'),P('RST',undefined,'↔ SLP'),P('SLP'),P('STEP','STEP'),P('DIR','DIR'),P('VDD','VCC'),P('GND','GND')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.85;return r(x+(w-s)/2,y+(h-s)/2,s,s,'#c92a2a','rx="2"')+r(x+w/2-s*0.2,y+h/2-s*0.2,s*0.4,s*0.4,'#212529')+c(x+w/2+s*0.32,y+h/2-s*0.32,s*0.08,'#ced4da')+t(x+w/2,y+h/2+s*0.42,'A4988',7);}},
 dht:{body:'#1c7ed6',pins:[P('+','VCC'),P('out','DATA'),P('−','GND')],
  draw:(x,y,w,h)=>{const s=Math.min(w*0.7,h*0.9);let g='';for(let i=0;i<5;i++)for(let j=0;j<4;j++)g+=r(x+(w-s*0.6)/2+j*s*0.16,y+(h-s)/2+s*0.1+i*s*0.14,s*0.1,s*0.08,'#adb5bd');return r(x+(w-s*1.1)/2,y+(h-s)/2-2,s*1.1,s+4,'#1c7ed6','rx="3"')+r(x+(w-s*0.7)/2,y+(h-s)/2,s*0.7,s,'#f8f9fa','rx="3"')+g;}},
 ds18b20:{body:'#212529',pins:[P('−','GND'),P('+V','VCC'),P('S','DATA')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.6;return '<path d="M '+(x+w/2-s/2)+' '+(y+h/2+s*0.2)+' V '+(y+h/2-s*0.1)+' A '+(s/2)+' '+(s/2)+' 0 0 1 '+(x+w/2+s/2)+' '+(y+h/2-s*0.1)+' V '+(y+h/2+s*0.2)+' Z" fill="#212529"/>'+[-1,0,1].map(i=>r(x+w/2+i*s*0.3-1,y+h/2+s*0.2,2,s*0.5,'#adb5bd')).join('')+t(x+w/2,y+h/2+2,'18B20',Math.max(6,s*0.22),'#adb5bd');}},
 button:{body:'#212529',pins:[P('S','IN'),P('+','VCC'),P('−','GND')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.7;return r(x+(w-s)/2,y+(h-s)/2,s,s,'#343a40','rx="2"')+c(x+w/2,y+h/2,s*0.3,'#212529','stroke="#868e96"')+[0,1,2,3].map(i=>c(x+(w-s)/2+(i%2)*s,y+(h-s)/2+Math.floor(i/2)*s,2,'#adb5bd')).join('');}},
 pot:{body:'#1c7ed6',pins:[P('VCC','VCC'),P('SIG','SIG'),P('GND','GND')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.75;return r(x+(w-s)/2,y+(h-s)/2,s,s,'#1c7ed6','rx="2"')+c(x+w/2,y+h/2,s*0.32,'#e9ecef')+r(x+w/2-1.5,y+h/2-s*0.32,3,s*0.32,'#495057');}},
 led:{body:'#212529',pins:[P('+','OUT','220 Ω'),P('−','GND')],
  draw:(x,y,w,h)=>{const s=Math.min(w,h)*0.5;return '<path d="M '+(x+w/2-s/2)+' '+(y+h/2+s*0.3)+' V '+(y+h/2-s*0.1)+' A '+(s/2)+' '+(s/2)+' 0 0 1 '+(x+w/2+s/2)+' '+(y+h/2-s*0.1)+' V '+(y+h/2+s*0.3)+' Z" fill="#ff8787" stroke="#c92a2a"/>'+r(x+w/2-s*0.6,y+h/2+s*0.3,s*1.2,3,'#c92a2a')+r(x+w/2-s*0.3,y+h/2+s*0.3,2,s*0.6,'#adb5bd')+r(x+w/2+s*0.3-2,y+h/2+s*0.3,2,s*0.8,'#adb5bd');}},
 tft:{body:'#c92a2a',pins:[P('VCC','VCC'),P('GND','GND'),P('CS','CS'),P('RESET','RST'),P('DC','DC'),SPI('SDI (MOSI)'),SPI('SCK'),P('LED',undefined,'→ VCC'),SPI('SDO (MISO)')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#c92a2a','rx="3"')+r(x+5,y+5,w-10,h-10,'#212529')+r(x+8,y+8,w-16,h-16,'#1c7ed6','opacity=".55"')},
 oled:{body:'#212529',pins:[P('GND','GND'),P('VCC','VCC'),P('SCL','SCL'),P('SDA','SDA')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#1864ab','rx="3"')+r(x+5,y+h*0.2,w-10,h*0.6,'#212529')+t(x+w/2,y+h/2+3,'OLED',9,'#74c0fc')},
 lcd:{body:'#2b8a3e',pins:[P('GND','GND'),P('VCC','VCC'),P('SDA','SDA'),P('SCL','SCL')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#2b8a3e','rx="3"')+r(x+6,y+h*0.18,w-12,h*0.64,'#212529')+r(x+10,y+h*0.26,w-20,h*0.48,'#94d82d')+t(x+w/2,y+h/2+4,'LCD 16×2 I²C',9,'#2b8a3e','font-family="monospace" font-weight="700"')},
 i2c:{body:'#2b8a3e',pins:[P('VCC','VCC'),P('GND','GND'),P('SCL','SCL'),P('SDA','SDA')],
  draw:(x,y,w,h)=>r(x,y,w,h,'#2b8a3e','rx="3"')+r(x+w*0.35,y+h*0.3,w*0.3,h*0.4,'#212529')+t(x+w/2,y+h*0.9,'I²C',8)},
};
/** Which drawing a module card gets: by block kind first, then by what the card is. */
export function moduleArt(kind:string|undefined,title:string,lines:{label:string}[],display?:'oled'|'lcd'):ModuleArt|null{
 const pick=(key:string)=>({name:key,...ART[key]});
 if(kind&&ART[kind])return pick(kind);
 if(kind==='dht11Temp'||kind==='dht11Humidity'||kind==='dht22Temp'||kind==='dht22Humidity')return pick('dht');
 if(kind==='ds18b20Temp')return pick('ds18b20');
 if(kind==='input'&&lines.length===1)return pick('button');
 if(kind==='adc'&&lines.length===1)return pick('pot');
 if(kind==='output'&&lines.length===1)return pick('led');
 if(/ TFT$/.test(title))return pick('tft');
 if(!kind&&lines.length===2&&lines[0].label==='SDA'&&lines[1].label==='SCL')return pick(display??'i2c');
 return null;
}
/** PCB colour of a drawn module (the 3D bench paints the module's sides with it). */
export const artBody=(key:string)=>ART[key]?.body??'#2b2f36';
/** Draws a module's art into its box (the board view calls this). */
export function drawArt(key:string,x:number,y:number,w:number,h:number):string{return ART[key]?.draw(x,y,w,h)??'';}
