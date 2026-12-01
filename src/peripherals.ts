/**
 * Peripheral blocks that drive modules through one or more named GPIO roles: buzzer (tone),
 * HC-SR04 ultrasonic ranger, KY-040 rotary encoder, STEP/DIR stepper driver (A4988, DRV8825,
 * TB6600), hobby servo, WS2812 strip, TM1637 4-digit and MAX7219 8-digit displays.
 * Only WS2812 (Adafruit NeoPixel) and the AVR/ESP8266 servo (Servo.h) use libraries; TM1637,
 * MAX7219 and the ESP32 servo (LEDC) are driven directly.
 */
export type PinMode='in'|'out';
export type PeripheralKind='buzzer'|'hcsr04'|'encoder'|'stepper'|'servo'|'ws2812'|'tm1637'|'max7219';
export type Role={role:string;label:string;mode:PinMode};
type Param={field:'number'|'interval';label:string;min:number;max:number;default:number};
type Def={label:string;roles:Role[];ports:string[];input:'bool'|'number';output:'number'|null;param?:Param;note?:string;color?:boolean;limit?:number};

export const peripherals:Record<PeripheralKind,Def>={
 buzzer:{label:'ЗУМЕР',roles:[{role:'out',label:'OUT',mode:'out'}],ports:['a'],input:'bool',output:null,param:{field:'number',label:'Частота, Гц',min:31,max:20000,default:2000},note:'На AVR tone() займає Timer2: ШІМ на пінах 3 і 11 недоступний.'},
 hcsr04:{label:'HC-SR04 см',roles:[{role:'trig',label:'TRIG',mode:'out'},{role:'echo',label:'ECHO',mode:'in'}],ports:[],input:'bool',output:'number',param:{field:'interval',label:'Період вимірювання, мс',min:60,max:60000,default:100},note:'ECHO видає 5 В: на платах 3,3 В потрібен дільник напруги.'},
 encoder:{label:'ЕНКОДЕР KY-040',roles:[{role:'clk',label:'CLK',mode:'in'},{role:'dt',label:'DT',mode:'in'}],ports:['reset'],input:'bool',output:'number'},
 stepper:{label:'КРОКОВИЙ STEP/DIR',roles:[{role:'step',label:'STEP',mode:'out'},{role:'dir',label:'DIR',mode:'out'}],ports:['a'],input:'number',output:'number',param:{field:'number',label:'Швидкість, кроків/с',min:1,max:5000,default:400},note:'Один крок за цикл програми: реальна швидкість обмежена часом циклу.'},
 servo:{label:'СЕРВО °',roles:[{role:'sig',label:'SIG',mode:'out'}],ports:['a'],input:'number',output:null,limit:4,note:'Кут 0–180°. Живлення серво — окреме джерело 5 В зі спільною землею. На AVR бібліотека Servo займає Timer1 (Mega — Timer5): ШІМ на пінах 9 і 10 (Mega — 44, 45, 46) недоступний.'},
 ws2812:{label:'WS2812 %',roles:[{role:'din',label:'DIN',mode:'out'}],ports:['a'],input:'number',output:null,color:true,limit:4,param:{field:'number',label:'Кількість світлодіодів',min:1,max:300,default:8},note:'Вхід 0–100 % засвічує відповідну частину стрічки. Кожен світлодіод до 60 мА при 5 В.'},
 tm1637:{label:'TM1637 4 цифри',roles:[{role:'clk',label:'CLK',mode:'out'},{role:'dio',label:'DIO',mode:'out'}],ports:['a'],input:'number',output:null,param:{field:'number',label:'Яскравість 0–7',min:0,max:7,default:4},note:'Показує ціле від −999 до 9999, інакше «----».'},
 max7219:{label:'MAX7219 8 цифр',roles:[{role:'din',label:'DIN',mode:'out'},{role:'clk',label:'CLK',mode:'out'},{role:'cs',label:'CS',mode:'out'}],ports:['a'],input:'number',output:null,param:{field:'interval',label:'Знаків після коми',min:0,max:3,default:1},note:'Модуль 7-сегментного індикатора на 8 цифр. Число, що не вміщається, показується як «--------».'},
};
export const isPeripheral=(k:string):k is PeripheralKind=>Object.hasOwn(peripherals,k);
export const HCSR04_MIN_CM=2, HCSR04_MAX_CM=400;

