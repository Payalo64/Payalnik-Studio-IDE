#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
include!("device.rs");
include!("dependencies.rs");
include!("tools.rs");
include!("project_files.rs");
include!("board_probe.rs");
include!("fpga_tools.rs");
include!("offline.rs");
include!("firmware_config.rs");
include!("usb_drivers.rs");
include!("usb.rs");
include!("debug.rs");
fn main() { tauri::Builder::default().invoke_handler(tauri::generate_handler![list_ports,firmware_build,firmware_artifact,serial_read,dependency_action,usb_adapters,open_driver_page,debug_open,debug_write,debug_read,debug_close,tools_status,install_arduino_cli,project_save,project_open,project_recent,project_open_recent,port_details,identify_board,fpga_tools_status,install_fpga_tools,fpga_build,offline_status,offline_export,offline_import]).run(tauri::generate_context!()).expect("desktop runtime error"); }
