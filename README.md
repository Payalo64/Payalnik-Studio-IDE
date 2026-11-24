# Payalnik-Studio-IDE


## Alpha 0.1.0 prototype
Install Node.js 22+, run `npm install`, `npm run dev`. Run `npm test` and `npm run build` to validate. Supports visual Boolean GPIO graphs, JSON import/export and Arduino sketch export. Desktop packaging, LVGL, flashing and hardware validation are pending.

## Alpha 0.2.2 desktop
Install Node.js 22+, Rust and the Tauri Windows prerequisites. Install PlatformIO Core separately and ensure `pio` is on PATH. Run `npm install` then `npm run desktop:dev` or `npm run desktop:build`. Select the correct board and port; compile before uploading. Upload replaces existing firmware. The serial reader is a single bounded read, not a continuous monitor; reopening a serial port may reset some boards. Build logs are returned after completion. Firmware export, cancellation, hardware testing and installer packaging remain pending.
