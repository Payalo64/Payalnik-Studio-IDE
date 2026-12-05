import type {Block,Kind,Project,Wire} from './core';
import {ports} from './core';
import type {BoardId} from './boards';
import type {Scenario,ScenarioStep} from './scenarios';
import type {Variable} from './variables';
import type {MacroDef,MacroPort} from './macros';

/**
 * Ready-made projects for the «Приклади» menu. Each one is a complete FBD scheme with its board
 * and its own test scenarios; CI checks that every example validates on its board, generates
 * firmware, compiles in the hardware smoke job and passes its scenarios.
 */
export type ExampleGroup='Основи'|'Таймери'|'Лічильники'|'Аналог і ШІМ'|'Клімат'|'Модулі';
export type Example={id:string;group:ExampleGroup;title:string;en:string;about:string;board:BoardId;project:Project};

type B=[id:string,kind:Kind,extra?:Partial<Block>];
type MacroSpec={id:string;name:string;inputs:MacroPort[];outputs:MacroPort[];blocks:B[];wires:string[]};
type Def={id:string;group:ExampleGroup;title:string;en:string;about:string;board?:BoardId;blocks:B[];wires:string[];variables?:Variable[];macros?:MacroSpec[];scenarios:Scenario[]};

/** «src>dst» wires the first port of dst, «src>dst.port» a named one; «m:out>dst» a macro output. */
function wire(s:string,kinds:Map<string,Kind>):Wire{
 const [src,to]=s.split('>'),[target,port]=to.split('.'),[source,from]=src.split(':');
 return {source,target,port:port??ports(kinds.get(target)!)[0],...(from?{from}:{})};
}
/** Left-to-right layout: a column per depth from the sources, blocks stacked in wire order. */
function layout(blocks:Block[],wires:Wire[]){
 const depth=new Map<string,number>(),from=new Map<string,string[]>();
 for(const w of wires)from.set(w.target,[...(from.get(w.target)??[]),w.source]);
 const d=(id:string,seen=new Set<string>()):number=>{
  if(depth.has(id))return depth.get(id)!;
  if(seen.has(id))return 0;seen.add(id);
  const v=Math.max(-1,...(from.get(id)??[]).map(s=>d(s,seen)))+1;depth.set(id,v);return v;
 };
 const rows=new Map<number,number>();
 for(const b of blocks){const c=d(b.id),r=rows.get(c)??0;rows.set(c,r+1);b.x=40+240*c;b.y=40+120*r;}
}
function logic(bs:B[],ws:string[]){
 const blocks:Block[]=bs.map(([id,kind,extra])=>({id,kind,pin:0,value:false,x:0,y:0,...extra}));
 const kinds=new Map(blocks.map(b=>[b.id,b.kind]));
 const wires=ws.map(w=>wire(w,kinds));
 layout(blocks,wires);
 return {blocks,wires};
}
function build(def:Def):Example{
 const {blocks,wires}=logic(def.blocks,def.wires);
 const macros:MacroDef[]|undefined=def.macros?.map(m=>({id:m.id,name:m.name,inputs:m.inputs,outputs:m.outputs,...logic(m.blocks,m.wires)}));
 const project:Project={version:1,blocks,wires,...(def.variables?{variables:def.variables}:{}),...(macros?{macros}:{}),scenarios:def.scenarios};
 return {id:def.id,group:def.group,title:def.title,en:def.en,about:def.about,board:def.board??'uno',project};
}

const set=(block:string,value:boolean|number):ScenarioStep=>({op:'set',block,value});
const wait=(ms:number):ScenarioStep=>({op:'wait',ms});
const is=(block:string,value:boolean|number):ScenarioStep=>({op:'expect',block,value});
const within=(block:string,min:number,max:number):ScenarioStep=>({op:'expect',block,min,max});
const varIs=(variable:string,value:boolean|number):ScenarioStep=>({op:'expect',variable,value});
const sc=(name:string,...steps:ScenarioStep[]):Scenario=>({name,steps});