type PinBlock={id:string;kind:PeripheralKind;pins?:Record<string,number>;number?:number;interval?:number;color?:string};
export const COLOR=/^#[0-9a-fA-F]{6}$/;
export const DEFAULT_COLOR='#00c060';
export function peripheralPins(b:PinBlock):{role:Role;pin:number}[]{
 return peripherals[b.kind].roles.map(role=>({role,pin:b.pins?.[role.role] as number}));
}
export function validatePeripheral(b:PinBlock){
 const d=peripherals[b.kind];
 for(const {role,pin} of peripheralPins(b))if(!Number.isInteger(pin)||pin<0||pin>69)throw Error('Invalid or duplicate GPIO: '+String(pin)+' ('+role.label+') '+b.id);
 if(d.param){const v=b[d.param.field];if(!Number.isInteger(v)||v!<d.param.min||v!>d.param.max)throw Error('Invalid parameter: '+b.id);}
 if(d.color&&!(typeof b.color==='string'&&COLOR.test(b.color)))throw Error('Invalid colour: '+b.id);
}
/** Default pins for a new block: the lowest free GPIOs of the board that suit each role. */
export function autoPins(kind:PeripheralKind,board:{gpio:number[];inputOnly:number[];caution:number[]},used:Set<number>):Record<string,number>{
 const out:Record<string,number>={},taken=new Set(used);
 for(const role of peripherals[kind].roles){
  const ok=board.gpio.filter(p=>!taken.has(p)&&(role.mode==='in'||!board.inputOnly.includes(p)));
  const pin=ok.find(p=>!board.caution.includes(p))??ok[0];
  if(pin!==undefined){out[role.role]=pin;taken.add(pin);}
 }
 return out;
}

