/**
 * Ukrainian text for generator, board and bus messages. The generator throws stable English
 * messages (tests and blame matching rely on them); the UI shows them through `localize`.
 * Unknown messages are returned unchanged.
 */
import {getLang} from './i18n';
const id=(s:string)=>s.length>8?s.slice(0,7)+'…':s;
type Rule=[RegExp,(...m:string[])=>string];
const rules:Rule[]=[
 [/^Missing input: ([^.]+)\.(\w+)$/,(_,b,p)=>`Блок ${id(b)}: вхід «${p}» не під'єднано`],
 [/^Cycle detected$/,()=>'У схемі є замкнене коло без пам\'яті: розірвіть його блоком затримки або змінною'],
 [/^Signal type mismatch$/,()=>'Несумісні типи сигналів'],
 [/^GPIO (\d+) unavailable on selected profile$/,(_,p)=>`GPIO ${p} недоступний на вибраній платі`],
 [/^GPIO (\d+) is input-only$/,(_,p)=>`GPIO ${p} працює лише як вхід`],
 [/^GPIO (\d+) has no supported PWM$/,(_,p)=>`GPIO ${p} не підтримує ШІМ`],
 [/^GPIO (\d+) is analog-only$/,(_,p)=>`GPIO ${p} лише аналоговий (тільки для блока ADC)`],
 [/^GPIO (\d+) has no ADC on selected profile$/,(_,p)=>`GPIO ${p} не має АЦП на вибраній платі`],
 [/^GPIO (\d+): boot, USB, serial or onboard peripheral conflict possible$/,(_,p)=>`GPIO ${p}: можливий конфлікт із завантаженням, USB, UART або периферією плати — перевірте плату`],
 [/^GPIO (\d+): PWM is unavailable while the Servo library uses its timer$/,(_,p)=>`GPIO ${p}: ШІМ недоступний, бо бібліотека Servo займає його таймер`],
 [/^GPIO (\d+) is taken by the SPI bus.*$/,(_,p)=>`GPIO ${p} зайнятий шиною SPI (MOSI/MISO/SCK)`],
 [/^GPIO (\d+) is the SPI SS pin and becomes an output$/,(_,p)=>`GPIO ${p} — пін SS шини SPI, він стає виходом і не може бути входом`],
 [/^Invalid or duplicate GPIO: (\d+)$/,(_,p)=>`GPIO ${p} уже використано або він недійсний`],
 [/^Not enough LEDC channels for (\d+) servo\(s\) and (\d+) PWM output\(s\) on this board$/,(_,s,w)=>`Не вистачає каналів ШІМ (LEDC): ${s} серво і ${w} виходів ШІМ не вміщаються на цій платі`],
 [/^Too many (\w+) blocks \(max (\d+)\)$/,(_,k,n)=>`Забагато блоків ${k}: максимум ${n}`],
 [/^This board has no SPI bus available for modules$/,()=>'На цій платі немає вільної шини SPI для модулів'],
 [/^Colour displays need more flash than the ATmega168 has$/,()=>'Кольоровий дисплей не вміститься у флеш ATmega168'],
 [/^Invalid display: (.*)$/,()=>'Недійсні налаштування кольорового дисплея'],
 [/^Invalid display list$/,()=>'Забагато кольорових дисплеїв (максимум 2)'],
 [/^This board supports only blocks without libraries: (.*)$/,(_,k)=>`Ця плата підтримує лише блоки без бібліотек (заважає: ${k})`],
 [/^ATtiny85 has 8 KB flash and 512 B RAM: (\d+) blocks may not fit \(about (\d+) is safe\)$/,(_,n,m)=>`ATtiny85 має 8 КБ флеш і 512 Б ОЗП: ${n} блоків можуть не вміститися (безпечно близько ${m})`],
 [/^This board builds only with Arduino CLI$/,()=>'Цю плату можна зібрати лише через Arduino CLI'],
 [/^SD logging needs more RAM than the ATmega168 has$/,()=>'Для журналу на SD у ATmega168 замало оперативної пам\'яті'],
 [/^Fixed hardware I2C pins required: SDA (\d+), SCL (\d+)$/,(_,a,c)=>`На цій платі I²C лише на SDA ${a}, SCL ${c}`],
 [/^I2C GPIO conflict (\d+)$/,(_,p)=>`GPIO ${p} шини I²C уже зайнятий іншим блоком`],
 [/^I2C GPIO (\d+) is taken by the SPI bus$/,(_,p)=>`GPIO ${p} шини I²C зайнятий шиною SPI`],
 [/^Invalid I2C GPIO (\d+)$/,(_,p)=>`GPIO ${p} не підходить для I²C`],
 [/^Invalid I2C GPIO$/,()=>'Недійсні піни I²C'],
 [/^I2C SDA and SCL must differ$/,()=>'SDA і SCL мають бути різними пінами'],
 [/^RP2040\/RP2350 Wire \(I2C0\).*$/,()=>'На Pico шина I²C0: SDA на GP0/4/8/12/16/20, SCL на GP1/5/9/13/17/21'],
 [/^LCDWiki I2C availability not verified$/,()=>'На LCDWiki піни I²C ще не перевірені'],
 [/^Verify board GPIO (\d+) \(I2C\)$/,(_,p)=>`GPIO ${p} (I²C): перевірте, чи він вільний на платі`],
 [/^Invalid or duplicate I2C address$/,()=>'Недійсна або повторна адреса I²C'],
 [/^Too many I2C devices$/,()=>'Забагато пристроїв I²C'],
 [/^Invalid address for (\w+)$/,(_,m)=>`Ця адреса не підходить для ${m}`],
 [/^Invalid I2C binding: (\S+)$/,(_,b)=>`Блок ${id(b)}: оберіть пристрій I²C і величину`],
 [/^Invalid text field: (\S+)$/,(_,b)=>`Блок ${id(b)}: текстове поле виходить за межі дисплея або має не-ASCII символи`],
 [/^Text fields overlap: (\S+)$/,(_,b)=>`Блок ${id(b)}: текстове поле накладається на інше в тому ж рядку`],
 [/^Invalid I2C interval: (\S+)$/,(_,b)=>`Блок ${id(b)}: період опитування I²C має бути не менше 10 мс`],
 [/^I2C device has more than one writer: (\S+)$/,(_,b)=>`Блок ${id(b)}: у розширювача вже є блок виходів`],
 [/^Invalid variable binding: (\S+)$/,(_,b)=>`Блок ${id(b)}: оберіть змінну відповідного типу`],
 [/^Variable has more than one writer: (\S+)$/,(_,b)=>`Блок ${id(b)}: у змінну вже пише інший блок`],
 [/^Invalid parameter: (\S+)$/,(_,b)=>`Блок ${id(b)}: параметр поза допустимим діапазоном`],
 [/^Invalid colour: (\S+)$/,(_,b)=>`Блок ${id(b)}: недійсний колір`],
 [/^Invalid threshold$/,()=>'Поріг має бути додатним числом до 1e9'],
 [/^Invalid timer interval$/,()=>'Недійсний час таймера'],
 [/^Invalid sensor interval$/,()=>'Недійсний період опитування датчика'],
 [/^Invalid PID configuration$/,()=>'Недійсні налаштування PID'],
 [/^Invalid web panel$/,()=>'Налаштування веб-панелі у файлі пошкоджені'],
 [/^Web widget uses unknown variable (.*)$/,(_,n)=>`Віджет веб-панелі посилається на змінну ${n}, якої немає`],
 [/^Web widget type does not fit variable (.*)$/,(_,n)=>`Віджет веб-панелі не підходить до типу змінної ${n}: кнопка й перемикач — BOOL, повзунок і графік — число`],
 [/^Web control writes variable that the scheme also writes: (.*)$/,(_,n)=>`Змінну ${n} уже записує схема: керування з веб-панелі одразу перезаписувалось би`],
 [/^Web slider needs min < max: (.*)$/,(_,n)=>`Повзунок «${n}»: мінімум має бути менший за максимум`],
 [/^Web chart setpoint must be a number variable: (.*)$/,(_,n)=>`Графік «${n}»: уставка має бути числовою змінною`],
 [/^Web panel needs device secrets$/,()=>'Для веб-панелі задайте паролі в «Секретах пристрою»'],
 [/^Web panel passwords need 8–63 printable ASCII characters$/,()=>'Паролі веб-панелі: 8–63 символи латиницею, цифрами або знаками'],
 [/^View and control passwords must differ$/,()=>'Паролі «перегляд» і «керування» мають відрізнятися'],
 [/^Wi-Fi access point password needs 8–63 characters$/,()=>'Пароль точки доступу Wi-Fi: 8–63 символи'],
 [/^Wi-Fi network name and password are required$/,()=>'Задайте назву й пароль мережі Wi-Fi'],
 [/^Wi-Fi update password needs 8–63 characters without spaces or quotes$/,()=>'Пароль оновлення по Wi-Fi: 8–63 символи без пробілів і лапок'],
 [/^Choose either a serial port or Wi-Fi$/,()=>'Оберіть або COM-порт, або Wi-Fi'],
 [/^Wi-Fi update needs an ESP32 or ESP8266 board$/,()=>'Оновлення по Wi-Fi працює на платах ESP32 і ESP8266'],
 [/^Invalid Wi-Fi update address$/,()=>'Адреса для оновлення: ім’я.local або IP-адреса'],
 [/^Invalid Wi-Fi update password$/,()=>'Пароль оновлення по Wi-Fi: 8–63 символи без пробілів і лапок'],
 [/^Wi-Fi update requires PlatformIO$/,()=>'Оновлення по Wi-Fi збирається лише через PlatformIO'],
 [/^Web panel needs an ESP32 or ESP8266 board$/,()=>'Веб-панель працює на платах ESP32 і ESP8266'],
 [/^Invalid scenarios$/,()=>'Сценарії тестування у файлі пошкоджені'],
 [/^Unknown block (.*)$/,(_,id)=>`Блока ${id} у схемі немає`],
 [/^Unknown variable (.*)$/,(_,n)=>`Змінної ${n} у проєкті немає`],
 [/^Block (.*) cannot be set$/,(_,id)=>`Блок ${id} не можна встановлювати в сценарії: це не вхід`],
 [/^(.*) = (.*), expected (.*) at (\d+) ms$/,(_,w,g,e,t)=>`${w} = ${g==='nothing'?'немає значення':g}, очікувалось ${e} (на ${t} мс)`],
 [/^Invalid project: not JSON$/,()=>'Файл не є проєктом Payalnik (не JSON)'],
 [/^Unsupported project schema: (.*)$/,(_,v)=>`Версія файлу проєкту ${v} не підтримується`],
 [/^Invalid project.*$/,()=>'Файл проєкту пошкоджений або має недійсні дані'],
 [/^Experimental profile: .*$/,()=>'Експериментальний профіль: перевірте доступ до пінів і ревізію плати; дисплей і вбудована периферія зарезервовані'],
 [/^RP2350 erratum E9: .*$/,()=>'Помилка RP2350 (E9): вхід без підтяжки або з підтяжкою до землі слабшою за 8,2 кОм може «залипати» у HIGH; ставте підтяжку до живлення'],
];
export function localize(message:string):string{
 const text=message.replace(/^Error:\s*/,'');
 // Messages are written in English; the Ukrainian interface translates them here.
 if(getLang()==='en')return text;
 for(const [re,fn] of rules){const m=re.exec(text);if(m)return fn(...m);}
 return text;
}
export const errorMessage=(e:unknown)=>localize(e instanceof Error?e.message:String(e));
