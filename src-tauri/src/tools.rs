// Build tools: where Arduino CLI and PlatformIO live and how the studio installs Arduino CLI itself.
//
// The studio looks for each tool in its own tools folder first, then on PATH, then where the usual
// installers put it (PlatformIO in ~/.platformio, Arduino CLI inside Arduino IDE 2), so a freshly
// installed IDE works without editing PATH. «Встановити Arduino CLI» downloads a pinned release from
// GitHub with the system curl, checks its SHA-256 against the value pinned here and unpacks it with
// the system tar into the studio's tools folder; no administrator rights are needed.

/// Arduino CLI release the studio installs; the hashes are the GitHub release asset digests.
const ARDUINO_CLI_VERSION: &str = "1.5.1";
struct CliArchive { file: &'static str, sha256: &'static str }
fn arduino_cli_archive(os: &str, arch: &str) -> Option<CliArchive> {
 let a = |file, sha256| Some(CliArchive { file, sha256 });
 match (os, arch) {
  ("windows", "x86_64") => a("arduino-cli_1.5.1_Windows_64bit.zip", "fabe42e0eb04d00e776a66178299ff95a46c623dbc260f997e58fd514853dd40"),
  ("windows", "x86") => a("arduino-cli_1.5.1_Windows_32bit.zip", "885e491c7c7fb8b396151c09daa5c4c56d8b60697d172a5cfe72c939eed50fe3"),
  ("macos", "aarch64") => a("arduino-cli_1.5.1_macOS_ARM64.tar.gz", "cb952e8c1621c95ef5f1d17831c945e3d0ec5973f89c557a7ec8feb9c4f7d4c9"),
  ("macos", "x86_64") => a("arduino-cli_1.5.1_macOS_64bit.tar.gz", "c982e940027996bea9901050e95fae99c59c1dcfee54beedecaf28141e7bf2e7"),
  ("linux", "x86_64") => a("arduino-cli_1.5.1_Linux_64bit.tar.gz", "28a8e119c498a25607821c36cb2dc49e8463941b261a0d99091baa7bc692dd2b"),
  ("linux", "aarch64") => a("arduino-cli_1.5.1_Linux_ARM64.tar.gz", "1e69e077479f300614d4551334e0a33f08ee40b04315d83b8e7e0e94f0d0ee62"),
  _ => None,
 }
}
const PIO_INSTALL_URL: &str = "https://docs.platformio.org/en/latest/core/installation/methods/installer-script.html";
fn arduino_cli_url(file: &str) -> String { format!("https://github.com/arduino/arduino-cli/releases/download/v{}/{}", ARDUINO_CLI_VERSION, file) }

