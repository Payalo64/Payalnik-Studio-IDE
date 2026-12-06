// Offline package: carry the installed toolchains to a computer without internet.
//
// «Експортувати» writes a folder with one .tgz per part — the Arduino CLI data (cores and tools),
// the Arduino libraries, the studio's tools folder (Arduino CLI, OSS CAD Suite) and PlatformIO's
// packages — and a manifest naming the system they came from. «Імпортувати» unpacks a folder made
// for the same system into this computer's places. The parts are packed and unpacked with the
// system tar (Windows 10+ has one), which keeps member names inside the target folder.

const OFFLINE_MANIFEST: &str = "payalnik-offline.txt";
/// The parts of a package: (archive name, what it holds).
const OFFLINE_PARTS: [(&str, &str); 4] = [
 ("arduino-data.tgz", "Arduino CLI cores and tools"),
 ("arduino-libraries.tgz", "Arduino libraries"),
 ("studio-tools.tgz", "Payalnik Studio tools folder"),
 ("platformio.tgz", "PlatformIO packages"),
];
/// The system a package belongs to: binaries in it run only there.
fn offline_system() -> String { format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH) }

/// Where each part lives on this computer: (archive, folder whose last component is packed).
fn offline_places(data: Option<std::path::PathBuf>, user: Option<std::path::PathBuf>) -> Vec<(&'static str, std::path::PathBuf)> {
 let home = home_dir();
 let data = data.or_else(|| if cfg!(windows) { env_path("LOCALAPPDATA").map(|d| d.join("Arduino15")) }
  else if cfg!(target_os = "macos") { home.clone().map(|h| h.join("Library/Arduino15")) } else { home.clone().map(|h| h.join(".arduino15")) });
 let user = user.or_else(|| if cfg!(windows) || cfg!(target_os = "macos") { home.clone().map(|h| h.join("Documents/Arduino")) } else { home.clone().map(|h| h.join("Arduino")) });
 let mut out = Vec::new();
 if let Some(d) = data { out.push((OFFLINE_PARTS[0].0, d)); }
 if let Some(u) = user { out.push((OFFLINE_PARTS[1].0, u.join("libraries"))); }
 if let Some(t) = tools_dir() { out.push((OFFLINE_PARTS[2].0, t)); }
 if let Some(h) = home { out.push((OFFLINE_PARTS[3].0, h.join(".platformio"))); }
 out
}
/// tar arguments that pack `dir` as its last path component.
fn offline_pack_args(archive: &std::path::Path, dir: &std::path::Path) -> Option<Vec<std::ffi::OsString>> {
 let parent = dir.parent()?; let name = dir.file_name()?;
 Some(vec!["-czf".into(), archive.as_os_str().to_owned(), "-C".into(), parent.as_os_str().to_owned(), name.to_owned()])
}
fn offline_manifest(parts: &[&str]) -> String { format!("system={}\nparts={}\n", offline_system(), parts.join(",")) }
/// The parts a manifest lists, if it was made on this system and names only known parts.
fn offline_read_manifest(text: &str) -> Result<Vec<&'static str>, String> {
 let get = |k: &str| text.lines().find_map(|l| l.strip_prefix(k).map(str::trim));
 if get("system=") != Some(offline_system().as_str()) { return Err("Offline package is for another system".into()); }
 let mut parts = Vec::new();
 for p in get("parts=").unwrap_or("").split(',').filter(|p| !p.is_empty()) {
  parts.push(OFFLINE_PARTS.iter().find(|(n, _)| *n == p).map(|(n, _)| *n).ok_or("Invalid offline package")?);
 }
 if parts.is_empty() { return Err("Invalid offline package".into()); }
 Ok(parts)
}

