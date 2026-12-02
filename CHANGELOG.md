# Changelog

## Unreleased

- Boards ATtiny85 and LGT8F328P (stage 3 complete, 18 boards). ATtiny85 (8 MHz internal, ATTinyCore 1.5.2 in PlatformIO `atmelavr@5.1.0` and Arduino CLI) exposes PB0–PB4, ADC on PB2/PB3/PB4 (the generator maps pins to ADC channels A1/A2/A3), PWM on PB0/PB1/PB4; it hosts only library-free blocks (no sensors with libraries, servo, WS2812, RFID, SD, I²C, colour displays or dashboard inputs), warns above 24 blocks and flashes through «Arduino as ISP» (stk500v1, 19200) on the programmer's COM port. LGT8F328P (lgt8fx 2.0.7, Nano pinout with A6/A7 usable as digital pins) has no PlatformIO platform, so it builds only with Arduino CLI and library-free blocks; the compiler switch is locked for it. «Бібліотеки» installs both cores. The Arduino CLI backend now puts the generated code into `studio_main.cpp` next to an empty `.ino`: `.ino` prototype generation placed prototypes above the struct types they use and broke builds of projects with signal blocks on every board. CI: ATtiny85 joins the PlatformIO matrix (FBD blocks split into small projects for 8 KB flash) and a new Arduino CLI job compiles every smoke sketch for both boards.
- Colour SPI displays ILI9341 (320×240) and GC9A01 (240×240 round), up to two per scheme, through Adafruit GFX 1.13.0 / ILI9341 1.7.0 / GC9A01A 1.2.0 (released together). «Кольорові дисплеї (SPI)» in the sidebar sets CS/DC/RST (free pins suggested) and rotation; the same «ДИСПЛЕЙ ◂ ТЕКСТ» fields work on them with a per-field colour on a 12×16 character grid (text size 2). Pins are checked against every other use and the SPI bus; ATmega168 is rejected (flash). The stand draws the screen at real resolution, round for GC9A01.
- Text displays on the I²C bus without libraries: LCD1602/LCD2004 (HD44780 behind a PCF8574 backpack) and SSD1306 128×64 OLED (own page-mode driver, 5×7 font, 21×8 characters). «ДИСПЛЕЙ ◂ ТЕКСТ» blocks show «label + number» at a row/column with a field width and decimals, redraw only on change and at most every N ms; fields are checked against the display size and for overlaps. The virtual stand draws the LCD characters and the OLED pixels with the same font as the firmware; a host harness decoded the generated drivers' bus traffic back into the expected screens.
- DFPlayer Mini MP3 block without a library: the track number input plays the N-th file on change (0 = stop), volume 0–30, output TRUE while BUSY is low. Commands are sent at 9600 8N1 by a bit-banged TX on any GPIO (no SoftwareSerial / UART conflicts on any core), after the player's ~1.5 s boot; frames were checked against the DFPlayer manual and decoded back from the generated sender on a host.
- Fixes from the first hands-on test of 0.9.6 on Windows:
  - the I²C sidebar section no longer breaks the sidebar layout (it inherited the page `section` flex rule); sidebar is 210 px wide;
  - a new I²C bus starts on free pins (default pair when free, otherwise a free pair; I2C0 pairs on Pico; never on SPI pins);
  - generator, board and bus messages are shown in Ukrainian everywhere (check panel, status lines, device log);
  - the «Обладнання» table and wiring CSV list peripheral roles, I²C and SPI pins, not only GPIO blocks;
  - dark minimap and zoom controls; blocks show their pin or value instead of the internal ID (ID in the tooltip);
  - new blocks appear in the visible part of the canvas on a free spot; new GPIO blocks skip pins used by peripherals and buses and prefer pins without boot/USB cautions;
  - «Розкласти» lays out the whole scheme when fewer than two blocks are selected; clicking the empty canvas clears the selection;
  - in-app confirmation dialogs replace the browser ones titled «tauri.localhost»;
  - the palette is grouped (inputs/outputs, logic, maths, timers, memory, signal processing, sensors, modules, screen); search still lists everything flat;
  - an open check panel follows edits; the generated code is collapsible;
  - minimap shows blocks (teal) and comments (yellow); consecutive new blocks stay inside the visible canvas.