/// SHA-256 (FIPS 180-4), streaming, used to check downloaded archives (hundreds of MB).
struct Sha256 { h: [u32; 8], buf: Vec<u8>, len: u64 }
const SHA256_K: [u32; 64] = [
 0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
 0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
 0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
 0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
impl Sha256 {
 fn new() -> Self { Sha256 { h: [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19], buf: Vec::with_capacity(64), len: 0 } }
 fn block(&mut self, chunk: &[u8]) {
  let mut w = [0u32; 64];
  for i in 0..16 { w[i] = u32::from_be_bytes([chunk[4*i], chunk[4*i+1], chunk[4*i+2], chunk[4*i+3]]); }
  for i in 16..64 {
   let s0 = w[i-15].rotate_right(7) ^ w[i-15].rotate_right(18) ^ (w[i-15] >> 3);
   let s1 = w[i-2].rotate_right(17) ^ w[i-2].rotate_right(19) ^ (w[i-2] >> 10);
   w[i] = w[i-16].wrapping_add(s0).wrapping_add(w[i-7]).wrapping_add(s1);
  }
  let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = self.h;
  for i in 0..64 {
   let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
   let ch = (e & f) ^ (!e & g);
   let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(SHA256_K[i]).wrapping_add(w[i]);
   let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
   let maj = (a & b) ^ (a & c) ^ (b & c);
   let t2 = s0.wrapping_add(maj);
   hh = g; g = f; f = e; e = d.wrapping_add(t1); d = c; c = b; b = a; a = t1.wrapping_add(t2);
  }
  for (x, y) in self.h.iter_mut().zip([a, b, c, d, e, f, g, hh]) { *x = x.wrapping_add(y); }
 }
 fn update(&mut self, mut data: &[u8]) {
  self.len = self.len.wrapping_add(data.len() as u64);
  if !self.buf.is_empty() {
   let take = (64 - self.buf.len()).min(data.len());
   self.buf.extend_from_slice(&data[..take]);
   data = &data[take..];
   if self.buf.len() < 64 { return; }
   let b = std::mem::take(&mut self.buf);
   self.block(&b);
  }
  let mut chunks = data.chunks_exact(64);
  for c in &mut chunks { self.block(c); }
  self.buf.extend_from_slice(chunks.remainder());
 }
 fn hex(mut self) -> String {
  let bits = self.len.wrapping_mul(8);
  let mut tail = std::mem::take(&mut self.buf);
  tail.push(0x80);
  while tail.len() % 64 != 56 { tail.push(0); }
  tail.extend_from_slice(&bits.to_be_bytes());
  for c in tail.chunks(64) { self.block(c); }
  self.h.iter().map(|x| format!("{:08x}", x)).collect()
 }
}
fn sha256_hex(data: &[u8]) -> String { let mut s = Sha256::new(); s.update(data); s.hex() }
/// SHA-256 of a file, read in 1 MB pieces.
fn sha256_file(path: &std::path::Path) -> Result<String, String> {
 use std::io::Read;
 let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
 let mut s = Sha256::new();
 let mut buf = vec![0u8; 1 << 20];
 loop { let n = f.read(&mut buf).map_err(|e| e.to_string())?; if n == 0 { break; } s.update(&buf[..n]); }
 Ok(s.hex())
}

fn exe(name: &str) -> String { if cfg!(windows) { format!("{}.exe", name) } else { name.to_string() } }
fn env_path(var: &str) -> Option<std::path::PathBuf> { std::env::var_os(var).filter(|v| !v.is_empty()).map(std::path::PathBuf::from) }
fn home_dir() -> Option<std::path::PathBuf> { env_path(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) }

/// The studio's own tools folder (per user, no administrator rights needed).
fn tools_dir() -> Option<std::path::PathBuf> {
 if cfg!(windows) { env_path("LOCALAPPDATA").map(|d| d.join("Payalnik Studio").join("tools")) }
 else if cfg!(target_os = "macos") { home_dir().map(|d| d.join("Library/Application Support/Payalnik Studio/tools")) }
 else { env_path("XDG_DATA_HOME").or_else(|| home_dir().map(|d| d.join(".local/share"))).map(|d| d.join("payalnik-studio/tools")) }
}

/// A build folder per board that stays between builds, next to the tools folder (not inside it, so
/// the offline package does not carry it). Arduino CLI then rebuilds only what changed: the second
/// «Компілювати» or the «Прошити» after it takes seconds instead of recompiling the libraries.
fn build_cache_dir(fqbn: &str) -> Option<std::path::PathBuf> {
 let name: String = fqbn.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).take(80).collect();
 if name.is_empty() { return None; }
 tools_dir()?.parent().map(|d| d.join("build").join(name))
}
/// Runs a build or upload and hands every output line to `line` as it appears (the window shows
/// them live), returning success and the whole log. stderr is read on its own thread so neither
/// pipe can fill up and stall the tool.
fn run_logged(cmd: &mut std::process::Command, line: &(dyn Fn(&str) + Sync)) -> Result<(bool, String), String> {
 use std::io::BufRead;
 let mut child = cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().map_err(|e| e.to_string())?;
 let (out, err) = (child.stdout.take(), child.stderr.take());
 let read = |pipe: Option<Box<dyn std::io::Read + Send>>| -> String {
  let Some(pipe) = pipe else { return String::new() };
  let mut all = String::new();
  // esptool redraws its progress with \r: split on both so each step shows.
  for chunk in std::io::BufReader::new(pipe).split(b'\n') {
   let Ok(bytes) = chunk else { break };
   let text = String::from_utf8_lossy(&bytes);
   for part in text.split('\r').filter(|p| !p.trim().is_empty()) { line(part); }
   all.push_str(&text); all.push('\n');
  }
  all
 };
 let read = &read;
 let (log_out, log_err) = std::thread::scope(|s| {
  let e = s.spawn(move || read(err.map(|p| Box::new(p) as Box<dyn std::io::Read + Send>)));
  let o = read(out.map(|p| Box::new(p) as Box<dyn std::io::Read + Send>));
  (o, e.join().unwrap_or_default())
 });
 let status = child.wait().map_err(|e| e.to_string())?;
 Ok((status.success(), format!("{}\n{}", log_out, log_err)))
}
/// Arduino CLI with --verbose prints every compiler command (kilobytes per line). For the live view
/// this keeps its stage lines and turns a command into the file it builds; the rest is dropped.
fn compile_progress(line: &str) -> Option<String> {
 let t = line.trim();
 if t.is_empty() { return None; }
 let file = |path: &str| path.rsplit(['/', '\\']).next().unwrap_or(path).trim_end_matches(".o").to_string();
 if let Some(rest) = t.strip_prefix("Using previously compiled file: ") { return Some(format!("  = {}", file(rest.trim()))); }
 if let Some(i) = t.find(" -o \"") {
  let out = &t[i + 5..];
  let out = &out[..out.find('"').unwrap_or(out.len())];
  if out.ends_with(".o") { return Some(format!("  → {}", file(out))); }
  return None;
 }
 if t.len() <= 200 { Some(t.to_string()) } else { None }
}
/// The stored log without the compiler command lines, so it stays readable.
fn compact_log(log: &str) -> String {
 log.lines().filter(|l| { let t = l.trim_start(); l.len() <= 400 && !t.starts_with('"') && !t.starts_with("cmd /c") && !t.contains(" -o \"") }).collect::<Vec<_>>().join("\n")
}
/// Writes only when the contents differ, so the file keeps its time and the build skips it.
fn write_if_changed(path: &std::path::Path, contents: &str) -> std::io::Result<()> {
 if std::fs::read(path).map(|old| old == contents.as_bytes()).unwrap_or(false) { return Ok(()); }
 std::fs::write(path, contents)
}

