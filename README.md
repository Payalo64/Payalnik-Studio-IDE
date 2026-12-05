# Payalnik Studio IDE

**Windows:** інсталятор (.msi) і версія без встановлення (.exe) — https://github.com/Payalo64/Payalnik-Studio-IDE/releases/latest

**Веб-версія:** https://payalo64.github.io/Payalnik-Studio-IDE/ (редактор, симулятор, стенд, сценарії; компіляція й прошивка — у настільній версії). Кнопка «Посилання» копіює посилання, що відкриває поточний проєкт у веб-версії.

**Wokwi:** вкладка «Схема підключення» → «Wokwi (.zip)» — проєкт для симулятора Wokwi (diagram.json, sketch.ino, libraries.txt, wokwi.toml).

Visual FBD programming IDE for microcontrollers. Current integrated baseline: **0.7.2-alpha.1**.

## Development
Install Node.js 22+, Rust and Tauri Windows prerequisites. Build tools: the desktop app finds PlatformIO Core and Arduino CLI on PATH, in `~/.platformio` (the PlatformIO installer) and inside Arduino IDE 2, and the «Бібліотеки» tab installs Arduino CLI 1.5.1 itself (SHA-256-checked, into the user's app data). PlatformIO Core 6.1.19 or newer (the ESP32-C6 platform requires it) is installed separately; Arduino CLI needs the board cores, also installed from «Бібліотеки». LGT8F328P builds only with Arduino CLI (core lgt8fx 2.0.7); ATtiny85 is flashed through an «Arduino as ISP» programmer, and a new chip needs its fuses set once for 8 MHz (`pio run -t fuses` or «Burn Bootloader»).

- npm install
- npm run dev
- npm test
- npm run test:core
- npm run build
- npm run desktop:dev
- npm run desktop:installer (MSI)

Select the correct board and serial port. Compile before uploading; uploading replaces existing firmware. Reopening a serial port may reset some boards.

## Verified baseline (2026-11-25)
PR #12 integrated 82 FBD blocks, PID and signal processing. PR #13 integrated five DHT11/DHT22/DS18B20 measurement blocks, simulation, GPIO validation and sensor regression tests. Both PRs passed Prototype CI, Hardware FBD smoke, LCDWiki firmware smoke and Windows desktop workflows before merge. These checks do not establish physical sensor operation or signed installer availability.

## Roadmap and release gates
- [x] Integrate sensor baseline into main (PR #13).
- [ ] Sensor validity output, timing and dependency compatibility audit.
- [ ] Expand I2C/SPI/UART and actuator blocks; at least 100 implemented FBD blocks with matching simulation and firmware tests.
- [ ] Macroblocks, library management, LVGL editor and online debugging acceptance tests.
- [ ] Validate PlatformIO and Arduino CLI across supported board profiles.
- [ ] Physical flashing, sensor and display tests; document untested hardware explicitly.
- [ ] Clean Windows x64 installation/uninstallation tests, EXE/MSI artifacts, SHA-256 checksums and release notes.
- [ ] Verify release downloads; document signing status accurately.

Do not merge feature PRs before required CI succeeds. Do not count placeholders as functional blocks. Physical tests and signing must not be reported as completed without evidence.

[Actions](https://github.com/Payalo64/Payalnik-Studio-IDE/actions) · [Releases](https://github.com/Payalo64/Payalnik-Studio-IDE/releases)
