# Payalnik Studio IDE — Alpha 0.1.0

Independent visual embedded development environment.

## Initial scope
Windows desktop, ESP32 and ESP32-S3, FBD editor, typed graph, C++ export, project persistence. LCDWiki ESP32-32E display boards (E32R24P, E32R28T, E32R28T-1, E32R32P, E32R35T, E32R40T) follow the lcdwiki.com pin tables (src-tauri/firmware/display_boards.txt); they still need a check on real hardware.

## Architecture
- React + TypeScript frontend; Tauri/Rust desktop shell planned.
- Versioned JSON project graph, typed ports and validated connections.
- Deterministic C++ generator; PlatformIO build integration planned.
- LVGL designer and serial monitor in later milestones.

## Acceptance criteria
Create, connect, save and reopen nodes; reject incompatible connections and combinational cycles; generate compilable code for a basic GPIO example; validate on physical hardware before claiming board support.

## Status
Planning baseline. No compiled release or hardware validation yet.