const defs:Def[]=[
 {id:'button-led',group:'Основи',title:'Кнопка → світлодіод',en:'Button → LED',
  about:'Найпростіша схема: поки кнопку на D2 натиснуто, світиться світлодіод на D9. Блок «GPIO IN» читає рівень як є (TRUE = 5 В), тому кнопка — між D2 і 5 В, а резистор 10 кОм тягне D2 до GND; так само підключені кнопки й датчики в усіх прикладах.',
  blocks:[['btn','input',{pin:2}],['led','output',{pin:9}]],wires:['btn>led'],
  scenarios:[sc('Світить лише під час натискання',is('led',false),set('btn',true),is('led',true),set('btn',false),is('led',false))]},
 {id:'start-stop',group:'Основи',title:'Пуск / стоп із самоутриманням',en:'Start / stop with latching',
  about:'Класична схема керування двигуном: «Пуск» (D2) вмикає реле (D9) і воно тримається; «Стоп» (D3) вимикає і має пріоритет. Блок RS — пріоритет скидання.',
  blocks:[['start','input',{pin:2}],['stop','input',{pin:3}],['latch','rs'],['motor','output',{pin:9}]],wires:['start>latch.a','stop>latch.b','latch>motor'],
  scenarios:[sc('Пуск тримається, стоп вимикає',set('start',true),wait(100),set('start',false),is('motor',true),set('stop',true),is('motor',false),set('stop',false),is('motor',false)),
   sc('Стоп має пріоритет',set('stop',true),set('start',true),is('motor',false))]},
 {id:'two-motors',group:'Основи',title:'Два двигуни: макрос «Пуск / стоп»',en:'Two motors: a start/stop macro',
  about:'Схема пуску із самоутриманням зібрана один раз — як макрос «Пуск / стоп» (розділ «Макроси» в палітрі) — і стоїть двічі: двигун 1 на D9 (пуск D2, стоп D3) і двигун 2 на D10 (пуск D4, стоп D5). Подвійний клік по блоку макросу відкриває його вміст у вкладці; зміна там діє на обидва двигуни, а таймери й тригери в кожного свої.',
  macros:[{id:'startStop',name:'Пуск / стоп',inputs:[{name:'start',type:'bool'},{name:'stop',type:'bool'}],outputs:[{name:'run',type:'bool'}],
   blocks:[['start','macroIn',{port:'start'}],['stop','macroIn',{port:'stop'}],['latch','rs'],['run','macroOut',{port:'run'}]],wires:['start>latch.a','stop>latch.b','latch>run']}],
  blocks:[['start1','input',{pin:2}],['stop1','input',{pin:3}],['start2','input',{pin:4}],['stop2','input',{pin:5}],['m1','macro',{macro:'startStop'}],['m2','macro',{macro:'startStop'}],['motor1','output',{pin:9}],['motor2','output',{pin:10}]],
  wires:['start1>m1.start','stop1>m1.stop','start2>m2.start','stop2>m2.stop','m1:run>motor1','m2:run>motor2'],
  scenarios:[sc('Двигуни вмикаються й вимикаються незалежно',set('start1',true),wait(100),set('start1',false),is('motor1',true),is('motor2',false),
   set('start2',true),wait(100),set('start2',false),is('motor2',true),set('stop1',true),wait(100),set('stop1',false),is('motor1',false),is('motor2',true))]},
 {id:'toggle',group:'Основи',title:'Одна кнопка вмикає й вимикає',en:'One button toggles',
  about:'Кожне натискання D2 перемикає світло на D9 (блок TOGGLE реагує на фронт). Для механічних кнопок додайте антидребезг: TON 30 мс між кнопкою й TOGGLE.',
  blocks:[['btn','input',{pin:2}],['debounce','timer',{interval:30}],['tg','toggle'],['lamp','output',{pin:9}]],wires:['btn>debounce','debounce>tg','tg>lamp'],
  scenarios:[sc('Два натискання — увімкнено і вимкнено',set('btn',true),wait(50),is('lamp',true),set('btn',false),wait(50),is('lamp',true),set('btn',true),wait(50),is('lamp',false)),
   sc('Дребезг коротший за 30 мс ігнорується',set('btn',true),wait(10),set('btn',false),wait(50),is('lamp',false))]},
 {id:'two-way',group:'Основи',title:'Прохідний вимикач з двох місць',en:'Two-way switch',
  about:'Світло в коридорі з двох перемикачів (D2, D3): будь-який з них змінює стан. Блок XOR — логіка прохідного вимикача.',
  blocks:[['s1','input',{pin:2}],['s2','input',{pin:3}],['x','xor'],['light','output',{pin:9}]],wires:['s1>x.a','s2>x.b','x>light'],
  scenarios:[sc('Кожен перемикач змінює стан',is('light',false),set('s1',true),is('light',true),set('s2',true),is('light',false),set('s1',false),is('light',true))]},
 {id:'ton-relay',group:'Таймери',title:'Затримка ввімкнення TON 3 с',en:'On-delay TON 3 s',
  about:'Реле (D9) вмикається, якщо кнопку (D2) тримати 3 с; відпускання одразу вимикає. Так захищають від випадкових натискань.',
  blocks:[['btn','input',{pin:2}],['ton','timer',{interval:3000}],['relay','output',{pin:9}]],wires:['btn>ton','ton>relay'],
  scenarios:[sc('Вмикається рівно через 3 с',set('btn',true),wait(2990),is('relay',false),wait(10),is('relay',true),set('btn',false),is('relay',false)),
   sc('Коротке натискання не вмикає',set('btn',true),wait(1000),set('btn',false),wait(3000),is('relay',false))]},
 {id:'tof-fan',group:'Таймери',title:'Вентилятор після світла TOF 5 с',en:'Fan run-on TOF 5 s',
  about:'Вентилятор у ванній (D9) працює разом зі світлом (вимикач D2) і ще 5 с після вимкнення.',
  blocks:[['light','input',{pin:2}],['tof','tof',{interval:5000}],['fan','output',{pin:9}]],wires:['light>tof','tof>fan'],
  scenarios:[sc('Працює ще 5 с',set('light',true),wait(1000),is('fan',true),set('light',false),wait(4990),is('fan',true),wait(10),is('fan',false))]},
 {id:'stair-light',group:'Таймери',title:'Сходовий автомат TP 30 с',en:'Staircase timer TP 30 s',
  about:'Кнопки на поверхах (D2, D3) запускають світло (D9) рівно на 30 с. Повторне натискання під час світіння не подовжує час — так працює TP.',
  blocks:[['b1','input',{pin:2}],['b2','input',{pin:3}],['any','or'],['tp','tp',{interval:30000}],['light','output',{pin:9}]],wires:['b1>any.a','b2>any.b','any>tp','tp>light'],
  scenarios:[sc('Світить 30 с від будь-якої кнопки',set('b2',true),wait(100),set('b2',false),is('light',true),wait(29890),is('light',true),wait(10),is('light',false))]},
 {id:'blink',group:'Таймери',title:'Мигалка з дозволом',en:'Enabled blinker',
  about:'Поки перемикач D2 увімкнено, світлодіод D12 блимає: 500 мс світить, 500 мс ні. Без перемикача — погашений.',
  blocks:[['en','input',{pin:2}],['bl','blink',{interval:500}],['led','output',{pin:12}]],wires:['en>bl','bl>led'],
  scenarios:[sc('Період 1 с',set('en',true),is('led',true),wait(490),is('led',true),wait(10),is('led',false),wait(500),is('led',true),set('en',false),is('led',false))]},
 {id:'parts-counter',group:'Лічильники',title:'Лічильник деталей до 10',en:'Part counter to 10',
  about:'Датчик на D2 рахує деталі; після десятої вмикається сигнал «ящик повний» (D9). Кнопка D3 обнуляє лічильник для нового ящика.',
  blocks:[['sensor','input',{pin:2}],['reset','input',{pin:3}],['none','constant'],['count','counterUD'],['ten','number',{number:10}],['full','greaterEqual'],['lamp','output',{pin:9}]],
  wires:['sensor>count.a','none>count.b','reset>count.reset','count>full.a','ten>full.b','full>lamp'],
  scenarios:[sc('Десята деталь вмикає сигнал, скидання гасить',
   ...Array.from({length:9},()=>[set('sensor',true),wait(20),set('sensor',false),wait(20)]).flat(),is('count',9),is('lamp',false),
   set('sensor',true),wait(20),is('count',10),is('lamp',true),set('reset',true),wait(20),is('count',0),is('lamp',false))]},
 {id:'fast-blocks',group:'Лічильники',title:'Швидкі блоки: імпульси, частотомір, сторож, енкодер',en:'Fast blocks: pulses, frequency meter, watchdog, encoder',
  about:'Генератор (D2 — дозвіл) дає імпульси 50 мс кожні 200 мс на D9, частотомір їх рахує, і D10 світиться, коли частота понад 4 Гц. Сторож стежить за кнопкою D3: якщо вона не змінювалася 0,5 с, вмикає D11 до скидання кнопкою D4. Енкодер на D5/D6 рахує кроки. На FPGA ці блоки працюють на тактовій частоті, тож витримують мегагерци; позначте входи енкодера «швидкими» на вкладці FPGA.',
  blocks:[['en','input',{pin:2}],['pulse','pulseGen',{interval:200000,number:50000}],['led','output',{pin:9}],['freq','freqMeter',{interval:1000}],['four','number',{number:4}],['high','greater'],['ok','output',{pin:10}],
   ['beat','input',{pin:3}],['clear','input',{pin:4}],['dog','watchdog',{interval:500000}],['alarm','output',{pin:11}],['encA','input',{pin:5}],['encB','input',{pin:6}],['pos','quadrature']],
  wires:['en>pulse','pulse>led','pulse>freq','freq>high.a','four>high.b','high>ok','beat>dog.a','clear>dog.b','dog>alarm','encA>pos.a','encB>pos.b'],
  scenarios:[sc('Частотомір бачить 5 імпульсів на секунду',set('en',true),wait(1010),{op:'expect',block:'freq',min:5,max:6},is('ok',true),set('en',false),wait(2000),is('freq',0),is('ok',false)),
   sc('Сторож спрацьовує без змін і тримає до скидання',set('beat',true),wait(300),is('alarm',false),set('beat',false),wait(400),is('alarm',false),wait(200),is('alarm',true),set('beat',true),wait(50),is('alarm',true),set('clear',true),wait(20),is('alarm',false),set('clear',false),wait(20),is('alarm',false)),
   sc('Енкодер: чотири кроки вперед і два назад',set('encA',true),wait(20),set('encB',true),wait(20),set('encA',false),wait(20),set('encB',false),wait(20),is('pos',4),set('encB',true),wait(20),set('encA',true),wait(20),is('pos',2))]},
 {id:'up-down',group:'Лічильники',title:'Кнопки «+» і «−»',en:'Up and down buttons',
  about:'Кнопки D2 («+») і D3 («−») змінюють число, яке видно в змінній «level» (наприклад, для екрана чи веб-панелі). D4 — скидання.',
  blocks:[['plus','input',{pin:2}],['minus','input',{pin:3}],['reset','input',{pin:4}],['level','counterUD'],['save','setNumber',{variable:'level'}]],
  wires:['plus>level.a','minus>level.b','reset>level.reset','level>save'],variables:[{name:'level',type:'int',initial:0}],
  scenarios:[sc('Три вгору, одна вниз',...[0,1,2].flatMap(()=>[set('plus',true),wait(20),set('plus',false),wait(20)]),set('minus',true),wait(20),is('level',2),varIs('level',2))]},
 {id:'dimmer',group:'Аналог і ШІМ',title:'Димер на потенціометрі',en:'Potentiometer dimmer',
  about:'Потенціометр на A0 задає яскравість світлодіода на D9 (ШІМ). ADC→PWM перераховує 0–4095 у 0–255 на будь-якій платі.',
  blocks:[['pot','adc',{pin:14}],['conv','adcToPwm'],['led','pwm',{pin:9}]],wires:['pot>conv','conv>led'],
  scenarios:[sc('Мінімум, середина, максимум',set('pot',0),is('led',0),set('pot',2048),within('led',127,128),set('pot',4095),is('led',255))]},
 {id:'night-light',group:'Аналог і ШІМ',title:'Нічник за освітленістю',en:'Night light',
  about:'Фоторезистор на A0 (дільник з резистором 10 кОм). Коли темно (менше 1000 зі шкали 4095) довше 2 с, вмикається світло D9; затримка прибирає блимання від тіней.',
  blocks:[['ldr','adc',{pin:14}],['dark','number',{number:1000}],['isDark','less'],['steady','timer',{interval:2000}],['lamp','output',{pin:9}]],wires:['ldr>isDark.a','dark>isDark.b','isDark>steady','steady>lamp'],
  scenarios:[sc('Темрява довше 2 с',set('ldr',3000),wait(3000),is('lamp',false),set('ldr',400),wait(1990),is('lamp',false),wait(10),is('lamp',true),set('ldr',3000),is('lamp',false)),
   sc('Тінь на 1 с ігнорується',set('ldr',400),wait(1000),set('ldr',3000),wait(10),is('lamp',false))]},
 {id:'dry-run',group:'Аналог і ШІМ',title:'Захист насоса від сухого ходу',en:'Pump dry-run protection',
  about:'Насос (D9) працює від перемикача D2. Якщо тиск (датчик на A0) нижче 500 довше 3 с, спрацьовує аварія: насос зупиняється, горить лампа D10 до натискання «Скидання» (D3).',
  blocks:[['run','input',{pin:2}],['reset','input',{pin:3}],['press','adc',{pin:14}],['minP','number',{number:500}],['low','less'],['lowRun','and'],['t3','timer',{interval:3000}],['fault','sr'],['ok','not'],['pumpOn','and'],['pump','output',{pin:9}],['alarm','output',{pin:10}]],
  wires:['press>low.a','minP>low.b','low>lowRun.a','run>lowRun.b','lowRun>t3','t3>fault.a','reset>fault.b','fault>ok','run>pumpOn.a','ok>pumpOn.b','pumpOn>pump','fault>alarm'],
  scenarios:[sc('Низький тиск 3 с — аварія до скидання',set('press',2000),set('run',true),wait(1000),is('pump',true),set('press',100),wait(2990),is('pump',true),wait(10),is('pump',false),is('alarm',true),set('press',2000),wait(100),is('alarm',true),set('reset',true),wait(10),set('reset',false),wait(10),is('alarm',false),is('pump',true))]},
 {id:'thermostat',group:'Клімат',title:'Термостат з гістерезисом',en:'Hysteresis thermostat',
  about:'DS18B20 на D2 вимірює температуру, обігрівач на реле D9 тримає 22 °C ± 0,5. Гістерезис не дає реле клацати на межі.',
  blocks:[['temp','ds18b20Temp',{pin:2,interval:1000}],['sp','number',{number:22}],['err','subtract'],['hys','hysteresis',{interval:0.5}],['on','numberToBool'],['heater','output',{pin:9}]],
  wires:['sp>err.a','temp>err.b','err>hys','hys>on','on>heater'],
  scenarios:[sc('Гріє нижче 21,5 і вимикає вище 22,5',set('temp',20),wait(10),is('heater',true),set('temp',22),wait(10),is('heater',true),set('temp',22.6),wait(10),is('heater',false),set('temp',22),wait(10),is('heater',false),set('temp',21.4),wait(10),is('heater',true))]},
 {id:'pid-heater',group:'Клімат',title:'ПІД-термостат на ШІМ',en:'PID heater',
  about:'ПІД-регулятор тримає 40 °C: DS18B20 на D2 — вимір, ШІМ на D9 через MOSFET — нагрівач. Коефіцієнти Kp=20, Ki=0,5 — стартові, підберіть під свою піч.',
  blocks:[['temp','ds18b20Temp',{pin:2,interval:1000}],['sp','number',{number:40}],['pid','pid',{interval:500,pid:{kp:20,ki:0.5,kd:0,min:0,max:255}}],['heater','pwm',{pin:9}]],
  wires:['sp>pid.a','temp>pid.b','pid>heater'],
  scenarios:[sc('Холодно — повна потужність, гаряче — нуль',set('temp',20),wait(10),is('heater',255),set('temp',60),wait(600),is('heater',0),set('temp',39.5),wait(10),within('heater',0,255))]},
 {id:'greenhouse',group:'Клімат',title:'Теплиця: вентиляція й полив',en:'Greenhouse',
  about:'DHT22 на D2: вище 28 °C вмикається вентилятор D9, вологість нижче 40 % протягом 5 с запускає полив D10 на 10 с. Витримка 5 с потрібна й тому, що до першого виміру (~2 с після ввімкнення) датчик видає 0 — без неї теплиця поливала б при кожному старті.',
  blocks:[['temp','dht22Temp',{pin:2,interval:2000}],['hum','dht22Humidity',{pin:2,interval:2000}],['hot','number',{number:28}],['dry','number',{number:40}],['isHot','greater'],['isDry','less'],['sure','timer',{interval:5000}],['pulse','tp',{interval:10000}],['fan','output',{pin:9}],['pump','output',{pin:10}]],
  wires:['temp>isHot.a','hot>isHot.b','hum>isDry.a','dry>isDry.b','isHot>fan','isDry>sure','sure>pulse','pulse>pump'],
  scenarios:[sc('Спека вмикає вентилятор',set('temp',25),wait(10),is('fan',false),set('temp',30),wait(10),is('fan',true)),
   sc('Старт без виміру не поливає',wait(3000),is('pump',false)),
   sc('Сухо 5 с — полив 10 с',set('hum',60),wait(10),is('pump',false),set('hum',30),wait(4990),is('pump',false),wait(10),is('pump',true),wait(9990),is('pump',true),wait(10),is('pump',false))]},
 {id:'soil-water',group:'Клімат',title:'Автополив за вологістю ґрунту',en:'Soil moisture watering',
  about:'Ємнісний датчик ґрунту на A0: сухо, коли показ більше 2500. Насос D9 вмикається, тільки якщо сухо 10 с поспіль, і зупиняється, коли в баку немає води (поплавок D3) — тоді блимає D12.',
  blocks:[['soil','adc',{pin:14}],['level','number',{number:2500}],['dry','greater'],['sure','timer',{interval:10000}],['tank','input',{pin:3}],['go','and'],['pump','output',{pin:9}],['empty','not'],['warn','blink',{interval:250}],['led','output',{pin:12}]],
  wires:['soil>dry.a','level>dry.b','dry>sure','sure>go.a','tank>go.b','go>pump','tank>empty','empty>warn','warn>led'],
  scenarios:[sc('Полив після 10 с сухості',set('tank',true),set('soil',3000),wait(9990),is('pump',false),wait(10),is('pump',true),set('soil',1500),is('pump',false)),
   sc('Без води не поливає й блимає',set('tank',false),set('soil',3000),wait(11000),is('pump',false),is('led',true),wait(250),is('led',false))]},
 {id:'alarm',group:'Модулі',title:'Охоронна сигналізація',en:'Burglar alarm',
  about:'PIR-датчик (D2) або геркон на дверях (D3) при поставленій охороні вмикають зумер (D8) і лампу; ставлять і знімають охорону однією кнопкою D4. Тривога тримається до зняття.',
  blocks:[['pir','pir',{pins:{out:2}}],['door','input',{pin:3}],['key','input',{pin:4}],['armed','toggle'],['any','or'],['trip','and'],['alarm','rs'],['disarmed','not'],['buzz','buzzer',{pins:{out:8},number:2000}],['lamp','output',{pin:9}]],
  wires:['pir>any.a','door>any.b','key>armed','any>trip.a','armed>trip.b','trip>alarm.a','armed>disarmed','disarmed>alarm.b','alarm>buzz','alarm>lamp'],
  scenarios:[sc('Рух при охороні — тривога до зняття',set('pir',true),wait(100),is('lamp',false),set('pir',false),set('key',true),wait(50),set('key',false),is('armed',true),set('pir',true),wait(50),is('lamp',true),set('pir',false),wait(1000),is('lamp',true),set('key',true),wait(50),is('lamp',false))]},
 {id:'parking',group:'Модулі',title:'Парктронік на HC-SR04',en:'Parking sensor',
  about:'Ультразвуковий датчик (TRIG D7, ECHO D6): ближче 50 см зумер D8 пищить уривками, ближче 20 см — безперервно.',
  blocks:[['dist','hcsr04',{pins:{trig:7,echo:6},interval:100}],['near','number',{number:50}],['close','number',{number:20}],['isNear','less'],['isClose','less'],['beep','blink',{interval:200}],['sound','or'],['buzz','buzzer',{pins:{out:8},number:2500}]],
  wires:['dist>isNear.a','near>isNear.b','dist>isClose.a','close>isClose.b','isNear>beep','beep>sound.a','isClose>sound.b','sound>buzz'],
  scenarios:[sc('Далеко тихо, близько безперервно',set('dist',120),wait(10),is('sound',false),set('dist',35),wait(10),is('sound',true),wait(200),is('sound',false),set('dist',10),wait(10),is('sound',true),wait(200),is('sound',true))]},
 {id:'encoder-menu',group:'Модулі',title:'Вибір режиму енкодером',en:'Encoder mode select',
  about:'Енкодер KY-040 (CLK D2, DT D3) перемикає режим 1–3: світиться один зі світлодіодів D9–D11. Кнопка енкодера (D4) повертає режим 1.',
  blocks:[['enc','encoder',{pins:{clk:2,dt:3}}],['btn','input',{pin:4}],['three','number',{number:3}],['mode','modulo'],['m1','number',{number:0}],['m2','number',{number:1}],['m3','number',{number:2}],['is1','equal'],['is2','equal'],['is3','equal'],['l1','output',{pin:9}],['l2','output',{pin:10}],['l3','output',{pin:11}]],
  wires:['btn>enc.reset','enc>mode.a','three>mode.b','mode>is1.a','m1>is1.b','mode>is2.a','m2>is2.b','mode>is3.a','m3>is3.b','is1>l1','is2>l2','is3>l3'],
  scenarios:[sc('Кроки енкодера по колу',set('enc',0),is('l1',true),set('enc',1),is('l2',true),is('l1',false),set('enc',2),is('l3',true),set('enc',3),is('l1',true),set('btn',true),set('enc',5),is('l1',true))]},
 {id:'keypad-lock',group:'Модулі',title:'Замок на клавіатурі 4×4',en:'Keypad lock',
  about:'Клавіатура 4×4 (рядки D2–D5, стовпці D6–D9): «A» відчиняє замок (реле D10) на 5 с, «D» — одразу зачиняє. Для справжнього коду послідовність клавіш збирається з кількох SR — див. довідку блока.',
  blocks:[['kp','keypad',{pins:{r1:2,r2:3,r3:4,r4:5,c1:6,c2:7,c3:8,c4:9}}],['kA','number',{number:10}],['kD','number',{number:13}],['isA','equal'],['isD','equal'],['open','tp',{interval:5000}],['notD','not'],['unlock','and'],['lock','output',{pin:10}]],
  wires:['kp>isA.a','kA>isA.b','kp>isD.a','kD>isD.b','isA>open','isD>notD','open>unlock.a','notD>unlock.b','unlock>lock'],
  scenarios:[sc('A відчиняє на 5 с',set('kp',10),wait(30),is('lock',true),set('kp',-1),wait(4900),is('lock',true),wait(100),is('lock',false)),
   sc('D зачиняє одразу',set('kp',10),wait(30),set('kp',-1),wait(100),set('kp',13),wait(30),is('lock',false))]},
 {id:'servo-gate',group:'Модулі',title:'Шлагбаум на серво',en:'Servo gate',
  about:'Кнопка D2 відкриває шлагбаум: серво на D9 плавно (RAMP, 90° за секунду) йде з 0° у 90° і повертається через 5 с після відпускання (TOF).',
  blocks:[['btn','input',{pin:2}],['hold','tof',{interval:5000}],['up','boolToNumber'],['angle','number',{number:90}],['target','multiply'],['smooth','ramp',{interval:11}],['servo','servo',{pins:{sig:9}}]],
  wires:['btn>hold','hold>up','up>target.a','angle>target.b','target>smooth','smooth>servo'],
  scenarios:[sc('Піднімається за секунду, опускається через 5 с',set('btn',true),wait(10),set('btn',false),wait(1000),within('smooth',89,90),wait(3900),within('smooth',89,90),wait(1300),within('smooth',0,1))]},
 {id:'motor-hours',group:'Лічильники',title:'Мотогодини',en:'Engine hours',
  about:'Інтегратор рахує, скільки годин працював двигун (сигнал «працює» на D2), і зберігає в змінній «hours» для екрана чи веб-панелі.',
  blocks:[['run','input',{pin:2}],['one','boolToNumber'],['hours','integrator',{interval:3600000}],['save','setNumber',{variable:'hours'}]],
  wires:['run>one','one>hours','hours>save'],variables:[{name:'hours',type:'real',initial:0}],
  scenarios:[sc('Десять хвилин роботи — 1/6 години',set('run',true),wait(600000),within('hours',0.1666,0.1667),varIs('hours',1/6),set('run',false),wait(60000),within('hours',0.1666,0.1667))]},
];

export const examples:Example[]=defs.map(build);
export const exampleGroups:ExampleGroup[]=['Основи','Таймери','Лічильники','Аналог і ШІМ','Клімат','Модулі'];