/** Text a TM1637 shows for a value: integer, right-aligned in 4 positions, or dashes. */
export function tm1637Text(v:number):string{
 if(!Number.isFinite(v)||v>=9999.5||v<=-999.5)return '----';
 const n=v<0?-Math.round(-v):Math.round(v);
 return String(n).padStart(4,' ');
}
/** Text a MAX7219 shows: 8 digit positions, the decimal point attached to the digit before it. */
export function max7219Text(v:number,dec:number):string{
 const x=v*10**dec;
 if(!Number.isFinite(x)||x>=99999999.5||x<=-9999999.5)return '--------';
 const n=x<0?-Math.round(-x):Math.round(x),a=Math.abs(n),digits=String(a).padStart(dec+1,'0');
 if(digits.length+(n<0?1:0)>8)return '--------';
 const body=(n<0?'-':'')+(dec?digits.slice(0,-dec)+'.'+digits.slice(-dec):digits);
 return ' '.repeat(8-digits.length-(n<0?1:0))+body;
}
const RT_TM1637=`struct StudioTM1637 {
  uint8_t c, d; long last; bool shown;
  static void w() { delayMicroseconds(5); }
  void lo(uint8_t p) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  void hi(uint8_t p) { pinMode(p, INPUT); }
  void begin(uint8_t cc, uint8_t dd) { c = cc; d = dd; shown = false; hi(c); hi(d); }
  void start() { hi(d); hi(c); w(); lo(d); w(); }
  void stop() { lo(c); w(); lo(d); w(); hi(c); w(); hi(d); w(); }
  void put(uint8_t b) { for (uint8_t i = 0; i < 8; i++) { lo(c); w(); if (b & 1) hi(d); else lo(d); w(); hi(c); w(); b >>= 1; } lo(c); hi(d); w(); hi(c); w(); lo(c); w(); }
  void show(double v, uint8_t bright) {
    const bool dash = !isfinite(v) || v >= 9999.5 || v <= -999.5;
    const long n = dash ? -100000L : lround(v);
    if (shown && n == last) return;
    last = n; shown = true;
    static const uint8_t S[10] = {0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f};
    char t[12]; uint8_t seg[4];
    if (dash) { for (uint8_t i = 0; i < 4; i++) t[i] = '-'; } else snprintf(t, sizeof t, "%4ld", n);
    for (uint8_t i = 0; i < 4; i++) seg[i] = t[i] == '-' ? 0x40 : (t[i] >= '0' && t[i] <= '9') ? S[t[i] - '0'] : 0;
    start(); put(0x40); stop(); start(); put(0xC0); for (uint8_t i = 0; i < 4; i++) put(seg[i]); stop(); start(); put(0x88 | (bright & 7)); stop();
  }
};`;
const RT_MAX7219=`struct StudioMAX7219 {
  uint8_t din, clk, cs; long last; bool shown;
  void send(uint8_t a, uint8_t v) { digitalWrite(cs, LOW); shiftOut(din, clk, MSBFIRST, a); shiftOut(din, clk, MSBFIRST, v); digitalWrite(cs, HIGH); }
  void begin(uint8_t i, uint8_t c, uint8_t s) { din = i; clk = c; cs = s; shown = false; pinMode(din, OUTPUT); pinMode(clk, OUTPUT); pinMode(cs, OUTPUT); digitalWrite(cs, HIGH); send(0x0F, 0); send(0x0C, 0); send(0x0B, 7); send(0x09, 0xFF); send(0x0A, 8); for (uint8_t r = 1; r <= 8; r++) send(r, 0x0F); send(0x0C, 1); }
  void show(double v, uint8_t dec) {
    static const double P[4] = {1.0, 10.0, 100.0, 1000.0};
    const double x = v * P[dec];
    bool dash = !isfinite(x) || x >= 99999999.5 || x <= -9999999.5;
    const long n = dash ? 0 : lround(x);
    uint8_t code[9]; uint8_t count = 0; unsigned long a = n < 0 ? (unsigned long)(-n) : (unsigned long)n;
    if (!dash) { do { code[count++] = a % 10; a /= 10; } while ((a > 0 || count <= dec) && count < 9); if (count + (n < 0) > 8) dash = true; }
    const long key = dash ? -2147483647L : n;
    if (shown && key == last) return;
    last = key; shown = true;
    for (uint8_t pos = 0; pos < 8; pos++) {
      uint8_t c = 0x0F;
      if (dash) c = 0x0A;
      else if (pos < count) { c = code[pos]; if (dec && pos == dec) c |= 0x80; }
      else if (pos == count && n < 0) c = 0x0A;
      send(pos + 1, c);
    }
  }
};`;
/**
 * LEDC channel for servo `index` with arduino-esp32 2.x, where channels are fixed by number:
 * tone() owns channel 0 (timer of channels 0–1), analogWrite() takes channels from the top
 * down, one per PWM pin, and two neighbouring channels share a timer. Servos take the channels
 * right below the analogWrite region, starting on an odd channel so no 50 Hz timer is shared
 * with an analogWrite or tone channel. Returns -1 when the board runs out of channels.
 * Core 3.x allocates channels and timers itself (ledcAttach).
 */
export function servoChannel(total:number,pwmPins:number,index:number):number{
 const ch=Math.floor((total-pwmPins)/2)*2-1-index;
 return ch>=2?ch:-1;
}
/** LEDC channel count per espressif32 PlatformIO board target (arduino-esp32 2.x numbering). */
export const LEDC_CHANNELS:Record<string,number>={esp32dev:16,'esp32-s3-devkitc-1':8,'esp32-c3-devkitm-1':6,'esp32-c6-devkitc-1':6};
const RT_SERVO=`#if defined(ARDUINO_ARCH_ESP32)
#include <soc/soc_caps.h>
#if defined(SOC_LEDC_SUPPORT_HS_MODE)
#define STUDIO_LEDC_CHANNELS (SOC_LEDC_CHANNEL_NUM * 2)
#else
#define STUDIO_LEDC_CHANNELS SOC_LEDC_CHANNEL_NUM
#endif
struct StudioServo {
  int pin, ch;
  void attach(int p, int index, int pwmPins) { pin = p; ch = (STUDIO_LEDC_CHANNELS - pwmPins) / 2 * 2 - 1 - index;
#if ESP_ARDUINO_VERSION_MAJOR >= 3
    (void)ch; ledcAttach(p, 50, 14);
#else
    if (ch < 2) { ch = -1; return; }
    ledcSetup(ch, 50, 14); ledcAttachPin(p, ch);
#endif
  }
  void write(double deg) { if (!(deg >= 0.0)) deg = 0.0; if (deg > 180.0) deg = 180.0; const uint32_t us = 544 + (uint32_t)(deg * (2400 - 544) / 180.0); const uint32_t duty = (uint32_t)((uint64_t)us * 16383ULL / 20000ULL);
#if ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(pin, duty);
#else
    if (ch >= 0) ledcWrite(ch, duty);
#endif
  }
};
#else
#include <Servo.h>
struct StudioServo {
  Servo s;
  void attach(int p, int, int) { s.attach(p); }
  void write(double deg) { if (!(deg >= 0.0)) deg = 0.0; if (deg > 180.0) deg = 180.0; s.write((int)(deg + 0.5)); }
};
#endif`;
const rgb=(c:string)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));

