# Payalnik Studio IDE — Alpha 0.1.0

Independent visual embedded development environment.

## Initial scope
Windows desktop, ESP32 and ESP32-S3, FBD editor, typed graph, C++ export, project persistence. LCDWiki 4-inch support requires board pinout validation.

## Architecture
- React + TypeScript frontend; Tauri/Rust desktop shell planned.
- Versioned JSON project graph, typed ports and validated connections.
- Deterministic C++ generator; PlatformIO build integration planned.
- LVGL designer and serial monitor in later milestones.

## Acceptance criteria
Create, connect, save and reopen nodes; reject incompatible connections and combinational cycles; generate compilable code for a basic GPIO example; validate on physical hardware before claiming board support.

## Status
Planning baseline. No compiled release or hardware validation yet.