/// Where a tool may be, in order: the studio's tools folder, PATH, then the usual install places.
fn tool_candidates(name: &str) -> Vec<std::path::PathBuf> {
 let mut out = Vec::new();
 if let Some(d) = tools_dir() { out.push(d.join(exe(name))); }
 if let Some(path) = std::env::var_os("PATH") { for d in std::env::split_paths(&path) { out.push(d.join(exe(name))); } }
 let home = home_dir();
 match name {
  "pio" => if let Some(h) = &home {
   out.push(if cfg!(windows) { h.join(".platformio/penv/Scripts/pio.exe") } else { h.join(".platformio/penv/bin/pio") });
  },
  "arduino-cli" => {
   const IDE: &str = "resources/app/lib/backend/resources";
   if cfg!(windows) {
    if let Some(d) = env_path("LOCALAPPDATA") { out.push(d.join("Programs/Arduino IDE").join(IDE).join("arduino-cli.exe")); }
    for v in ["ProgramFiles", "ProgramFiles(x86)"] { if let Some(d) = env_path(v) { out.push(d.join("Arduino IDE").join(IDE).join("arduino-cli.exe")); } }
   } else if cfg!(target_os = "macos") {
    out.push(std::path::PathBuf::from("/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli"));
    out.push(std::path::PathBuf::from("/opt/homebrew/bin/arduino-cli"));
    out.push(std::path::PathBuf::from("/usr/local/bin/arduino-cli"));
   } else if let Some(h) = &home { out.push(h.join(".local/bin/arduino-cli")); out.push(h.join("bin/arduino-cli")); }
  },
  "docker" => {
   if cfg!(windows) { if let Some(d) = env_path("ProgramFiles") { out.push(d.join("Docker/Docker/resources/bin/docker.exe")); } }
   else { out.push(std::path::PathBuf::from("/usr/local/bin/docker")); out.push(std::path::PathBuf::from("/opt/homebrew/bin/docker")); out.push(std::path::PathBuf::from("/usr/bin/docker")); }
  },
  _ => {}
 }
 out
}
fn find_tool(name: &str) -> Option<std::path::PathBuf> { tool_candidates(name).into_iter().find(|p| p.is_file()) }

