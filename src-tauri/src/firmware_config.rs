// PlatformIO project configuration helpers shared by firmware_build.
const SENSOR_DEPS: &str = include_str!("../firmware/sensor_deps.txt");
const BOARDS: &str = include_str!("../firmware/boards.txt");
const DISPLAY_BOARDS: &str = include_str!("../firmware/display_boards.txt");
const DISPLAY_INI: &str = include_str!("../firmware/lcdwiki_platformio.ini");

/// Build target of a studio board, from src-tauri/firmware/boards.txt.
#[derive(Debug, PartialEq)]
struct BoardTarget { family: &'static str, platform: &'static str, board: &'static str, fqbn: &'static str }

fn board_target(id: &str) -> Option<BoardTarget> {
 BOARDS.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')).find_map(|l| {
  let f: Vec<&'static str> = l.split('|').map(str::trim).collect();
  (f.len() == 5 && f[0] == id).then(|| BoardTarget { family: f[1], platform: f[2], board: f[3], fqbn: f[4] })
 })
}
/// PlatformIO config of an LCDWiki display board for the FBD + LVGL build: the common TFT_eSPI/LVGL
/// config plus the board's flags from src-tauri/firmware/display_boards.txt, or None for other boards.
fn display_ini(id: &str) -> Option<String> {
 let flags = DISPLAY_BOARDS.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')).find_map(|l| {
  let f: Vec<&str> = l.split('|').map(str::trim).collect();
  (f.len() == 5 && f[0] == id).then_some(f[4])
 })?;
 let mut ini = DISPLAY_INI.replace("\r\n", "\n");
 if !ini.ends_with('\n') { ini.push('\n'); }
 for flag in flags.split_whitespace() {
  // Flags are NAME or NAME=value with an identifier name and a plain value; nothing else reaches pio.
  let (name, value) = flag.split_once('=').unwrap_or((flag, ""));
  if name.is_empty() || !name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_') || !value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { return None; }
  ini.push_str("    -D ");ini.push_str(flag);ini.push('\n');
 }
 Some(ini)
}
/// Wi-Fi update target: an mDNS name (name.local) or an IPv4 address, nothing else reaches pio.
fn ota_target_ok(host:&str)->bool{
 if host.len()>64||host.is_empty(){return false;}
 let ipv4=host.split('.').count()==4&&host.split('.').all(|p|!p.is_empty()&&p.len()<=3&&p.chars().all(|c|c.is_ascii_digit())&&p.parse::<u16>().map(|n|n<=255).unwrap_or(false));
 let mdns=host.ends_with(".local")&&{let name=&host[..host.len()-6];!name.is_empty()&&name.len()<=32&&name.chars().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c=='-')&&!name.starts_with('-')&&!name.ends_with('-')};
 ipv4||mdns
}
/// The OTA password travels in PLATFORMIO_UPLOAD_FLAGS, so it may not hold spaces or quotes.
fn ota_password_ok(pw:&str)->bool{(8..=63).contains(&pw.len())&&pw.chars().all(|c|c.is_ascii_graphic()&&c!='"'&&c!='\''&&c!='\\')}
const OTA_INI: &str = "upload_protocol = espota\n";

/// ESP32-C3/C6/S3/H2 flashed through their own USB (Espressif VID 0x303A): build with Serial on that
/// USB («USB CDC On Boot»), otherwise Serial and the debug link go to UART0 pins nobody reads and a
/// write from the PC times out. A UART bridge (CH340, CP210x) keeps the default.
fn native_usb_cdc(fqbn: &str, port_vid: Option<u16>) -> bool {
 port_vid == Some(0x303A) && ["esp32:esp32:esp32c3", "esp32:esp32:esp32c6", "esp32:esp32:esp32s3", "esp32:esp32:esp32h2"].contains(&fqbn)
}
const USB_CDC_INI: &str = "build_flags =\n    -D ARDUINO_USB_MODE=1\n    -D ARDUINO_USB_CDC_ON_BOOT=1\n";

/// Boards without a serial bootloader (ATtiny85) are flashed through an "Arduino as ISP"
/// programmer on the selected COM port.
fn isp_upload(fqbn: &str) -> bool { fqbn.starts_with("ATTinyCore:") }
const ISP_INI: &str = "upload_protocol = stk500v1\nupload_speed = 19200\nupload_flags =\n    -P$UPLOAD_PORT\n    -b$UPLOAD_SPEED\n";
const LIB_DEPS_KEY: &str = "lib_deps =\n";