- SPI modules on the board's hardware SPI bus: RFID MFRC522 (UID of the card as a number, held for a set time after the card is removed; WUPA polling keeps a card left on the reader detected) and an SD CSV logger (four numbers every period to /LOG.CSV, closed after each row, output TRUE while the card works). SPI pins are reserved per board and checked against every GPIO, peripheral and I²C pin; AVR SS cannot be an input; SD is rejected on the ATmega168 (RAM). ESP-01 and LCDWiki have no SPI for modules.
- PCF8574/PCF8574A I/O expander on the I²C bus (own driver): «I²C ◂ 8×BOOL» writes P0–P7 (one writer per expander), «I²C ▸ NUM» reads the port byte.
- ESP32-C3 I²C now starts on GPIO0/1 so it does not collide with the default SPI pins (4/5/6).
- I²C sensors, built on the catalog, bus validation, drivers and measurements from the WIP in #15: BME280, BMP280, AHT20, BH1750 (own driver), INA219, ADS1115, MPU6050, DS3231. The bus (SDA/SCL, 100/400 kHz) and devices are part of the project and saved with it; «I²C ▸ NUM» blocks read one measurement at a set period and keep the last good value when a read fails. Pins are checked per board (fixed on AVR, I2C0 pairs on RP2040/RP2350, conflicts with every GPIO and peripheral pin); the virtual stand shows each device with a slider per measurement. Libraries are pinned in `sensor_deps.txt`; hardware smoke builds compile every model on every board except LCDWiki (I²C pins not verified).
- Module blocks without libraries: PIR motion sensor (bool output), HX711 load-cell amplifier (own 24-bit driver, calibration factor in ADC counts per unit, tare input), 28BYJ-48 through ULN2003 (half-step, target position in, position out, coils released at the target) and 74HC595 (8 bool inputs → Q0–Q7, written only on change). Simulator and virtual stand (PIR switch, load slider, motor, 8 LEDs) cover them; the HX711 driver was checked on a host for 24-bit sign extension and the 25th gain pulse.
- Hardware smoke builds split peripherals across as many projects as a board needs (`-peripherals2`, …), so every peripheral kind is compiled on every board that can host it.
- ESP32-C6 DevKitC-1 (Arduino core 3.3 through the pinned pioarduino 55.03.311 release; Arduino CLI with core 3.x), Raspberry Pi Pico (RP2040) and Pico 2 W (RP2350) with arduino-pico (PlatformIO platform pinned to a commit; Arduino CLI core `rp2040:rp2040@6.4.0` installable from «Бібліотеки»). 16 boards in the hardware smoke builds. The RP2040/RP2350 ADC is read at 12 bits so analog scaling matches the ESP32 boards; Pico 2 W warns about RP2350 erratum E9 on digital inputs. PlatformIO Core 6.1.19 or newer is required (pioarduino refuses 6.1.18); CI moved to 6.1.19.
- `boards.txt` gained a platform family column so PlatformIO platforms can be pinned URLs.
- Library table filters match the platform family or the PlatformIO board and support exclusions (`!board`). ESP32-C6 uses OneWire pinned to the merged-but-unreleased C6 fix (PaulStoffregen/OneWire@800f26f); other boards keep OneWire 2.3.8.
- Five more boards on the existing toolchains: Arduino Nano with the new bootloader, Arduino Nano ATmega168, Wemos D1 mini, ESP-01/ESP-01S (GPIO0–3, no ADC) and ESP32-C3 SuperMini (13 boards in total, all in the hardware smoke builds).
- Fixed: Arduino CLI builds for «Arduino Nano ATmega328P» used the new-bootloader FQBN while PlatformIO used the old bootloader; the profile is now explicitly the old bootloader (`cpu=atmega328old`) and the new one is a separate board.
- Board build targets (PlatformIO platform and board, Arduino CLI FQBN) moved to `src-tauri/firmware/boards.txt`, shared by the desktop build, CI and a consistency test against the pin profiles. Analog-only pins (ESP8266 A0, Nano A6/A7) are a profile property instead of per-board special cases, and peripheral auto-pins no longer pick them.
- Actuator and display blocks: hobby servo (angle 0–180°; LEDC on ESP32 without a library, `Servo.h` on AVR/ESP8266), WS2812 strip (Adafruit NeoPixel; LED count, colour, 0–100 % fill), TM1637 4-digit display (own driver; brightness) and MAX7219 8-digit display (own driver; decimals). Up to four servos and four strips per project. On ESP32 core 2.x servo channels are placed so they never share an LEDC timer with `analogWrite` or `tone`, and the board check rejects combinations that do not fit; on AVR, PWM on the Servo timer pins (9/10, Mega 44–46) is rejected. Simulator, virtual stand (servo, NeoPixels, 7-segment digits), save/load and hardware smoke builds cover all four; TM1637/MAX7219 output was checked bit-for-bit against the simulator text on 175 values.
- Library table entries may be limited to platforms (`Header.h|spec|atmelavr`); Servo is resolved only for AVR because ESP8266 ships its own.
- Fixed: projects and clipboard fragments containing peripheral blocks were rejected as invalid when opened.
- Peripheral blocks with named pin roles and no third-party libraries: buzzer (tone, frequency), HC-SR04 ultrasonic ranger (TRIG/ECHO, period, 2–400 cm), KY-040 rotary encoder (CLK/DT, reset input, quadrature decoding), STEP/DIR stepper driver (target position in, current position out, speed in steps/s). Pins are auto-assigned from free board GPIO, validated per role (outputs never on input-only pins), with warnings for 5 V ECHO on 3.3 V boards and Timer2 use by tone() on AVR. All four run in the simulator and on the virtual stand, and compile in the hardware smoke builds.
- Virtual stand in the simulator, built automatically from the scheme: buttons (momentary or latched) for digital inputs, potentiometers for ADC, LEDs for outputs, dimmed LEDs for PWM, DHT/DS18B20 with temperature and humidity sliders. Parts are Wokwi elements (`@wokwi/elements`, MIT); the input list stays available under «Входи списком».
- Project variables BOOL / INT / REAL with initial values; read and write blocks; reads see the start-of-cycle value, writes apply from the next cycle, one writer per variable — identical in simulator and firmware. INT is int32 (rounded half away from zero, saturated). Variables are shown live in the simulator and compiled in the hardware smoke builds.
- Editor: undo/redo (Ctrl+Z / Ctrl+Y) for the scheme, screens and notes; drags and typing merge into one step.
- `.payalnik` project files (schema 3 with notes and metadata); schema 1/2 JSON still opens; unsaved marker, confirmation before discarding, browser autosave with restore.
- Copy, cut, paste, duplicate (Ctrl+C/X/V/D) through the system clipboard; rubber-band and Shift/Ctrl multi-selection; select all.
- Align, distribute, layout by signal flow, snap to a 20 px grid, minimap; canvas comments; find on canvas (Ctrl+F).
- «Перевірити» lists every problem in the scheme and jumps to the block; scheme export to SVG and PNG.
- Firmware export: artifacts are fetched one by one as raw IPC buffers (`firmware_artifact`) instead of JSON arrays of numbers.
- A panic during a device operation no longer leaves the device lock poisoned until restart.
- Hysteresis and dead band accept fractional thresholds (e.g. ±0.5); timers still use whole milliseconds.
- DS18B20 discards the 85.0 °C power-on reset reading.
- UI widget ids that collide with C/C++ names (`ui_*`, `unsigned`, `union`, `using`, `uint*_t`) are rejected; sensor and PID blocks may not use the id `t`.
- Labels bound to BOOL signals show ON/OFF.
- Header version is read from `package.json`.
- CI: no duplicate push + pull-request runs, superseded runs cancelled, heavy workflows filtered by paths; new Lockfiles workflow.
- Fix sensor library resolution for LCDWiki display builds on Windows: CRLF checkouts made `lib_deps` injection silently fail. PlatformIO configs are now LF-normalized and `.gitattributes` enforces LF.
- Move sensor library versions into `src-tauri/firmware/sensor_deps.txt`, shared by the desktop build and CI smoke scripts; add Rust unit tests for dependency resolution and `lib_deps` injection.
- CI: compile a DHT11/DHT22/DS18B20 project for every board profile and an LCDWiki display + sensor firmware.
- Ignore `build/` and `src-tauri/target/`.

## 0.7.2-alpha.1 (unreleased)

- Add DHT11, DHT22 and DS18B20 sensor blocks and virtual measurements.
- Validate nominal sensor ranges in the simulator and generated Arduino C++.
- Reject non-finite UI readings; retain the last valid physical reading after a failed measurement.
- Support shared DHT temperature/humidity GPIO and nonblocking DS18B20 conversion.
- Add 15 regression tests covering simulation, generated code and GPIO validation.
- Synchronize npm, Tauri and Rust version metadata.

Validation pending: CI, Windows EXE/MSI packaging and physical sensor testing.