/// A command for a build tool, without a console window flashing up on Windows.
#[cfg(not(standalone))]
fn tool_command(name: &str) -> Result<std::process::Command, String> {
 let path = find_tool(name).ok_or_else(|| match name {
  "arduino-cli" => "Arduino CLI not found: install it on the Libraries tab".to_string(),
  "pio" => "PlatformIO not found: install it or choose Arduino CLI".to_string(),
  _ => format!("{} not found", name),
 })?;
 let mut cmd = std::process::Command::new(path);
 quiet(&mut cmd);
 Ok(cmd)
}
#[cfg(not(standalone))]
fn quiet(cmd: &mut std::process::Command) {
 #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
 let _ = cmd;
}

#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct ToolInfo { name: String, path: Option<String>, version: Option<String> }
#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct ToolsStatus { arduino_cli: ToolInfo, pio: ToolInfo, tools_dir: Option<String>, can_install_cli: bool }

#[cfg(not(standalone))]
fn tool_info(name: &str, args: &[&str]) -> ToolInfo {
 let path = find_tool(name);
 let version = path.as_ref().and_then(|p| {
  let mut c = std::process::Command::new(p); quiet(&mut c);
  c.args(args).stdin(std::process::Stdio::null()).output().ok().filter(|o| o.status.success())
   .map(|o| String::from_utf8_lossy(&o.stdout).lines().next().unwrap_or("").trim().chars().take(120).collect())
 });
 ToolInfo { name: name.into(), path: path.map(|p| p.display().to_string()), version }
}

#[cfg(not(standalone))]
#[tauri::command]
async fn tools_status() -> Result<ToolsStatus, String> {
 tauri::async_runtime::spawn_blocking(|| ToolsStatus {
  arduino_cli: tool_info("arduino-cli", &["version"]),
  pio: tool_info("pio", &["--version"]),
  tools_dir: tools_dir().map(|d| d.display().to_string()),
  can_install_cli: arduino_cli_archive(std::env::consts::OS, std::env::consts::ARCH).is_some(),
 }).await.map_err(|e| e.to_string())
}

/// Downloads, checks and unpacks Arduino CLI into the studio's tools folder; returns its path.
#[cfg(not(standalone))]
#[tauri::command]
async fn install_arduino_cli() -> Result<String, String> {
 tauri::async_runtime::spawn_blocking(|| {
  let _guard = device_lock()?;
  let archive = arduino_cli_archive(std::env::consts::OS, std::env::consts::ARCH).ok_or("Arduino CLI is not available for this system")?;
  let dir = tools_dir().ok_or("No folder for tools")?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let tmp = tempfile::tempdir().map_err(|e| e.to_string())?;
  let file = tmp.path().join(archive.file);
  let mut curl = std::process::Command::new("curl"); quiet(&mut curl);
  let out = curl.args(["-L", "--fail", "--silent", "--show-error", "--proto", "=https", "--max-time", "600", "-o"]).arg(&file).arg(arduino_cli_url(archive.file))
   .stdin(std::process::Stdio::null()).output().map_err(|e| format!("Download failed: {}", e))?;
  if !out.status.success() { return Err(format!("Download failed: {}", String::from_utf8_lossy(&out.stderr).trim())); }
  let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
  if sha256_hex(&bytes) != archive.sha256 { return Err("Downloaded Arduino CLI failed the SHA-256 check".into()); }
  let unpack = tmp.path().join("unpack");
  std::fs::create_dir(&unpack).map_err(|e| e.to_string())?;
  let mut tar = std::process::Command::new("tar"); quiet(&mut tar);
  let out = tar.arg("-xf").arg(&file).arg("-C").arg(&unpack).stdin(std::process::Stdio::null()).output().map_err(|e| format!("Unpacking failed: {}", e))?;
  if !out.status.success() { return Err(format!("Unpacking failed: {}", String::from_utf8_lossy(&out.stderr).trim())); }
  let target = dir.join(exe("arduino-cli"));
  std::fs::copy(unpack.join(exe("arduino-cli")), &target).map_err(|e| format!("Unpacking failed: {}", e))?;
  #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?; }
  let info = tool_info("arduino-cli", &["version"]);
  match info.version { Some(v) if v.contains(ARDUINO_CLI_VERSION) => Ok(target.display().to_string()), _ => Err("Installed Arduino CLI does not run".into()) }
 }).await.map_err(|e| e.to_string())?
}

