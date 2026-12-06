use std::{fs, process::{Command, Stdio}, io::Read, time::Duration, sync::Mutex};
use serde::Serialize;
static DEVICE_LOCK: Mutex<()> = Mutex::new(());
/// Artifacts of the last successful export; fetched one by one as raw bytes (no JSON number arrays).
static LAST_FIRMWARE: Mutex<Vec<FirmwareArtifact>> = Mutex::new(Vec::new());
#[derive(Serialize)]
struct BuildResult { success: bool, log: String }
struct FirmwareArtifact { name:String, bytes:Vec<u8> }
#[derive(Serialize)]
struct FirmwareArtifactInfo { name:String, size:u64 }
#[derive(Serialize)]
struct FirmwareResult { success:bool, log:String, artifacts:Vec<FirmwareArtifactInfo> }
/// Exclusive access to serial ports and toolchains. A panic in an earlier operation must not
/// leave the lock poisoned forever, so the poison is cleared and the guard reused.
fn device_lock()->Result<std::sync::MutexGuard<'static,()>,String>{
 match DEVICE_LOCK.try_lock(){
  Ok(guard)=>Ok(guard),
  Err(std::sync::TryLockError::Poisoned(poisoned))=>{DEVICE_LOCK.clear_poison();Ok(poisoned.into_inner())}
  Err(std::sync::TryLockError::WouldBlock)=>Err("Another device operation is active".into()),
 }
}
fn store_firmware(files:Vec<FirmwareArtifact>)->Vec<FirmwareArtifactInfo>{
 let info=files.iter().map(|f|FirmwareArtifactInfo{name:f.name.clone(),size:f.bytes.len() as u64}).collect();
 *LAST_FIRMWARE.lock().unwrap_or_else(|p|p.into_inner())=files;
 info
}
fn stored_firmware(name:&str)->Result<Vec<u8>,String>{
 LAST_FIRMWARE.lock().unwrap_or_else(|p|p.into_inner()).iter().find(|f|f.name==name).map(|f|f.bytes.clone()).ok_or_else(||"Firmware artifact not found".to_string())
}
#[tauri::command]
fn firmware_artifact(name:String)->Result<tauri::ipc::Response,String>{
 stored_firmware(&name).map(tauri::ipc::Response::new)
}
fn collect_firmware(dir:&std::path::Path)->Result<Vec<FirmwareArtifact>,String>{
 let mut files=Vec::new();let mut total=0u64;
 for entry in fs::read_dir(dir).map_err(|e|e.to_string())? {
  let entry=entry.map_err(|e|e.to_string())?;let path=entry.path();
  if !entry.file_type().map_err(|e|e.to_string())?.is_file(){continue;}
  if !matches!(path.extension().and_then(|s|s.to_str()),Some("bin"|"hex"|"elf")){continue;}
  let size=entry.metadata().map_err(|e|e.to_string())?.len();total+=size;
  if total>32*1024*1024{return Err("Firmware export exceeds 32 MiB".into());}
  files.push(FirmwareArtifact{name:entry.file_name().to_string_lossy().into_owned(),bytes:fs::read(path).map_err(|e|e.to_string())?});
 }
 files.sort_by(|a,b|a.name.cmp(&b.name));Ok(files)
}
#[tauri::command]
async fn list_ports() -> Result<Vec<String>, String> {
 tauri::async_runtime::spawn_blocking(|| serialport::available_ports().map(|p|p.into_iter().map(|v|v.port_name).collect()).map_err(|e|e.to_string())).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn firmware_build(app: tauri::AppHandle, board: String, code: String, port: Option<String>, display: Option<bool>, backend: Option<String>, export_artifacts:Option<bool>, ota_host:Option<String>, ota_password:Option<String>, build_for_port:Option<String>) -> Result<FirmwareResult,String> {
 tauri::async_runtime::spawn_blocking(move || {
  let _guard=device_lock()?;
  // Every tool line goes to the window as it appears («build-log» event), not only at the end.
  let emit=|l:&str|{use tauri::Emitter;let _=app.emit("build-log",l);};
  let bt=board_target(&board).ok_or("Unsupported board")?;
  let (platform,target,fqbn)=(bt.platform,bt.board,bt.fqbn);
  let with_display=display.unwrap_or(false);
  let display_cfg=if with_display {Some(display_ini(&board).ok_or("Display driver only available for LCDWiki display boards")?)} else {None};
  if code.len()>1_000_000 {return Err("Sketch too large".into());}
  let mut port_vid:Option<u16>=None;
  if let Some(ref name)=port {
   let found=serialport::available_ports().map_err(|e|e.to_string())?.into_iter().find(|p|&p.port_name==name).ok_or("Selected serial port unavailable")?;
   if let serialport::SerialPortType::UsbPort(u)=found.port_type{port_vid=Some(u.vid);}
  } else if let Some(ref name)=build_for_port {
   // «Компілювати» with a port chosen: build as «Прошити» would, so the flash after it reuses the
   // build instead of starting over with other USB settings. A missing port just builds plainly.
   if let Some(found)=serialport::available_ports().ok().and_then(|l|l.into_iter().find(|p|&p.port_name==name)){
    if let serialport::SerialPortType::UsbPort(u)=found.port_type{port_vid=Some(u.vid);}
   }
  }
  // Flashed through the chip's own USB: Serial (and the debug link) must use that USB too.
  let usb_cdc=native_usb_cdc(fqbn,port_vid);
  let fqbn_owned=if usb_cdc{format!("{}:CDCOnBoot=cdc",fqbn)}else{fqbn.to_string()};
  let fqbn=fqbn_owned.as_str();
  // Wi-Fi update (ArduinoOTA / espota): ESP boards, PlatformIO, a checked host and password.
  if let Some(ref host)=ota_host {
   if port.is_some(){return Err("Choose either a serial port or Wi-Fi".into());}
   if !matches!(bt.family,"espressif32"|"espressif8266")||with_display{return Err("Wi-Fi update needs an ESP32 or ESP8266 board".into());}
   if !ota_target_ok(host){return Err("Invalid Wi-Fi update address".into());}
   if !ota_password.as_deref().map(ota_password_ok).unwrap_or(false){return Err("Invalid Wi-Fi update password".into());}
   if backend.as_deref().unwrap_or("platformio")!="platformio"{return Err("Wi-Fi update requires PlatformIO".into());}
  }
  let export=export_artifacts.unwrap_or(false);
  let backend=backend.as_deref().unwrap_or("platformio");
  if backend!="platformio" && backend!="arduino-cli" {return Err("Unknown compiler backend".into());}
  if backend=="arduino-cli" && with_display {return Err("LCDWiki LVGL build requires PlatformIO".into());}
  if backend=="platformio" && platform=="-" {return Err("This board builds only with Arduino CLI".into());}
  let mut sensor_deps:Vec<&str>=sensor_dependencies(&code,&[bt.family,bt.board]);
  // Custom modules may name PlatformIO registry libraries (customModules.ts); the page asked first.
  for lib in module_libraries(&code)? { if !sensor_deps.contains(&lib) { sensor_deps.push(lib); } }
  if backend=="arduino-cli"&&!sensor_deps.is_empty(){return Err("Projects with sensor or peripheral libraries currently require PlatformIO".into());}
  if backend=="arduino-cli" {
   // A kept folder per board (see build_cache_dir); a temporary one when there is no place for it.
   let tmp=tempfile::tempdir().map_err(|e|e.to_string())?;
   let root=build_cache_dir(fqbn).filter(|d|fs::create_dir_all(d).is_ok()).unwrap_or_else(||tmp.path().to_path_buf());
   let sketch=root.join("StudioSketch");
   let build=root.join("build");
   fs::create_dir_all(&sketch).map_err(|e|e.to_string())?;
   // The generated code goes into a .cpp file: Arduino's .ino preprocessing would insert function
   // prototypes above the struct types they use (e.g. StudioSignal) and break the build.
   write_if_changed(&sketch.join("StudioSketch.ino"),"// Payalnik Studio: firmware is in studio_main.cpp\n").map_err(|e|e.to_string())?;
   write_if_changed(&sketch.join("studio_main.cpp"),&code).map_err(|e|e.to_string())?;
   // --verbose so the window sees each file being built (compile_progress shortens the lines).
   let progress=|l:&str|{if let Some(p)=compile_progress(l){emit(&p);}};
   let (ok,log)=run_logged(tool_command("arduino-cli")?.args(["compile","--verbose","--fqbn",fqbn,"--build-path"]).arg(&build).arg(&sketch).stdin(Stdio::null()),&progress).map_err(|e|format!("arduino-cli: {}",e))?;
   let mut log=compact_log(&log);
   if !ok{return Ok(FirmwareResult{success:false,log,artifacts:vec![]});}
   if let Some(name)=port {
    let mut upload=tool_command("arduino-cli")?;upload.args(["upload","--fqbn",fqbn,"--port"]).arg(name);
    if isp_upload(fqbn){upload.args(["--programmer","arduinoasisp"]);}
    let (uploaded,upload_log)=run_logged(upload.arg("--input-dir").arg(&build).arg(&sketch).stdin(Stdio::null()),&emit)?;
    log.push('\n');log.push_str(&upload_log);
    return Ok(FirmwareResult{success:uploaded,log,artifacts:if export&&uploaded{store_firmware(collect_firmware(&build)?)}else{vec![]}});
   }
   return Ok(FirmwareResult{success:true,log,artifacts:if export{store_firmware(collect_firmware(&build)?)}else{vec![]}});
  }
  let dir=tempfile::tempdir().map_err(|e|e.to_string())?;
  fs::create_dir(dir.path().join("src")).map_err(|e|e.to_string())?;
  fs::write(dir.path().join("src/main.cpp"), &code).map_err(|e|e.to_string())?;
  let base_ini=if let Some(cfg)=display_cfg {
   fs::write(dir.path().join("src/display.cpp"), include_str!("../firmware/lcdwiki_display.cpp")).map_err(|e|e.to_string())?;
   cfg
  } else { format!("[env:target]\nplatform = {}\nboard = {}\nframework = arduino\n{}{}{}",platform,target,if isp_upload(fqbn){ISP_INI}else{""},if ota_host.is_some(){OTA_INI}else{""},if usb_cdc{USB_CDC_INI}else{""}) };
  fs::write(dir.path().join("platformio.ini"), add_lib_deps(&base_ini,&sensor_deps)).map_err(|e|e.to_string())?;
  let mut cmd=tool_command("pio")?;
  cmd.current_dir(dir.path()).arg("run").stdin(Stdio::null());
  if let Some(name)=port {cmd.args(["-t","upload","--upload-port"]).arg(name);}
  // The password goes through the environment, never into a file in the build folder.
  if let (Some(host),Some(pw))=(&ota_host,&ota_password) {cmd.args(["-t","upload","--upload-port"]).arg(host).env("PLATFORMIO_UPLOAD_FLAGS",format!("--auth={}",pw));}
  let (ok,log)=run_logged(&mut cmd,&emit).map_err(|e|format!("pio: {}",e))?;
  Ok(FirmwareResult{success:ok,log,artifacts:if export&&ok{store_firmware(collect_firmware(&dir.path().join(".pio/build/target"))?)}else{vec![]}})
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn serial_read(port: String, baud: u32) -> Result<String,String> {
 tauri::async_runtime::spawn_blocking(move ||{
  let _guard=device_lock()?;
  if !matches!(baud,9600|19200|38400|57600|115200|230400|460800|921600){return Err("Unsupported baud".into());}
  if !serialport::available_ports().map_err(|e|e.to_string())?.iter().any(|p|p.port_name==port){return Err("Serial port unavailable".into());}
  let mut device=serialport::new(port,baud).timeout(Duration::from_millis(500)).open().map_err(|e|e.to_string())?;
  let mut bytes=[0u8;4096];
  match device.read(&mut bytes){Ok(n)=>Ok(String::from_utf8_lossy(&bytes[..n]).into_owned()),Err(e) if e.kind()==std::io::ErrorKind::TimedOut=>Ok(String::new()),Err(e)=>Err(e.to_string())}
 }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod firmware_export_tests {
 use super::*;
 #[test]
 fn exports_only_regular_firmware_files_in_sorted_order(){
  let d=tempfile::tempdir().unwrap();
  fs::write(d.path().join("z.hex"),b"hex").unwrap();
  fs::write(d.path().join("a.bin"),[0u8,255]).unwrap();
  fs::write(d.path().join("ignored.txt"),b"ignored").unwrap();
  fs::create_dir(d.path().join("folder.elf")).unwrap();
  let f=collect_firmware(d.path()).unwrap();
  assert_eq!(f.len(),2);assert_eq!(f[0].name,"a.bin");assert_eq!(f[0].bytes,vec![0,255]);assert_eq!(f[1].name,"z.hex");
 }
 #[test]
 fn stores_last_export_for_raw_download(){
  let info=store_firmware(vec![FirmwareArtifact{name:"firmware.bin".into(),bytes:vec![1,2,3]}]);
  assert_eq!(info.len(),1);assert_eq!(info[0].size,3);
  assert_eq!(stored_firmware("firmware.bin").unwrap(),vec![1,2,3]);
  assert!(stored_firmware("other.bin").is_err());
 }
 #[test]
 fn device_lock_recovers_after_panic(){
  let _=std::thread::spawn(||{let _g=device_lock().unwrap();panic!("simulated failure");}).join();
  assert!(DEVICE_LOCK.is_poisoned());
  drop(device_lock().expect("poisoned lock must be recovered"));
  assert!(!DEVICE_LOCK.is_poisoned());
 }
 #[test]
 fn rejects_oversized_export(){
  let d=tempfile::tempdir().unwrap();
  fs::File::create(d.path().join("large.elf")).unwrap().set_len(32*1024*1024+1).unwrap();
  assert!(collect_firmware(d.path()).is_err());
 }
}
