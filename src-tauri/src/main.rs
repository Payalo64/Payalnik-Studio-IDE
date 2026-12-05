#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
include!("device.rs");
include!("dependencies.rs");
include!("firmware_config.rs");
include!("usb_drivers.rs");
include!("usb.rs");
fn main() { tauri::Builder::default().invoke_handler(tauri::generate_handler![list_ports,firmware_build,firmware_artifact,serial_read,dependency_action,usb_adapters,open_driver_page]).run(tauri::generate_context!()).expect("desktop runtime error"); }