#[cfg(not(standalone))]
fn arduino_dirs() -> (Option<std::path::PathBuf>, Option<std::path::PathBuf>) {
 let get = |key: &str| tool_command("arduino-cli").ok().and_then(|mut c| c.args(["config", "get", key]).stdin(std::process::Stdio::null()).output().ok())
  .filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).filter(|s| !s.is_empty()).map(std::path::PathBuf::from);
 (get("directories.data"), get("directories.user"))
}
#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct OfflinePart { archive: String, what: String, folder: String, present: bool }
/// The parts this computer has and where they are.
#[cfg(not(standalone))]
#[tauri::command]
async fn offline_status() -> Result<Vec<OfflinePart>, String> {
 tauri::async_runtime::spawn_blocking(|| {
  let (data, user) = arduino_dirs();
  offline_places(data, user).into_iter().map(|(a, d)| OfflinePart { archive: a.into(), what: OFFLINE_PARTS.iter().find(|(n, _)| *n == a).map(|x| x.1).unwrap_or("").into(),
   folder: d.display().to_string(), present: d.is_dir() }).collect()
 }).await.map_err(|e| e.to_string())
}
/// Packs every present part into a new folder chosen by the person. Returns the folder.
#[cfg(not(standalone))]
#[tauri::command]
async fn offline_export(window: tauri::Window) -> Result<Option<String>, String> {
 let Some(h) = rfd::AsyncFileDialog::new().set_parent(&window).set_title("Payalnik offline").pick_folder().await else { return Ok(None) };
 let out = h.path().join(format!("payalnik-offline-{}", offline_system()));
 tauri::async_runtime::spawn_blocking(move || {
  let _guard = device_lock()?;
  std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
  let (data, user) = arduino_dirs();
  let mut packed = Vec::new();
  for (archive, dir) in offline_places(data, user) {
   if !dir.is_dir() { continue; }
   let args = offline_pack_args(&out.join(archive), &dir).ok_or("Invalid folder")?;
   let mut tar = std::process::Command::new("tar"); quiet(&mut tar);
   let r = tar.args(&args).stdin(std::process::Stdio::null()).output().map_err(|e| format!("tar: {}", e))?;
   if !r.status.success() { return Err(format!("tar: {}", String::from_utf8_lossy(&r.stderr).chars().take(2000).collect::<String>())); }
   packed.push(archive);
  }
  if packed.is_empty() { return Err("Nothing to export: install the toolchains first".into()); }
  std::fs::write(out.join(OFFLINE_MANIFEST), offline_manifest(&packed)).map_err(|e| e.to_string())?;
  Ok(Some(out.display().to_string()))
 }).await.map_err(|e| e.to_string())?
}
/// Unpacks a package folder made on the same system into this computer's places.
#[cfg(not(standalone))]
#[tauri::command]
async fn offline_import(window: tauri::Window) -> Result<Option<Vec<String>>, String> {
 let Some(h) = rfd::AsyncFileDialog::new().set_parent(&window).set_title("Payalnik offline").pick_folder().await else { return Ok(None) };
 let dir = h.path().to_path_buf();
 tauri::async_runtime::spawn_blocking(move || {
  let _guard = device_lock()?;
  let text = std::fs::read_to_string(dir.join(OFFLINE_MANIFEST)).map_err(|_| "Not an offline package folder".to_string())?;
  let parts = offline_read_manifest(&text)?;
  let (data, user) = arduino_dirs();
  let places = offline_places(data, user);
  let mut done = Vec::new();
  for part in parts {
   let target = places.iter().find(|(a, _)| *a == part).map(|x| x.1.clone()).ok_or("No place for this part on this computer")?;
   let parent = target.parent().ok_or("Invalid folder")?.to_path_buf();
   std::fs::create_dir_all(&parent).map_err(|e| e.to_string())?;
   let mut tar = std::process::Command::new("tar"); quiet(&mut tar);
   let r = tar.arg("-xzf").arg(dir.join(part)).arg("-C").arg(&parent).stdin(std::process::Stdio::null()).output().map_err(|e| format!("tar: {}", e))?;
   if !r.status.success() { return Err(format!("tar: {}", String::from_utf8_lossy(&r.stderr).chars().take(2000).collect::<String>())); }
   done.push(target.display().to_string());
  }
  Ok(Some(done))
 }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod offline_tests {
 use super::*;
 #[test]
 fn manifest_names_the_system_and_known_parts() {
  let m = offline_manifest(&["arduino-data.tgz", "studio-tools.tgz"]);
  assert_eq!(offline_read_manifest(&m).unwrap(), vec!["arduino-data.tgz", "studio-tools.tgz"]);
  assert!(offline_read_manifest("system=other-os\nparts=arduino-data.tgz\n").is_err());
  assert!(offline_read_manifest(&format!("system={}\nparts=../../evil.tgz\n", offline_system())).is_err());
  assert!(offline_read_manifest(&format!("system={}\nparts=\n", offline_system())).is_err());
 }
 #[test]
 fn packs_a_folder_as_its_last_component_and_unpacks_it_back() {
  let a = offline_pack_args(std::path::Path::new("/x/out.tgz"), std::path::Path::new("/home/u/.arduino15")).unwrap();
  assert_eq!(a, vec!["-czf", "/x/out.tgz", "-C", "/home/u", ".arduino15"].into_iter().map(std::ffi::OsString::from).collect::<Vec<_>>());
  let p = offline_places(Some("/d/Arduino15".into()), Some("/u/Arduino".into()));
  assert_eq!(p[0], ("arduino-data.tgz", std::path::PathBuf::from("/d/Arduino15")));
  assert_eq!(p[1], ("arduino-libraries.tgz", std::path::PathBuf::from("/u/Arduino/libraries")));
  // Round trip with the system tar where there is one.
  if std::process::Command::new("tar").arg("--version").output().is_ok() {
   let t = tempfile::tempdir().unwrap();
   let src = t.path().join("src/lib"); std::fs::create_dir_all(src.join("a")).unwrap(); std::fs::write(src.join("a/f.txt"), "hi").unwrap();
   let ar = t.path().join("lib.tgz");
   assert!(std::process::Command::new("tar").args(offline_pack_args(&ar, &src).unwrap()).status().unwrap().success());
   let dst = t.path().join("dst"); std::fs::create_dir_all(&dst).unwrap();
   assert!(std::process::Command::new("tar").arg("-xzf").arg(&ar).arg("-C").arg(&dst).status().unwrap().success());
   assert_eq!(std::fs::read_to_string(dst.join("lib/a/f.txt")).unwrap(), "hi");
  }
 }
}