/// Arduino core packages for a board's FQBN: what `core install` needs and the package index URL.
fn arduino_core_for(fqbn: &str) -> Option<(Vec<&'static str>, Option<&'static str>)> {
 let pkg = fqbn.split(':').take(2).collect::<Vec<_>>().join(":");
 Some(match pkg.as_str() {
  "arduino:avr" => (vec!["arduino:avr@1.8.6"], None),
  "esp32:esp32" => (vec!["esp32:esp32@3.2.1"], Some("https://espressif.github.io/arduino-esp32/package_esp32_index.json")),
  "esp8266:esp8266" => (vec!["esp8266:esp8266@3.1.2"], Some("https://arduino.esp8266.com/stable/package_esp8266com_index.json")),
  "rp2040:rp2040" => (vec!["rp2040:rp2040@6.4.0"], Some("https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json")),
  "ATTinyCore:avr" => (vec!["ATTinyCore:avr@1.5.2"], Some("http://drazzy.com/package_drazzy.com_index.json")),
  "lgt8fx:avr" => (vec!["arduino:avr@1.8.6", "lgt8fx:avr@2.0.7"], Some("https://raw.githubusercontent.com/dbuezas/lgt8fx/master/package_lgt8fx_index.json")),
  _ => return None,
 })
}
/// PlatformIO library spec (owner/Name@version) to an Arduino Library Manager spec (Name@version);
/// Git URLs need Arduino CLI's unsafe install and are refused.
fn arduino_library_spec(pio: &str) -> Option<String> {
 if pio.contains("://") { return None; }
 Some(match pio.split_once('/') { Some((_, rest)) => rest.to_string(), None => pio.to_string() })
}

