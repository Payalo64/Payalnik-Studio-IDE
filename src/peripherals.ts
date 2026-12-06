/**
 * Peripheral blocks that drive modules through one or more named GPIO roles: buzzer (tone),
 * HC-SR04 ultrasonic ranger, KY-040 rotary encoder, STEP/DIR stepper driver (A4988, DRV8825,
 * TB6600), hobby servo, WS2812 strip, TM1637 4-digit and MAX7219 8-digit displays, PIR motion
 * sensor, HX711 load-cell amplifier, 28BYJ-48 through ULN2003, a 74HC595 output register, a 4×4
 * membrane keypad and 74HC165 input registers.
 * Only WS2812 (Adafruit NeoPixel) and the AVR/ESP8266/RP2040 servo (Servo.h) use libraries; the
 * rest, including TM1637, MAX7219, HX711 and the ESP32 servo (LEDC), are driven directly.
 */
/** in / out: digital; adc: an analog input (a pin with an ADC). */
export type PinMode='in'|'out'|'adc';
export type PeripheralKind='buzzer'|'hcsr04'|'encoder'|'stepper'|'servo'|'ws2812'|'tm1637'|'max7219'|'pir'|'hx711'|'uln2003'|'hc595'|'rfid'|'sdlog'|'dfplayer'|'keypad'|'hc165'|'joystick';
export type Role={role:string;label:string;mode:PinMode};
type Param={field:'number'|'interval';label:string;min:number;max:number;default:number};
type Def={label:string;roles:Role[];ports:string[];input:'bool'|'number';output:'bool'|'number'|null;spi?:boolean;param?:Param;note?:string;color?:boolean;limit?:number};