export function peripheralCpp(b:PinBlock,arg:(port:string)=>string,index=0,pwmPins=0):{globals:string[];setup:string[];body:string;includes?:string[];runtime?:string}{
 const id=b.id,p=Object.fromEntries(peripheralPins(b).map(x=>[x.role.role,x.pin]));
 switch(b.kind){
  case 'servo':return {runtime:RT_SERVO,globals:['static StudioServo sv_'+id+';','static double sv_last_'+id+' = -1.0;'],setup:['  sv_'+id+'.attach('+p.sig+', '+index+', '+pwmPins+');'],
   body:'  { const double a = constrain('+arg('a')+', 0.0, 180.0); if (fabs(a - sv_last_'+id+') >= 0.5) { sv_last_'+id+' = a; sv_'+id+'.write(a); } }'};
  case 'ws2812':{const [r,g,bl]=rgb(b.color!),n=b.number!;return {includes:['#include <Adafruit_NeoPixel.h>'],globals:['static Adafruit_NeoPixel np_'+id+'('+n+', '+p.din+', NEO_GRB + NEO_KHZ800);','static int16_t np_last_'+id+' = -1;'],setup:['  np_'+id+'.begin();','  np_'+id+'.clear();','  np_'+id+'.show();'],
   body:'  { const double pct = '+arg('a')+'; const int16_t lit = isnan(pct) ? 0 : (int16_t)(constrain(pct, 0.0, 100.0) * '+n+' / 100.0 + 0.5); if (lit != np_last_'+id+') { np_last_'+id+' = lit; for (uint16_t i = 0; i < '+n+'; i++) np_'+id+'.setPixelColor(i, i < lit ? np_'+id+'.Color('+r+', '+g+', '+bl+') : 0); np_'+id+'.show(); } }'};}
  case 'tm1637':return {runtime:RT_TM1637,globals:['static StudioTM1637 tm_'+id+';'],setup:['  tm_'+id+'.begin('+p.clk+', '+p.dio+');'],body:'  tm_'+id+'.show('+arg('a')+', '+b.number+');'};
  case 'max7219':return {runtime:RT_MAX7219,globals:['static StudioMAX7219 mx_'+id+';'],setup:['  mx_'+id+'.begin('+p.din+', '+p.clk+', '+p.cs+');'],body:'  mx_'+id+'.show('+arg('a')+', '+b.interval+');'};
  case 'buzzer':return {globals:['static bool bz_'+id+' = false;'],setup:['  pinMode('+p.out+', OUTPUT);'],
   body:'  if ('+arg('a')+') { if (!bz_'+id+') { tone('+p.out+', '+b.number+'); bz_'+id+' = true; } } else if (bz_'+id+') { noTone('+p.out+'); bz_'+id+' = false; }'};
  case 'hcsr04':return {globals:['static uint32_t us_t_'+id+' = 0;','static double us_cm_'+id+' = 0;'],setup:['  pinMode('+p.trig+', OUTPUT);','  digitalWrite('+p.trig+', LOW);','  pinMode('+p.echo+', INPUT);'],
   body:'  if ((uint32_t)(studio_now - us_t_'+id+') >= '+b.interval+'UL) { us_t_'+id+' = studio_now; digitalWrite('+p.trig+', LOW); delayMicroseconds(2); digitalWrite('+p.trig+', HIGH); delayMicroseconds(10); digitalWrite('+p.trig+', LOW); const unsigned long d = pulseIn('+p.echo+', HIGH, 25000UL); const double cm = d / 58.0; us_cm_'+id+' = (d && cm >= '+HCSR04_MIN_CM+'.0 && cm <= '+HCSR04_MAX_CM+'.0) ? cm : 0.0; }\n  double v_'+id+' = us_cm_'+id+';'};
  case 'encoder':return {globals:['static uint8_t enc_s_'+id+' = 0;','static int8_t enc_q_'+id+' = 0;','static int32_t enc_p_'+id+' = 0;'],
   setup:['  pinMode('+p.clk+', INPUT_PULLUP);','  pinMode('+p.dt+', INPUT_PULLUP);','  enc_s_'+id+' = (digitalRead('+p.clk+') << 1) | digitalRead('+p.dt+');'],
   body:'  { static const int8_t T[16] = {0,-1,1,0,1,0,0,-1,-1,0,0,1,0,1,-1,0}; const uint8_t s = (digitalRead('+p.clk+') << 1) | digitalRead('+p.dt+'); enc_q_'+id+' += T[(enc_s_'+id+' << 2) | s]; enc_s_'+id+' = s; if (enc_q_'+id+' >= 4) { enc_q_'+id+' = 0; if (enc_p_'+id+' < INT32_MAX) ++enc_p_'+id+'; } else if (enc_q_'+id+' <= -4) { enc_q_'+id+' = 0; if (enc_p_'+id+' > INT32_MIN) --enc_p_'+id+'; } if ('+arg('reset')+') enc_p_'+id+' = 0; }\n  double v_'+id+' = enc_p_'+id+';'};
  case 'stepper':return {globals:['static int32_t sm_pos_'+id+' = 0;','static uint32_t sm_last_'+id+' = 0;','static bool sm_hi_'+id+' = false;'],setup:['  pinMode('+p.step+', OUTPUT);','  pinMode('+p.dir+', OUTPUT);'],
   body:'  { const int32_t target = studio_to_int('+arg('a')+'); const uint32_t now = micros(); const uint32_t half = '+Math.max(1,Math.floor(500000/b.number!))+'UL; if (sm_hi_'+id+') { if ((uint32_t)(now - sm_last_'+id+') >= half) { digitalWrite('+p.step+', LOW); sm_hi_'+id+' = false; sm_last_'+id+' = now; } } else if (target != sm_pos_'+id+' && (uint32_t)(now - sm_last_'+id+') >= half) { const bool fwd = target > sm_pos_'+id+'; digitalWrite('+p.dir+', fwd ? HIGH : LOW); digitalWrite('+p.step+', HIGH); sm_hi_'+id+' = true; sm_last_'+id+' = now; sm_pos_'+id+' += fwd ? 1 : -1; } }\n  double v_'+id+' = sm_pos_'+id+';'};
 }
}