#[cfg(standalone)]
fn main() {}
#[cfg(test)]
mod tools_tests {
 use super::*;
 #[test]
 fn compile_progress_shortens_verbose_lines() {
  let cmd = format!("\"C:\\x\\xtensa-esp32-elf-g++\" -MMD -c {} \"C:\\b\\sketch\\studio_main.cpp\" -o \"C:\\b\\sketch\\studio_main.cpp.o\"", "-DX ".repeat(200));
  assert_eq!(compile_progress(&cmd).as_deref(), Some("  → studio_main.cpp"));
  assert_eq!(compile_progress("Using previously compiled file: /b/libraries/WiFi/WiFi.cpp.o").as_deref(), Some("  = WiFi.cpp"));
  assert_eq!(compile_progress("Compiling libraries...").as_deref(), Some("Compiling libraries..."));
  assert_eq!(compile_progress(&"x".repeat(300)), None);
  assert_eq!(compile_progress("  "), None);
  let log = format!("Compiling sketch...\n{}\nSketch uses 1 bytes", cmd);
  assert_eq!(compact_log(&log), "Compiling sketch...\nSketch uses 1 bytes");
  assert_eq!(compact_log("Using core\ncmd /c if exist \"a\" COPY /y \"a\" \"b\"\n\"C:\\x\\esptool.exe\" --chip esp32c6 elf2image\nok"), "Using core\nok");
 }
 #[cfg(unix)]
 #[test]
 fn run_logged_streams_both_pipes() {
  let seen = std::sync::Mutex::new(Vec::<String>::new());
  let (ok, log) = run_logged(std::process::Command::new("sh").args(["-c", "echo one; echo two >&2; printf '10%%\\r50%%\\r'; exit 3"]), &|l| seen.lock().unwrap().push(l.to_string())).unwrap();
  assert!(!ok);
  let seen = seen.into_inner().unwrap();
  for want in ["one", "two", "10%", "50%"] { assert!(seen.iter().any(|l| l == want), "{} in {:?}", want, seen); }
  assert!(log.contains("one") && log.contains("two"));
 }
 #[test]
 fn build_cache_is_per_board_and_outside_tools() {
  let (Some(a), Some(t)) = (build_cache_dir("esp32:esp32:esp32"), tools_dir()) else { return };
  assert!(a.ends_with("build/esp32_esp32_esp32") || a.ends_with("build\\esp32_esp32_esp32"));
  assert!(!a.starts_with(&t));
  assert_ne!(Some(a), build_cache_dir("esp32:esp32:esp32c6"));
  assert_eq!(build_cache_dir(""), None);
  assert!(!build_cache_dir("../../x:y").unwrap().to_string_lossy().contains(".."));
 }
 #[test]
 fn write_if_changed_keeps_the_file_time() {
  let d = std::env::temp_dir().join(format!("wic{}", std::process::id()));
  std::fs::create_dir_all(&d).unwrap();
  let f = d.join("a.cpp");
  write_if_changed(&f, "one").unwrap();
  let t1 = std::fs::metadata(&f).unwrap().modified().unwrap();
  std::thread::sleep(std::time::Duration::from_millis(20));
  write_if_changed(&f, "one").unwrap();
  assert_eq!(std::fs::metadata(&f).unwrap().modified().unwrap(), t1);
  write_if_changed(&f, "two").unwrap();
  assert_eq!(std::fs::read_to_string(&f).unwrap(), "two");
  let _ = std::fs::remove_dir_all(&d);
 }
 #[test]
 fn sha256_matches_known_vectors() {
  assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert_eq!(sha256_hex(&vec![b'a'; 1_000_000]), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
  assert_eq!(sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
 }
 #[test]
 fn sha256_streams_in_any_pieces() {
  let data: Vec<u8> = (0..5000u32).map(|i| (i * 31 % 251) as u8).collect();
  let whole = sha256_hex(&data);
  for step in [1, 7, 63, 64, 65, 1000] { let mut s = Sha256::new(); for c in data.chunks(step) { s.update(c); } assert_eq!(s.hex(), whole, "{}", step); }
  let dir = tempfile::tempdir().unwrap(); let p = dir.path().join("x.bin"); std::fs::write(&p, &data).unwrap();
  assert_eq!(sha256_file(&p).unwrap(), whole);
 }
 #[test]
 fn pins_an_archive_per_system() {
  for (os, arch) in [("windows", "x86_64"), ("windows", "x86"), ("macos", "aarch64"), ("macos", "x86_64"), ("linux", "x86_64"), ("linux", "aarch64")] {
   let a = arduino_cli_archive(os, arch).unwrap();
   assert!(a.file.starts_with(&format!("arduino-cli_{}_", ARDUINO_CLI_VERSION)), "{}", a.file);
   assert_eq!(a.sha256.len(), 64);
   assert!(a.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
   assert_eq!(a.file.ends_with(".zip"), os == "windows");
  }
  assert!(arduino_cli_archive("freebsd", "x86_64").is_none());
  assert_eq!(arduino_cli_url("x.zip"), "https://github.com/arduino/arduino-cli/releases/download/v1.5.1/x.zip");
 }
 #[test]
 fn looks_in_the_studio_folder_path_and_installers() {
  let pio = tool_candidates("pio");
  assert!(pio.iter().any(|p| p.to_string_lossy().contains(".platformio")));
  let cli = tool_candidates("arduino-cli");
  if let Some(d) = tools_dir() { assert_eq!(cli[0], d.join(exe("arduino-cli"))); }
  assert!(tool_candidates("other").iter().all(|p| p.file_name().unwrap() == std::ffi::OsStr::new(&exe("other"))));
 }
 #[test]
 fn maps_boards_to_cores_and_libraries() {
  assert_eq!(arduino_core_for("arduino:avr:uno"), Some((vec!["arduino:avr@1.8.6"], None)));
  assert_eq!(arduino_core_for("esp32:esp32:esp32").unwrap().1, Some("https://espressif.github.io/arduino-esp32/package_esp32_index.json"));
  assert_eq!(arduino_core_for("lgt8fx:avr:328").unwrap().0.len(), 2);
  assert_eq!(arduino_core_for("other:core:x"), None);
  assert_eq!(arduino_library_spec("adafruit/DHT sensor library@1.4.6").as_deref(), Some("DHT sensor library@1.4.6"));
  assert_eq!(arduino_library_spec("OneWire@2.3.8").as_deref(), Some("OneWire@2.3.8"));
  assert_eq!(arduino_library_spec("https://github.com/PaulStoffregen/OneWire.git"), None);
 }
}