export const peripherals:Record<PeripheralKind,Def>={
 buzzer:{label:'ЗУМЕР',roles:[{role:'out',label:'OUT',mode:'out'}],ports:['a'],input:'bool',output:null,param:{field:'number',label:'Частота, Гц',min:31,max:20000,default:2000},note:'На AVR tone() займає Timer2: ШІМ на пінах 3 і 11 недоступний.'},
 hcsr04:{label:'HC-SR04 см',roles:[{role:'trig',label:'TRIG',mode:'out'},{role:'echo',label:'ECHO',mode:'in'}],ports:[],input:'bool',output:'number',param:{field:'interval',label:'Період вимірювання, мс',min:60,max:60000,default:100},note:'ECHO видає 5 В: на платах 3,3 В потрібен дільник напруги.'},
 encoder:{label:'ЕНКОДЕР KY-040',roles:[{role:'clk',label:'CLK',mode:'in'},{role:'dt',label:'DT',mode:'in'}],ports:['reset'],input:'bool',output:'number'},
 stepper:{label:'КРОКОВИЙ STEP/DIR',roles:[{role:'step',label:'STEP',mode:'out'},{role:'dir',label:'DIR',mode:'out'}],ports:['a'],input:'number',output:'number',param:{field:'number',label:'Швидкість, кроків/с',min:1,max:5000,default:400},note:'Один крок за цикл програми: реальна швидкість обмежена часом циклу.'},
 servo:{label:'СЕРВО °',roles:[{role:'sig',label:'SIG',mode:'out'}],ports:['a'],input:'number',output:null,limit:4,note:'Кут 0–180°. Живлення серво — окреме джерело 5 В зі спільною землею. На AVR бібліотека Servo займає Timer1 (Mega — Timer5): ШІМ на пінах 9 і 10 (Mega — 44, 45, 46) недоступний.'},
 ws2812:{label:'WS2812 %',roles:[{role:'din',label:'DIN',mode:'out'}],ports:['a'],input:'number',output:null,color:true,limit:4,param:{field:'number',label:'Кількість світлодіодів',min:1,max:300,default:8},note:'Вхід 0–100 % засвічує відповідну частину стрічки. Кожен світлодіод до 60 мА при 5 В.'},
 tm1637:{label:'TM1637 4 цифри',roles:[{role:'clk',label:'CLK',mode:'out'},{role:'dio',label:'DIO',mode:'out'}],ports:['a'],input:'number',output:null,param:{field:'number',label:'Яскравість 0–7',min:0,max:7,default:4},note:'Показує ціле від −999 до 9999, інакше «----».'},
 max7219:{label:'MAX7219 8 цифр',roles:[{role:'din',label:'DIN',mode:'out'},{role:'clk',label:'CLK',mode:'out'},{role:'cs',label:'CS',mode:'out'}],ports:['a'],input:'number',output:null,param:{field:'interval',label:'Знаків після коми',min:0,max:3,default:1},note:'Модуль 7-сегментного індикатора на 8 цифр. Число, що не вміщається, показується як «--------».'},
 joystick:{label:'ДЖОЙСТИК ВІСЬ',roles:[{role:'axis',label:'VRx / VRy',mode:'adc'}],ports:[],input:'bool',output:'number',param:{field:'number',label:'Мертва зона, %',min:0,max:50,default:8},note:'Один блок на вісь: X і Y — два блоки на два аналогові піни. Кнопку SW читайте блоком ВХІД (на землю, з підтяжкою). На платах 3,3 В живіть модуль від 3,3 В.'},
 pir:{label:'PIR РУХ',roles:[{role:'out',label:'OUT',mode:'in'}],ports:[],input:'bool',output:'bool',note:'HC-SR501/AM312: після ввімкнення модулю потрібно до хвилини на калібрування; тривалість сигналу задається на самому модулі.'},
 hx711:{label:'ВАГИ HX711',roles:[{role:'dout',label:'DOUT',mode:'in'},{role:'sck',label:'SCK',mode:'out'}],ports:['tare'],input:'bool',output:'number',param:{field:'number',label:'Відліків АЦП на одиницю ваги',min:-10000000,max:10000000,default:1000},note:'Канал A, підсилення 128, до 80 вимірювань/с. Поки вхід tare = TRUE, поточна вага стає нулем. Множник визначте еталонним вантажем: (показ без калібрування) ÷ (маса вантажу).'},
 uln2003:{label:'28BYJ-48 ULN2003',roles:[{role:'in1',label:'IN1',mode:'out'},{role:'in2',label:'IN2',mode:'out'},{role:'in3',label:'IN3',mode:'out'},{role:'in4',label:'IN4',mode:'out'}],ports:['a'],input:'number',output:'number',param:{field:'number',label:'Швидкість, напівкроків/с',min:1,max:1000,default:500},note:'Напівкроковий режим: 4096 напівкроків на оберт вала. Котушки знеструмлюються, коли ціль досягнута. Живлення двигуна 5 В окремо від плати.'},
 rfid:{label:'RFID MFRC522',roles:[{role:'cs',label:'SDA/CS',mode:'out'},{role:'rst',label:'RST',mode:'out'}],ports:[],input:'bool',output:'number',spi:true,limit:2,param:{field:'interval',label:'Утримання UID після зняття картки, мс',min:100,max:60000,default:1000},note:'Вихід — перші 4 байти UID картки як ціле число (0 — картки немає). Живлення 3,3 В! MOSI/MISO/SCK — апаратна шина SPI плати.'},
 sdlog:{label:'SD ЖУРНАЛ CSV',roles:[{role:'cs',label:'CS',mode:'out'}],ports:['a','b','c','d'],input:'number',output:'bool',spi:true,limit:1,param:{field:'interval',label:'Період запису, мс',min:100,max:3600000,default:1000},note:'Дописує рядок «ms,a,b,c,d» у /LOG.CSV (FAT32) з указаним періодом; файл закривається після кожного запису. Вихід TRUE — картка працює. MOSI/MISO/SCK — апаратна шина SPI плати.'},
 dfplayer:{label:'MP3 DFPlayer',roles:[{role:'tx',label:'TX → RX',mode:'out'},{role:'busy',label:'BUSY',mode:'in'}],ports:['a'],input:'number',output:'bool',limit:1,param:{field:'number',label:'Гучність 0–30',min:0,max:30,default:20},note:'Вхід — номер треку: зміна на N>0 запускає N-й файл картки (порядок запису на FAT32), 0 — стоп. Вихід TRUE, поки плеєр грає (BUSY). TX плати → RX плеєра; для 5-вольтових плат — через резистор 1 кОм. Плеєру потрібно ~1,5 с після ввімкнення.'},
 hc595:{label:'74HC595 ×8',roles:[{role:'ds',label:'DS',mode:'out'},{role:'shcp',label:'SH_CP',mode:'out'},{role:'stcp',label:'ST_CP',mode:'out'}],ports:['d0','d1','d2','d3','d4','d5','d6','d7'],input:'bool',output:null,note:'Входи d0–d7 → виходи Q0–Q7; регістр оновлюється лише при зміні. Один регістр без каскаду; OE на GND, MR на VCC.'},
 keypad:{label:'КЛАВІАТУРА 4×4',roles:[{role:'r1',label:'R1',mode:'out'},{role:'r2',label:'R2',mode:'out'},{role:'r3',label:'R3',mode:'out'},{role:'r4',label:'R4',mode:'out'},{role:'c1',label:'C1',mode:'in'},{role:'c2',label:'C2',mode:'in'},{role:'c3',label:'C3',mode:'in'},{role:'c4',label:'C4',mode:'in'}],ports:[],input:'bool',output:'number',note:'Вихід — код натиснутої клавіші: цифри 0–9, A–D = 10–13, * = 14, # = 15; −1 — нічого не натиснуто. Антидребезг 20 мс; при кількох клавішах — перша за рядками. Рядки R1–R4 і стовпці C1–C4 — як на шлейфі зліва направо.'},
 hc165:{label:'74HC165 ВХОДИ',roles:[{role:'pl',label:'PL (SH/LD)',mode:'out'},{role:'cp',label:'CP (CLK)',mode:'out'},{role:'q7',label:'Q7',mode:'in'}],ports:[],input:'bool',output:'number',param:{field:'number',label:'Кількість регістрів у ланцюжку',min:1,max:3,default:1},note:'Вихід — число з усіх входів: біт 0 = вхід D0 (A) першого регістра (найближчого до плати), біт 8 = D0 другого. CE на GND, DS останнього регістра на GND. До трьох регістрів (24 входи): 32-бітне число на AVR втратило б точність.'},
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
 if(b.kind==='hx711'&&b.number===0)throw Error('Invalid parameter: '+b.id);
}
/** Default pins for a new block: the lowest free GPIOs of the board that suit each role. */
export function autoPins(kind:PeripheralKind,board:{gpio:number[];inputOnly:number[];caution:number[];adc?:number[]},used:Set<number>):Record<string,number>{
 const out:Record<string,number>={},taken=new Set(used);
 for(const role of peripherals[kind].roles){
  const ok=role.mode==='adc'?(board.adc??[]).filter(p=>!taken.has(p)):board.gpio.filter(p=>!taken.has(p)&&(role.mode==='in'||!board.inputOnly.includes(p)));
  const pin=ok.find(p=>!board.caution.includes(p))??ok[0];
  if(pin!==undefined){out[role.role]=pin;taken.add(pin);}
 }
 return out;
}