/** Simulator state and step for peripherals; external inputs come from the virtual stand. */
export type PeripheralState={pos:number;base:number;carry:number;last:number};
export const freshPeripheral=():PeripheralState=>({pos:0,base:0,carry:0,last:-1});
export function simulatePeripheral(b:PinBlock,s:PeripheralState,input:(port:string)=>boolean|number,external:boolean|number|undefined,delta:number):boolean|number{
 switch(b.kind){
  case 'servo':{const a=Math.max(0,Math.min(180,Number(input('a'))));if(Math.abs(a-s.last)>=0.5)s.last=a;return Math.max(0,s.last);}
  case 'ws2812':{const n=Number(input('a'));return Number.isNaN(n)?0:Math.trunc(Math.max(0,Math.min(100,n))*b.number!/100+0.5);}
  case 'tm1637':case 'max7219':return Number(input('a'));
  case 'buzzer':return Boolean(input('a'));
  case 'hcsr04':{const n=typeof external==='number'&&Number.isFinite(external)?external:100;return n>=HCSR04_MIN_CM&&n<=HCSR04_MAX_CM?n:0;}
  case 'encoder':{const raw=typeof external==='number'&&Number.isFinite(external)?Math.trunc(external):0;if(input('reset'))s.base=raw;return raw-s.base;}
  case 'stepper':{
   const raw=Number(input('a')),target=!Number.isFinite(raw)?0:Math.max(-2147483648,Math.min(2147483647,raw<0?-Math.round(-raw):Math.round(raw)));
   s.carry+=b.number!*delta/1000;
   const steps=Math.floor(s.carry);s.carry-=steps;
   if(target===s.pos)s.carry=0;
   else s.pos+=Math.sign(target-s.pos)*Math.min(steps,Math.abs(target-s.pos));
   return s.pos;
  }
 }
}
