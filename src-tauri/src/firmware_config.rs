// PlatformIO project configuration helpers shared by firmware_build.
const SENSOR_DEPS: &str = include_str!("../firmware/sensor_deps.txt");
const LIB_DEPS_KEY: &str = "lib_deps =\n";

/// PlatformIO library specs required by the `#include` lines of generated code.
fn sensor_dependencies(code: &str) -> Vec<&'static str> {
 let mut deps: Vec<&'static str> = Vec::new();
 for line in SENSOR_DEPS.lines() {
  let line = line.trim();
  if line.is_empty() || line.starts_with('#') { continue; }
  let Some((header, spec)) = line.split_once('|') else { continue; };
  let include = format!("#include <{}>", header.trim());
  let spec = spec.trim();
  if code.lines().any(|l| l.trim() == include) && !deps.contains(&spec) { deps.push(spec); }
 }
 deps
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
 use super::*;
 const DHT: &str = "adafruit/DHT sensor library@1.4.6";
 #[test]
 fn resolves_dependencies_from_exact_include_lines() {
  assert!(sensor_dependencies("#include <Arduino.h>\n").is_empty());
  assert!(sensor_dependencies("// #include <DHT.h>\n").is_empty());
  assert_eq!(sensor_dependencies("#include <DHT.h>\r\n").len(), 2);
  let both = sensor_dependencies("#include <DHT.h>\n  #include <OneWire.h>\n#include <DallasTemperature.h>\n#include <DHT.h>\n");
  assert_eq!(both.len(), 4);
  assert_eq!(both[0], DHT);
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