/// PlatformIO library specs required by the `#include` lines of generated code. A table line may
/// end with a filter of comma-separated tags matched against `tags` (the platform family and the
/// PlatformIO board; a `@version` suffix is ignored): plain tags select, `!tag` excludes.
fn sensor_dependencies(code: &str, tags: &[&str]) -> Vec<&'static str> {
 let tags: Vec<&str> = tags.iter().map(|t| t.split('@').next().unwrap_or("").trim()).collect();
 let mut deps: Vec<&'static str> = Vec::new();
 for line in SENSOR_DEPS.lines() {
  let line = line.trim();
  if line.is_empty() || line.starts_with('#') { continue; }
  let mut fields = line.split('|');
  let (Some(header), Some(spec)) = (fields.next(), fields.next()) else { continue; };
  if let Some(filter) = fields.next() {
   let (mut any, mut hit, mut excluded) = (false, false, false);
   for f in filter.split(',').map(str::trim).filter(|f| !f.is_empty()) {
    match f.strip_prefix('!') { Some(no) => excluded |= tags.contains(&no), None => { any = true; hit |= tags.contains(&f); } }
   }
   if excluded || (any && !hit) { continue; }
  }
  let include = format!("#include <{}>", header.trim());
  let spec = spec.trim();
  if code.lines().any(|l| l.trim() == include) && !deps.contains(&spec) { deps.push(spec); }
 }
 deps
}

/// PlatformIO registry libraries requested by custom modules: lines `// payalnik-lib: owner/Name@1.2.3`
/// (customModules.ts). Only registry specs are accepted — no URLs, paths or shell characters.
fn module_libraries(code: &str) -> Result<Vec<&str>, String> {
 let mut out = Vec::new();
 for line in code.lines() {
  let Some(spec) = line.trim().strip_prefix("// payalnik-lib: ") else { continue };
  let spec = spec.trim();
  if !library_spec_ok(spec) { return Err("Invalid module library".into()); }
  if !out.contains(&spec) { out.push(spec); }
 }
 if out.len() > 16 { return Err("Too many module libraries".into()); }
 Ok(out)
}
fn library_spec_ok(spec: &str) -> bool {
 let Some((name, version)) = spec.rsplit_once('@') else { return false };
 let (owner, lib) = match name.split_once('/') { Some((o, l)) => (Some(o), l), None => (None, name) };
 let owner_ok = owner.map_or(true, |o| (1..=40).contains(&o.len()) && o.chars().next().is_some_and(|c| c.is_ascii_alphanumeric()) && !o.contains("..") && o.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c)));
 let lib_ok = (1..=61).contains(&lib.len()) && !lib.contains("..") && lib.chars().next().is_some_and(|c| c.is_ascii_alphanumeric()) && lib.chars().all(|c| c.is_ascii_alphanumeric() || " _.+-".contains(c));
 let v = version.strip_prefix(['~', '^']).unwrap_or(version);
 let parts: Vec<&str> = v.split('.').collect();
 let version_ok = parts.len() == 3 && parts.iter().all(|p| (1..=4).contains(&p.len()) && p.chars().all(|c| c.is_ascii_digit()));
 owner_ok && lib_ok && version_ok
}

/// Normalizes line endings to LF (Windows checkouts embed CRLF through include_str!)
/// and inserts `deps` into the first `lib_deps` section, creating one if absent.
fn add_lib_deps(cfg: &str, deps: &[&str]) -> String {
 let mut cfg = cfg.replace("\r\n", "\n");
 if deps.is_empty() { return cfg; }
 let lines: String = deps.iter().map(|d| format!("    {}\n", d)).collect();
 match cfg.find(LIB_DEPS_KEY) {
  Some(i) => cfg.insert_str(i + LIB_DEPS_KEY.len(), &lines),
  None => {
   if !cfg.ends_with('\n') { cfg.push('\n'); }
   cfg.push_str(LIB_DEPS_KEY);
   cfg.push_str(&lines);
  }
 }
 cfg
}

#[cfg(test)]
mod firmware_config_tests {
 #[test]
 fn module_libraries_only_from_the_registry() {
  let code = "#include <Arduino.h>\n// payalnik-lib: adafruit/Adafruit BME680 Library@2.0.4\n// payalnik-lib: OneWire@^2.3.8\n// payalnik-lib: OneWire@^2.3.8\nvoid setup(){}\n";
  assert_eq!(module_libraries(code).unwrap(), vec!["adafruit/Adafruit BME680 Library@2.0.4", "OneWire@^2.3.8"]);
  for bad in ["https://github.com/x/y.git", "x@1.0", "../evil@1.0.0", "a/b/c@1.0.0", "lib@1.0.0; rm -rf /", "Name@latest", "file:///x@1.0.0", "-Lib@1.0.0"] {
   assert!(module_libraries(&format!("// payalnik-lib: {}\n", bad)).is_err(), "{}", bad);
  }
  assert!(module_libraries("void loop(){} // payalnik-lib: inside a line is not a mark\n").unwrap().is_empty());
 }

