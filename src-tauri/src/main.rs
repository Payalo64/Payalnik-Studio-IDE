#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
include!("device.rs");
fn main() { tauri::Builder::default().invoke_handler(tauri::generate_handler![list_ports,firmware_build,serial_read]).run(tauri::generate_context!()).expect("desktop runtime error"); }
