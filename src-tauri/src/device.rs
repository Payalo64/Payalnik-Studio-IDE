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
async fn firmware_build(board: String, code: String, port: Option<String>, display: Option<bool>, backend: Option<String>, export_artifacts:Option<bool>) -> Result<FirmwareResult,String> {
 tauri::async_runtime::spawn_blocking(move || {
  let _guard=device_lock()?;
  let (platform,target)=match board.as_str() {
   "esp32dev"|"lcdwiki-e32r40t"=>("espressif32@6.10.0","esp32dev"),
   "esp32-s3-devkitc-1"=>("espressif32@6.10.0","esp32-s3-devkitc-1"),
   "esp32-c3-devkitm-1"=>("espressif32@6.10.0","esp32-c3-devkitm-1"),
   "nodemcuv2"=>("espressif8266@4.2.1","nodemcuv2"),
   "nanoatmega328"=>("atmelavr@5.1.0","nanoatmega328"),
   "uno"=>("atmelavr@5.1.0","uno"),
   "megaatmega2560"=>("atmelavr@5.1.0","megaatmega2560"),
   _=>return Err("Unsupported board".into())
  };
  let with_display=display.unwrap_or(false);
  if with_display && board!="lcdwiki-e32r40t" {return Err("Display driver only available for LCDWiki E32R40T".into());}
  if code.len()>1_000_000 {return Err("Sketch too large".into());}
  if let Some(ref name)=port {
   if !serialport::available_ports().map_err(|e|e.to_string())?.iter().any(|p|&p.port_name==name){return Err("Selected serial port unavailable".into());}
  }
  let export=export_artifacts.unwrap_or(false);
  let backend=backend.as_deref().unwrap_or("platformio");
  if backend!="platformio" && backend!="arduino-cli" {return Err("Unknown compiler backend".into());}
  if backend=="arduino-cli" && with_display {return Err("LCDWiki LVGL build requires PlatformIO".into());}
  let mut sensor_deps=Vec::new();
  if code.lines().any(|l|l.trim()=="#include <DHT.h>"){sensor_deps.extend(["adafruit/DHT sensor library@1.4.6","adafruit/Adafruit Unified Sensor@1.1.15"]);}
  if code.lines().any(|l|l.trim()=="#include <DallasTemperature.h>"){sensor_deps.extend(["paulstoffregen/OneWire@2.3.8","milesburton/DallasTemperature@3.11.0"]);}
  if backend=="arduino-cli"&&!sensor_deps.is_empty(){return Err("Sensor projects currently require PlatformIO".into());}
  if backend=="arduino-cli" {
   let fqbn=match board.as_str(){
    "esp32dev"|"lcdwiki-e32r40t"=>"esp32:esp32:esp32",
    "esp32-s3-devkitc-1"=>"esp32:esp32:esp32s3",
    "esp32-c3-devkitm-1"=>"esp32:esp32:esp32c3",
    "nodemcuv2"=>"esp8266:esp8266:nodemcuv2",
    "nanoatmega328"=>"arduino:avr:nano:cpu=atmega328",
    "uno"=>"arduino:avr:uno",
    "megaatmega2560"=>"arduino:avr:mega:cpu=atmega2560",
    _=>return Err("Unsupported Arduino CLI board".into())
   };
   let dir=tempfile::tempdir().map_err(|e|e.to_string())?;
   let sketch=dir.path().join("StudioSketch");
   let build=dir.path().join("build");
   fs::create_dir(&sketch).map_err(|e|e.to_string())?;
   fs::write(sketch.join("StudioSketch.ino"),code).map_err(|e|e.to_string())?;
   let out=Command::new("arduino-cli").args(["compile","--fqbn",fqbn,"--build-path"]).arg(&build).arg(&sketch).stdin(Stdio::null()).output().map_err(|e|format!("Install Arduino CLI and the matching Arduino core: {}",e))?;
   let mut log=format!("{}\n{}",String::from_utf8_lossy(&out.stdout),String::from_utf8_lossy(&out.stderr));
   if !out.status.success(){return Ok(FirmwareResult{success:false,log,artifacts:vec![]});}
   if let Some(name)=port {
    let upload=Command::new("arduino-cli").args(["upload","--fqbn",fqbn,"--port"]).arg(name).arg("--input-dir").arg(&build).arg(&sketch).stdin(Stdio::null()).output().map_err(|e|e.to_string())?;
    log.push_str(&format!("\n{}\n{}",String::from_utf8_lossy(&upload.stdout),String::from_utf8_lossy(&upload.stderr)));
    return Ok(FirmwareResult{success:upload.status.success(),log,artifacts:if export&&upload.status.success(){store_firmware(collect_firmware(&build)?)}else{vec![]}});
   }
   return Ok(FirmwareResult{success:true,log,artifacts:if export{store_firmware(collect_firmware(&build)?)}else{vec![]}});
  }
  let dir=tempfile::tempdir().map_err(|e|e.to_string())?;
  fs::create_dir(dir.path().join("src")).map_err(|e|e.to_string())?;
  fs::write(dir.path().join("src/main.cpp"), code).map_err(|e|e.to_string())?;
  if with_display {
   fs::write(dir.path().join("src/display.cpp"), include_str!("../firmware/lcdwiki_display.cpp")).map_err(|e|e.to_string())?;
   fs::write(dir.path().join("platformio.ini"), include_str!("../firmware/lcdwiki_platformio.ini")).map_err(|e|e.to_string())?;
  } else { fs::write(dir.path().join("platformio.ini"), format!("[env:target]\nplatform = {}\nboard = {}\nframework = arduino\n",platform,target)).map_err(|e|e.to_string())?; }
  if !sensor_deps.is_empty(){
   let ini=dir.path().join("platformio.ini");let mut cfg=fs::read_to_string(&ini).map_err(|e|e.to_string())?;
   let deps=sensor_deps.iter().map(|d|format!("    {}\n",d)).collect::<String>();
   if with_display{cfg=cfg.replacen("lib_deps =\n",&format!("lib_deps =\n{}",deps),1);}else{cfg.push_str(&format!("\nlib_deps =\n{}",deps));}
   fs::write(ini,cfg).map_err(|e|e.to_string())?;
  }
  let mut cmd=Command::new("pio");
  cmd.current_dir(dir.path()).arg("run").stdin(Stdio::null());
  if let Some(name)=port {cmd.args(["-t","upload","--upload-port"]).arg(name);}
  let out=cmd.output().map_err(|e|format!("PlatformIO CLI (pio) must be installed and on PATH: {}",e))?;
  Ok(FirmwareResult{success:out.status.success(),log:format!("{}\n{}",String::from_utf8_lossy(&out.stdout),String::from_utf8_lossy(&out.stderr)),artifacts:if export&&out.status.success(){store_firmware(collect_firmware(&dir.path().join(".pio/build/target"))?)}else{vec![]}})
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