/** Keypad legends row by row and the code each key outputs (digits as themselves, A–D 10–13, * 14, # 15). */
export const KEYPAD_KEYS=['1','2','3','A','4','5','6','B','7','8','9','C','*','0','#','D'];
export const keypadCode=(key:string)=>/^[0-9]$/.test(key)?Number(key):({A:10,B:11,C:12,D:13,'*':14,'#':15} as Record<string,number>)[key]??-1;
export const KEYPAD_DEBOUNCE_MS=20;
/** Bit of the 74HC165 value for the i-th bit shifted out (chip by chip, H first). */
export const hc165Bit=(i:number)=>(i&~7)+7-(i&7);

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
const RT_HX711=`struct StudioHX711 {
  uint8_t dout, sck; int32_t raw; bool ok;
  void begin(uint8_t d, uint8_t s) { dout = d; sck = s; raw = 0; ok = false; pinMode(dout, INPUT); pinMode(sck, OUTPUT); digitalWrite(sck, LOW); }
  void poll() {
    if (digitalRead(dout) != LOW) return;
    uint32_t v = 0;
    noInterrupts();
    for (uint8_t i = 0; i < 25; i++) { digitalWrite(sck, HIGH); delayMicroseconds(1); if (i < 24) v = (v << 1) | (digitalRead(dout) == HIGH ? 1UL : 0UL); digitalWrite(sck, LOW); delayMicroseconds(1); }
    interrupts();
    if (v & 0x800000UL) v |= 0xFF000000UL;
    raw = (int32_t)v; ok = true;
  }
};`;
/** ULN2003 half-step coil patterns (IN1 = bit 0); position & 7 picks the phase. */
export const HALF_STEP=[0b0001,0b0011,0b0010,0b0110,0b0100,0b1100,0b1000,0b1001];
const RT_ULN2003=`static const uint8_t STUDIO_HALF_STEP[8] = {${HALF_STEP.join(', ')}};
static void studio_uln2003(uint8_t a, uint8_t b, uint8_t c, uint8_t d, uint8_t coils) { digitalWrite(a, coils & 1 ? HIGH : LOW); digitalWrite(b, coils & 2 ? HIGH : LOW); digitalWrite(c, coils & 4 ? HIGH : LOW); digitalWrite(d, coils & 8 ? HIGH : LOW); }`;
/** ESP32's FILE_WRITE truncates; the other cores' FILE_WRITE appends. */
const SD_MODE=`#if defined(ARDUINO_ARCH_ESP32)
#define STUDIO_SD_APPEND FILE_APPEND
#else
#define STUDIO_SD_APPEND FILE_WRITE
#endif`;
/** DFPlayer Mini serial commands, 9600 8N1, sent by a bit-banged TX so any GPIO works on every core. */
export const DF_PLAY=0x03,DF_VOLUME=0x06,DF_STOP=0x16,DF_READY_MS=1500;
export function dfFrame(cmd:number,arg:number):number[]{
 const f=[0x7e,0xff,0x06,cmd,0x00,(arg>>8)&0xff,arg&0xff];
 const sum=(0x10000-f.slice(1).reduce((a,b)=>a+b,0))&0xffff;
 return [...f,sum>>8,sum&0xff,0xef];
}
const RT_DFPLAYER=`#if defined(ARDUINO_ARCH_AVR)
#define STUDIO_DF_BIT 100
#else
#define STUDIO_DF_BIT 104
#endif
struct StudioDFPlayer {
  uint8_t tx;
  void begin(uint8_t p) { tx = p; pinMode(tx, OUTPUT); digitalWrite(tx, HIGH); }
  void put(uint8_t b) {
    noInterrupts();
    digitalWrite(tx, LOW); delayMicroseconds(STUDIO_DF_BIT);
    for (uint8_t i = 0; i < 8; i++) { digitalWrite(tx, (b >> i) & 1 ? HIGH : LOW); delayMicroseconds(STUDIO_DF_BIT); }
    digitalWrite(tx, HIGH);
    interrupts();
    delayMicroseconds(STUDIO_DF_BIT);
  }
  void cmd(uint8_t c, uint16_t arg) {
    uint8_t f[10] = {0x7E, 0xFF, 0x06, c, 0x00, (uint8_t)(arg >> 8), (uint8_t)arg, 0, 0, 0xEF};
    uint16_t sum = 0; for (uint8_t i = 1; i < 7; i++) sum += f[i];
    sum = (uint16_t)(0 - sum); f[7] = (uint8_t)(sum >> 8); f[8] = (uint8_t)sum;
    for (uint8_t i = 0; i < 10; i++) put(f[i]);
  }
};`;
const rgb=(c:string)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));

