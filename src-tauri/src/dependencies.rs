#[tauri::command]
async fn dependency_action(action:String, id:Option<String>) -> Result<BuildResult,String> {
 tauri::async_runtime::spawn_blocking(move || {
  let _guard=DEVICE_LOCK.try_lock().map_err(|_|"Another device operation is active".to_string())?;
  let id=id.as_deref().unwrap_or("");
  let (tool,args):(&str,Vec<&str>)=match action.as_str(){
   "arduino_version"=>("arduino-cli",vec!["version"]),
   "pio_version"=>("pio",vec!["--version"]),
   "core_list"=>("arduino-cli",vec!["core","list"]),
   "library_list"=>("arduino-cli",vec!["lib","list"]),
   "core_index"=>("arduino-cli",vec!["core","update-index","--additional-urls","https://espressif.github.io/arduino-esp32/package_esp32_index.json,https://arduino.esp8266.com/stable/package_esp8266com_index.json,https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json,http://drazzy.com/package_drazzy.com_index.json,https://raw.githubusercontent.com/dbuezas/lgt8fx/master/package_lgt8fx_index.json"]),
   "library_index"=>("arduino-cli",vec!["lib","update-index"]),
   "core_install"=>match id {
    "avr"=>("arduino-cli",vec!["core","install","arduino:avr@1.8.6"]),
    "esp32"=>("arduino-cli",vec!["core","install","esp32:esp32@3.2.1","--additional-urls","https://espressif.github.io/arduino-esp32/package_esp32_index.json"]),
    "esp8266"=>("arduino-cli",vec!["core","install","esp8266:esp8266@3.1.2","--additional-urls","https://arduino.esp8266.com/stable/package_esp8266com_index.json"]),
    "rp2040"=>("arduino-cli",vec!["core","install","rp2040:rp2040@6.4.0","--additional-urls","https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json"]),
    "attiny"=>("arduino-cli",vec!["core","install","ATTinyCore:avr@1.5.2","--additional-urls","http://drazzy.com/package_drazzy.com_index.json"]),
    "lgt8fx"=>("arduino-cli",vec!["core","install","arduino:avr@1.8.6","lgt8fx:avr@2.0.7","--additional-urls","https://raw.githubusercontent.com/dbuezas/lgt8fx/master/package_lgt8fx_index.json"]),
    _=>return Err("Unknown core".into())
   },
   "library_install"=>{
    let spec=match id {
     "adafruit-busio"=>"Adafruit BusIO@1.17.4",
     "neopixel"=>"Adafruit NeoPixel@1.15.4",
     "dfplayer"=>"DFRobotDFPlayerMini@1.0.6",
     "encoder"=>"Encoder@1.4.3",
     "stepper"=>"Stepper@1.1.3",
     "tft-espi"=>"TFT_eSPI@2.5.44",
     _=>return Err("Library not yet enabled for automatic installation".into())
    };
    ("arduino-cli",vec!["lib","install",spec])
   },
   _=>return Err("Unsupported dependency operation".into())
  };
  let out=Command::new(tool).args(args).stdin(Stdio::null()).output().map_err(|e|format!("{} must be installed and available on PATH: {}",tool,e))?;
  let log=format!("{}\n{}",String::from_utf8_lossy(&out.stdout),String::from_utf8_lossy(&out.stderr));
  Ok(BuildResult{success:out.status.success(),log:log.chars().take(100000).collect()})
 }).await.map_err(|e|e.to_string())?
}