 use super::*;
 const DHT: &str = "adafruit/DHT sensor library@1.4.6";
 #[test]
 fn resolves_dependencies_from_exact_include_lines() {
  assert!(sensor_dependencies("#include <Arduino.h>\n",&["espressif32"]).is_empty());
  assert!(sensor_dependencies("// #include <DHT.h>\n",&["espressif32"]).is_empty());
  assert_eq!(sensor_dependencies("#include <DHT.h>\r\n",&["espressif32"]).len(), 2);
  let both = sensor_dependencies("#include <DHT.h>\n  #include <OneWire.h>\n#include <DallasTemperature.h>\n#include <DHT.h>\n",&["atmelavr@5.1.0"]);
  assert_eq!(both.len(), 4);
  assert_eq!(both[0], DHT);
 }
 #[test]
 fn validates_ota_targets_and_passwords(){
  for ok in ["payalnik.local","greenhouse-2.local","192.168.1.34","10.0.0.1"] {assert!(ota_target_ok(ok),"{}",ok);}
  for bad in ["","COM3","Payalnik.local","-x.local",".local","256.1.1.1","1.2.3","1.2.3.4.5","host.local; rm -rf /","a.b.local","http://x.local"] {assert!(!ota_target_ok(bad),"{}",bad);}
  assert!(ota_password_ok("ota-pass-12")&&!ota_password_ok("short")&&!ota_password_ok("has space 123")&&!ota_password_ok("quote\"inside1"));
 }
 #[test]
 fn isp_boards_use_arduino_as_isp(){
  let tiny=board_target("attiny85").unwrap();
  assert!(isp_upload(tiny.fqbn)&&!isp_upload(board_target("uno").unwrap().fqbn));
  assert!(ISP_INI.contains("upload_protocol = stk500v1")&&ISP_INI.contains("-P$UPLOAD_PORT"));
  assert_eq!(board_target("lgt8f328p").map(|t|(t.platform,t.fqbn)),Some(("-","lgt8fx:avr:328")));
 }
 #[test]
 fn resolves_board_targets(){
  assert_eq!(board_target("nanoatmega328"),Some(BoardTarget{family:"atmelavr",platform:"atmelavr@5.1.0",board:"nanoatmega328",fqbn:"arduino:avr:nano:cpu=atmega328old"}));
  assert!(native_usb_cdc("esp32:esp32:esp32c6",Some(0x303A)));
  assert!(!native_usb_cdc("esp32:esp32:esp32c6",Some(0x1A86)));
  assert!(!native_usb_cdc("esp32:esp32:esp32",Some(0x303A)));
  assert!(!native_usb_cdc("esp32:esp32:esp32s3",None));
  assert_eq!(board_target("esp32-c3-supermini").map(|t|(t.board,t.fqbn)),Some(("esp32-c3-devkitm-1","esp32:esp32:esp32c3")));
  assert_eq!(board_target("lcdwiki-e32r40t").map(|t|t.board),Some("esp32dev"));
  let pico=board_target("rpipico2w").unwrap();
  assert_eq!(pico.family,"raspberrypi");assert!(pico.platform.starts_with("https://")&&pico.platform.contains(".git#"));
  assert_eq!(board_target("zx81"),None);
  assert_eq!(board_target("# Format: <studio board id>"),None);
  let ids:Vec<&str>=BOARDS.lines().filter(|l|!l.trim().is_empty()&&!l.starts_with('#')).map(|l|l.split('|').next().unwrap()).collect();
  assert_eq!(ids.len(),23);
  for id in ids {
   let t=board_target(id).unwrap();
   if t.platform=="-" {assert_eq!(t.board,"-","{}",id);assert!(t.fqbn.starts_with("lgt8fx:"),"{}",id);continue;}
   assert!(t.platform.starts_with(t.family)&&t.platform.contains('@')||t.platform.starts_with("https://"),"{}",id);
   assert!(t.fqbn.split(':').count()>=3,"{}",id);
  }
 }
 #[test]
 fn uses_patched_onewire_only_on_esp32_c6(){
  let code="#include <OneWire.h>\n#include <DallasTemperature.h>\n";
  let c6=sensor_dependencies(code,&["espressif32","esp32-c6-devkitc-1"]);
  assert!(c6[0].starts_with("https://github.com/PaulStoffregen/OneWire.git#"),"{:?}",c6);
  assert_eq!(c6.len(),2);
  assert_eq!(sensor_dependencies(code,&["espressif32","esp32dev"])[0],"paulstoffregen/OneWire@2.3.8");
  assert_eq!(sensor_dependencies(code,&["raspberrypi","rpipico"])[0],"paulstoffregen/OneWire@2.3.8");
 }
 #[test]
 fn limits_platform_specific_libraries(){
  let code="#if !defined(ARDUINO_ARCH_ESP32)\n#include <Servo.h>\n#endif\n#include <Adafruit_NeoPixel.h>\n";
  assert_eq!(sensor_dependencies(code,&["atmelavr@5.1.0"]),vec!["adafruit/Adafruit NeoPixel@1.15.4","arduino-libraries/Servo@1.2.2"]);
  assert_eq!(sensor_dependencies(code,&["espressif32@6.10.0"]),vec!["adafruit/Adafruit NeoPixel@1.15.4"]);
  assert_eq!(sensor_dependencies(code,&["espressif8266"]),vec!["adafruit/Adafruit NeoPixel@1.15.4"]);
 }
 #[test]
 fn inserts_into_crlf_display_config() {
  let crlf = "[env:target]\r\nlib_deps =\r\n    lvgl/lvgl@9.2.2\r\nbuild_flags =\r\n    -D X\r\n";
  let out = add_lib_deps(crlf, &[DHT]);
  assert!(!out.contains('\r'));
  assert!(out.contains(&format!("lib_deps =\n    {}\n    lvgl/lvgl@9.2.2\n", DHT)));
  assert_eq!(out.matches("lib_deps").count(), 1);
 }
 #[test]
 fn builds_display_board_configs(){
  let ids:Vec<&str>=DISPLAY_BOARDS.lines().filter(|l|!l.trim().is_empty()&&!l.starts_with('#')).map(|l|l.split('|').next().unwrap()).collect();
  assert_eq!(ids.len(),6);
  for id in &ids {
   let ini=display_ini(id).unwrap_or_else(||panic!("{}",id));
   assert_eq!(board_target(id).map(|t|t.board),Some("esp32dev"),"{}",id);
   assert!(ini.contains("    -D TFT_WIDTH=")&&ini.contains("    -D STUDIO_BL=")&&ini.contains("    -D STUDIO_TOUCH_CS=33\n"),"{}",id);
   assert_eq!(ini.contains("-D TOUCH_CS=33"),ini.contains("STUDIO_TOUCH_SHARED"),"{}",id);
   assert!(ini.trim_end().ends_with(|c:char|c.is_ascii_alphanumeric()),"{}",id);
   let out=add_lib_deps(&ini,&[DHT]);
   assert_eq!(out.matches("lib_deps").count(),1);
  }
  let r40=display_ini("lcdwiki-e32r40t").unwrap();
  assert!(r40.contains("    -D ST7796_DRIVER\n    -D TFT_WIDTH=320\n    -D TFT_HEIGHT=480\n")&&r40.contains("-D STUDIO_BL=27\n"));
  let r28=display_ini("lcdwiki-e32r28t").unwrap();
  assert!(r28.contains("-D ILI9341_2_DRIVER\n")&&r28.contains("-D STUDIO_TOUCH_SCK=25\n")&&r28.contains("-D STUDIO_BL=21\n"));
  assert_eq!(display_ini("esp32dev"),None);
  assert_eq!(display_ini("lcdwiki"),None);
 }
 #[test]
 fn inserts_into_bundled_lcdwiki_config() {
  let out = add_lib_deps(include_str!("../firmware/lcdwiki_platformio.ini"), &[DHT]);
  assert_eq!(out.matches("lib_deps").count(), 1);
  assert!(out.contains(&format!("lib_deps =\n    {}\n", DHT)));
  assert!(out.contains("lvgl/lvgl@"));
 }
 #[test]
 fn appends_section_when_missing() {
  let out = add_lib_deps("[env:target]\nframework = arduino", &[DHT]);
  assert_eq!(out, format!("[env:target]\nframework = arduino\nlib_deps =\n    {}\n", DHT));
  assert_eq!(add_lib_deps("a\r\nb\r\n", &[]), "a\nb\n");
 }
}