export function peripheralCpp(b:PinBlock,arg:(port:string)=>string,index=0,pwmPins=0):{globals:string[];setup:string[];body:string;includes?:string[];runtime?:string;spi?:boolean}{
 const id=b.id,p=Object.fromEntries(peripheralPins(b).map(x=>[x.role.role,x.pin]));
 switch(b.kind){
  case 'servo':return {runtime:RT_SERVO,globals:['static StudioServo sv_'+id+';','static double sv_last_'+id+' = -1.0;'],setup:['  sv_'+id+'.attach('+p.sig+', '+index+', '+pwmPins+');'],
   body:'  { const double a = constrain('+arg('a')+', 0.0, 180.0); if (fabs(a - sv_last_'+id+') >= 0.5) { sv_last_'+id+' = a; sv_'+id+'.write(a); } }'};
  case 'ws2812':{const [r,g,bl]=rgb(b.color!),n=b.number!;return {includes:['#include <Adafruit_NeoPixel.h>'],globals:['static Adafruit_NeoPixel np_'+id+'('+n+', '+p.din+', NEO_GRB + NEO_KHZ800);','static int16_t np_last_'+id+' = -1;'],setup:['  np_'+id+'.begin();','  np_'+id+'.clear();','  np_'+id+'.show();'],
   body:'  { const double pct = '+arg('a')+'; const int16_t lit = isnan(pct) ? 0 : (int16_t)(constrain(pct, 0.0, 100.0) * '+n+' / 100.0 + 0.5); if (lit != np_last_'+id+') { np_last_'+id+' = lit; for (uint16_t i = 0; i < '+n+'; i++) np_'+id+'.setPixelColor(i, i < lit ? np_'+id+'.Color('+r+', '+g+', '+bl+') : 0); np_'+id+'.show(); } }'};}
  case 'tm1637':return {runtime:RT_TM1637,globals:['static StudioTM1637 tm_'+id+';'],setup:['  tm_'+id+'.begin('+p.clk+', '+p.dio+');'],body:'  tm_'+id+'.show('+arg('a')+', '+b.number+');'};
  case 'max7219':return {runtime:RT_MAX7219,globals:['static StudioMAX7219 mx_'+id+';'],setup:['  mx_'+id+'.begin('+p.din+', '+p.clk+', '+p.cs+');'],body:'  mx_'+id+'.show('+arg('a')+', '+b.interval+');'};
  case 'rfid':return {spi:true,includes:['#include <MFRC522.h>'],globals:['static MFRC522 rf_'+id+'('+p.cs+', '+p.rst+');','static uint32_t rf_poll_'+id+' = 0;','static uint32_t rf_seen_'+id+' = 0;','static double rf_uid_'+id+' = 0;'],setup:['  rf_'+id+'.PCD_Init();'],
   body:'  if ((uint32_t)(studio_now - rf_poll_'+id+') >= 100UL) { rf_poll_'+id+' = studio_now; byte atqa[2]; byte len = sizeof atqa; if (rf_'+id+'.PICC_WakeupA(atqa, &len) == MFRC522::STATUS_OK && rf_'+id+'.PICC_ReadCardSerial()) { uint32_t u = 0; for (byte i = 0; i < 4 && i < rf_'+id+'.uid.size; i++) u = (u << 8) | rf_'+id+'.uid.uidByte[i]; rf_uid_'+id+' = u; rf_seen_'+id+' = studio_now; rf_'+id+'.PICC_HaltA(); } }\n  if (rf_uid_'+id+' != 0 && (uint32_t)(studio_now - rf_seen_'+id+') >= '+b.interval+'UL) rf_uid_'+id+' = 0;\n  double v_'+id+' = rf_uid_'+id+';'};
  case 'sdlog':{const row=['a','b','c','d'].map(k=>' f.print(\',\'); f.print('+arg(k)+', 3);').join('');return {spi:true,includes:['#include <SD.h>'],runtime:SD_MODE,globals:['static bool sd_ok_'+id+' = false;','static bool sd_s_'+id+' = false;','static uint32_t sd_t_'+id+' = 0;'],
   setup:['  sd_ok_'+id+' = SD.begin('+p.cs+');','  if (sd_ok_'+id+') { File f = SD.open("/LOG.CSV", STUDIO_SD_APPEND); if (f) { if (f.size() == 0) f.println("ms,a,b,c,d"); f.close(); } else sd_ok_'+id+' = false; }'],
   body:'  if (sd_ok_'+id+' && (!sd_s_'+id+' || (uint32_t)(studio_now - sd_t_'+id+') >= '+b.interval+'UL)) { sd_s_'+id+' = true; sd_t_'+id+' = studio_now; File f = SD.open("/LOG.CSV", STUDIO_SD_APPEND); if (f) { f.print((unsigned long)studio_now);'+row+' f.println(); f.close(); } else sd_ok_'+id+' = false; }\n  bool v_'+id+' = sd_ok_'+id+';'};}
  case 'dfplayer':return {runtime:RT_DFPLAYER,globals:['static StudioDFPlayer df_'+id+';','static bool df_ready_'+id+' = false;','static int32_t df_sent_'+id+' = 0;'],setup:['  df_'+id+'.begin('+p.tx+');','  pinMode('+p.busy+', INPUT);'],
   body:'  { if (!df_ready_'+id+' && studio_now >= '+DF_READY_MS+'UL) { df_ready_'+id+' = true; df_'+id+'.cmd(0x06, '+b.number+'); }\n    int32_t want = studio_to_int('+arg('a')+'); if (want < 0) want = 0; if (want > 2999) want = 2999;\n    if (df_ready_'+id+' && want != df_sent_'+id+') { df_sent_'+id+' = want; if (want > 0) df_'+id+'.cmd(0x03, (uint16_t)want); else df_'+id+'.cmd(0x16, 0); } }\n  bool v_'+id+' = digitalRead('+p.busy+') == LOW;'};
  case 'keypad':{const R=[p.r1,p.r2,p.r3,p.r4].join(', '),C=[p.c1,p.c2,p.c3,p.c4].join(', ');return {globals:['static int8_t kp_raw_'+id+' = -1;','static int8_t kp_key_'+id+' = -1;','static uint32_t kp_t_'+id+' = 0;'],
   setup:[p.r1,p.r2,p.r3,p.r4].map(x=>'  pinMode('+x+', INPUT);').concat([p.c1,p.c2,p.c3,p.c4].map(x=>'  pinMode('+x+', INPUT_PULLUP);')),
   body:'  { static const int8_t K[16] = {'+KEYPAD_KEYS.map(keypadCode).join(', ')+'}; static const uint8_t R[4] = {'+R+'}; static const uint8_t C[4] = {'+C+'}; int8_t k = -1;\n    for (uint8_t r = 0; r < 4 && k < 0; r++) { pinMode(R[r], OUTPUT); digitalWrite(R[r], LOW); delayMicroseconds(5); for (uint8_t c = 0; c < 4; c++) if (digitalRead(C[c]) == LOW) { k = K[r * 4 + c]; break; } pinMode(R[r], INPUT); }\n    if (k != kp_raw_'+id+') { kp_raw_'+id+' = k; kp_t_'+id+' = studio_now; } else if ((uint32_t)(studio_now - kp_t_'+id+') >= '+KEYPAD_DEBOUNCE_MS+'UL) kp_key_'+id+' = k; }\n  double v_'+id+' = kp_key_'+id+';'};}
  case 'hc165':return {globals:['static uint32_t sr165_'+id+' = 0;'],setup:['  pinMode('+p.pl+', OUTPUT);','  digitalWrite('+p.pl+', HIGH);','  pinMode('+p.cp+', OUTPUT);','  digitalWrite('+p.cp+', LOW);','  pinMode('+p.q7+', INPUT);'],
   body:'  { digitalWrite('+p.pl+', LOW); delayMicroseconds(5); digitalWrite('+p.pl+', HIGH); uint32_t v = 0; for (uint8_t i = 0; i < '+8*b.number!+'; i++) { if (digitalRead('+p.q7+')) v |= 1UL << ((i & ~7) + 7 - (i & 7)); digitalWrite('+p.cp+', HIGH); delayMicroseconds(1); digitalWrite('+p.cp+', LOW); } sr165_'+id+' = v; }\n  double v_'+id+' = (double)sr165_'+id+';'};
  // Centre 2047.5 of the 0–4095 scale → 0; the dead zone around it is 0, the rest is stretched to ±100.
  case 'joystick':{const dz=b.number!;return {globals:[],setup:[],body:'  double v_'+id+'; { const double c = (studio_adc('+p.axis+') - 2047.5) / 20.475, m = fabs(c); v_'+id+' = m <= '+dz+'.0 ? 0.0 : copysign(fmin(100.0, (m - '+dz+'.0) * 100.0 / (100.0 - '+dz+'.0)), c); }'};}
  case 'pir':return {globals:[],setup:['  pinMode('+p.out+', INPUT);'],body:'  bool v_'+id+' = digitalRead('+p.out+') == HIGH;'};
  case 'hx711':return {runtime:RT_HX711,globals:['static StudioHX711 hx_'+id+';','static int32_t hx_off_'+id+' = 0;'],setup:['  hx_'+id+'.begin('+p.dout+', '+p.sck+');'],
   body:'  hx_'+id+'.poll();\n  if ('+arg('tare')+' && hx_'+id+'.ok) hx_off_'+id+' = hx_'+id+'.raw;\n  double v_'+id+' = hx_'+id+'.ok ? (double)(hx_'+id+'.raw - hx_off_'+id+') / '+b.number+'.0 : 0.0;'};
  case 'uln2003':{const pins=[p.in1,p.in2,p.in3,p.in4].join(', ');return {runtime:RT_ULN2003,globals:['static int32_t ul_pos_'+id+' = 0;','static uint32_t ul_last_'+id+' = 0;','static bool ul_on_'+id+' = false;'],setup:[p.in1,p.in2,p.in3,p.in4].map(x=>'  pinMode('+x+', OUTPUT);').concat(['  studio_uln2003('+pins+', 0);']),
   body:'  { const int32_t target = studio_to_int('+arg('a')+'); const uint32_t now = micros(); if (target != ul_pos_'+id+') { if (!ul_on_'+id+' || (uint32_t)(now - ul_last_'+id+') >= '+Math.max(1,Math.floor(1000000/b.number!))+'UL) { ul_pos_'+id+' += target > ul_pos_'+id+' ? 1 : -1; studio_uln2003('+pins+', STUDIO_HALF_STEP[(uint32_t)ul_pos_'+id+' & 7]); ul_on_'+id+' = true; ul_last_'+id+' = now; } } else if (ul_on_'+id+' && (uint32_t)(now - ul_last_'+id+') >= '+Math.max(1,Math.floor(1000000/b.number!))+'UL) { studio_uln2003('+pins+', 0); ul_on_'+id+' = false; } }\n  double v_'+id+' = ul_pos_'+id+';'};}
  case 'hc595':{const bits=[0,1,2,3,4,5,6,7].map(i=>'('+arg('d'+i)+' ? '+(1<<i)+' : 0)').join(' | ');return {globals:['static int16_t sr_last_'+id+' = -1;'],setup:['  pinMode('+p.ds+', OUTPUT);','  pinMode('+p.shcp+', OUTPUT);','  pinMode('+p.stcp+', OUTPUT);','  digitalWrite('+p.stcp+', HIGH);'],
   body:'  { const uint8_t v = (uint8_t)('+bits+'); if (v != sr_last_'+id+') { sr_last_'+id+' = v; digitalWrite('+p.stcp+', LOW); shiftOut('+p.ds+', '+p.shcp+', MSBFIRST, v); digitalWrite('+p.stcp+', HIGH); } }'};}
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
/** A joystick axis from the 0–4095 ADC reading: −100…100, 0 inside the dead zone (in %). */
export function joystickAxis(raw:number,deadZone:number):number{
 const c=(Math.max(0,Math.min(4095,raw))-2047.5)/20.475,m=Math.abs(c);
 return m<=deadZone?0:Math.sign(c)*Math.min(100,(m-deadZone)*100/(100-deadZone));
}
export function simulatePeripheral(b:PinBlock,s:PeripheralState,input:(port:string)=>boolean|number,external:boolean|number|undefined,delta:number):boolean|number{
 switch(b.kind){
  case 'servo':{const a=Math.max(0,Math.min(180,Number(input('a'))));if(Math.abs(a-s.last)>=0.5)s.last=a;return Math.max(0,s.last);}
  case 'ws2812':{const n=Number(input('a'));return Number.isNaN(n)?0:Math.trunc(Math.max(0,Math.min(100,n))*b.number!/100+0.5);}
  case 'tm1637':case 'max7219':return Number(input('a'));
  case 'buzzer':return Boolean(input('a'));
  case 'pir':return external===true;
  case 'joystick':return joystickAxis(typeof external==='number'&&Number.isFinite(external)?external:2047.5,b.number!);
  case 'keypad':{const raw=typeof external==='number'&&Number.isInteger(external)&&external>=0&&external<=15?external:-1,cand=raw+1;if(cand!==s.base){s.base=cand;s.carry=0;}else{s.carry+=delta;if(s.carry>=KEYPAD_DEBOUNCE_MS)s.last=cand-1;}return s.last;}
  case 'hc165':{const max=2**(8*b.number!)-1;return typeof external==='number'&&Number.isInteger(external)&&external>=0?external&max:0;}
  case 'dfplayer':{s.pos+=delta;const n=Number(input('a')),want=Number.isFinite(n)?Math.max(0,Math.min(2999,n<0?-Math.round(-n):Math.round(n))):0;if(s.pos>=DF_READY_MS)s.last=want;return s.pos>=DF_READY_MS&&s.last>0&&external!==false;}
  case 'rfid':{const uid=typeof external==='number'&&Number.isInteger(external)&&external>0&&external<=0xffffffff?external:0;if(uid){s.last=uid;s.base=0;}else if(s.last>0){s.base+=delta;if(s.base>=b.interval!)s.last=-1;}return Math.max(0,s.last);}
  case 'sdlog':return external!==false;
  case 'hx711':{const load=typeof external==='number'&&Number.isFinite(external)?external:0;if(input('tare'))s.base=load;return load-s.base;}
  case 'hc595':return [0,1,2,3,4,5,6,7].reduce((v,i)=>input('d'+i)?v|1<<i:v,0);
  case 'hcsr04':{const n=typeof external==='number'&&Number.isFinite(external)?external:100;return n>=HCSR04_MIN_CM&&n<=HCSR04_MAX_CM?n:0;}
  case 'encoder':{const raw=typeof external==='number'&&Number.isFinite(external)?Math.trunc(external):0;if(input('reset'))s.base=raw;return raw-s.base;}
  case 'stepper':case 'uln2003':{
   const raw=Number(input('a')),target=!Number.isFinite(raw)?0:Math.max(-2147483648,Math.min(2147483647,raw<0?-Math.round(-raw):Math.round(raw)));
   s.carry+=b.number!*delta/1000;
   const steps=Math.floor(s.carry);s.carry-=steps;
   if(target===s.pos)s.carry=0;
   else s.pos+=Math.sign(target-s.pos)*Math.min(steps,Math.abs(target-s.pos));
   return s.pos;
  }
 }
}
