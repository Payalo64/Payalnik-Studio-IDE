// Project files in the desktop app: native «Зберегти», «Зберегти як» and «Відкрити» windows.
//
// The web page only ever gets back paths the person picked in one of these windows, and it can write
// only to those paths, so a page bug cannot overwrite arbitrary files. Writes go to a temporary file
// next to the project and replace it in one rename, so a crash never leaves a half-written project.

const PROJECT_EXT: &str = "payalnik";
/// Larger files are not Payalnik projects (a big project is well under 1 MB).
const PROJECT_MAX_BYTES: u64 = 20 * 1024 * 1024;
/// Paths picked in a file window this session; only these may be written without a new window.
static PROJECT_PATHS: std::sync::Mutex<Vec<std::path::PathBuf>> = std::sync::Mutex::new(Vec::new());

/// Adds «.payalnik» unless the name already ends with it (or with .json, which older versions used).
fn with_project_ext(path: std::path::PathBuf) -> std::path::PathBuf {
 match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()) {
  Some(ref e) if e == PROJECT_EXT || e == "json" => path,
  _ => { let mut s = path.into_os_string(); s.push("."); s.push(PROJECT_EXT); s.into() }
 }
}
/// A file name the save window can suggest: no folders, no characters Windows refuses.
fn suggested_file_name(name: &str) -> String {
 let clean: String = name.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c }).collect();
 let clean = clean.trim().trim_matches('.').chars().take(120).collect::<String>();
 format!("{}.{}", if clean.is_empty() { "project" } else { &clean }, PROJECT_EXT)
}
fn remember_project_path(path: &std::path::Path) {
 let mut paths = PROJECT_PATHS.lock().unwrap_or_else(|p| p.into_inner());
 paths.retain(|p| p != path);
 paths.push(path.to_path_buf());
 if paths.len() > 64 { paths.remove(0); }
}
fn project_path_known(path: &std::path::Path) -> bool { PROJECT_PATHS.lock().unwrap_or_else(|p| p.into_inner()).iter().any(|p| p == path) }
/// Writes next to the target and renames over it.
fn write_project_file(path: &std::path::Path, contents: &str) -> Result<(), String> {
 let mut tmp = path.as_os_str().to_owned(); tmp.push(".tmp");
 let tmp = std::path::PathBuf::from(tmp);
 std::fs::write(&tmp, contents).map_err(|e| format!("Could not save the project: {}", e))?;
 std::fs::rename(&tmp, path).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("Could not save the project: {}", e) })
}
fn read_project_file(path: &std::path::Path) -> Result<String, String> {
 let size = std::fs::metadata(path).map_err(|e| format!("Could not open the project: {}", e))?.len();
 if size > PROJECT_MAX_BYTES { return Err("Project file too large".into()); }
 std::fs::read_to_string(path).map_err(|e| format!("Could not open the project: {}", e))
}

#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct OpenedProject { path: String, contents: String }

// Recent projects: kept by the app (recent-projects.txt in its config folder), one path per line,
// newest first. The page can only ask to open a path from this list, never an arbitrary one.
const RECENT_MAX: usize = 8;
fn recent_add(list: &str, path: &std::path::Path) -> String {
 let p = path.display().to_string();
 let mut out = vec![p.clone()];
 out.extend(list.lines().filter(|l| !l.is_empty() && *l != p).take(RECENT_MAX - 1).map(String::from));
 out.join("\n")
}
fn recent_paths(list: &str) -> Vec<std::path::PathBuf> { list.lines().filter(|l| !l.is_empty()).take(RECENT_MAX).map(std::path::PathBuf::from).collect() }
#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct RecentProject { path: String, name: String, exists: bool }
fn recent_entries(list: &str) -> Vec<RecentProject> {
 recent_paths(list).into_iter().map(|p| RecentProject {
  name: p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(), exists: p.is_file(), path: p.display().to_string() }).collect()
}
#[cfg(not(standalone))]
fn recent_file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
 use tauri::Manager;
 app.path().app_config_dir().ok().map(|d| d.join("recent-projects.txt"))
}
#[cfg(not(standalone))]
fn recent_remember(app: &tauri::AppHandle, path: &std::path::Path) {
 let Some(f) = recent_file(app) else { return };
 let old = std::fs::read_to_string(&f).unwrap_or_default();
 if let Some(dir) = f.parent() { let _ = std::fs::create_dir_all(dir); }
 let _ = std::fs::write(&f, recent_add(&old, path));
}
/// The recent projects, newest first (a moved or deleted file is listed as missing).
#[cfg(not(standalone))]
#[tauri::command]
fn project_recent(app: tauri::AppHandle) -> Vec<RecentProject> {
 recent_file(&app).and_then(|f| std::fs::read_to_string(f).ok()).map(|l| recent_entries(&l)).unwrap_or_default()
}
/// Opens a project from the recent list; any other path is refused.
#[cfg(not(standalone))]
#[tauri::command]
async fn project_open_recent(app: tauri::AppHandle, path: String) -> Result<OpenedProject, String> {
 let list = recent_file(&app).and_then(|f| std::fs::read_to_string(f).ok()).unwrap_or_default();
 let path = recent_paths(&list).into_iter().find(|p| p.display().to_string() == path).ok_or("Not a recent project")?;
 let p = path.clone();
 let contents = tauri::async_runtime::spawn_blocking(move || read_project_file(&p)).await.map_err(|e| e.to_string())??;
 remember_project_path(&path);
 recent_remember(&app, &path);
 Ok(OpenedProject { path: path.display().to_string(), contents })
}

/// Saves to `path` when it was picked earlier in a file window; otherwise (or for «Зберегти як»)
/// asks where. Returns the path, or nothing when the person closed the window.
#[cfg(not(standalone))]
#[tauri::command]
async fn project_save(app: tauri::AppHandle, window: tauri::Window, contents: String, name: String, path: Option<String>) -> Result<Option<String>, String> {
 if contents.len() as u64 > PROJECT_MAX_BYTES { return Err("Project file too large".into()); }
 let known = path.map(std::path::PathBuf::from).filter(|p| project_path_known(p));
 let target = match known {
  Some(p) => p,
  None => {
   let picked = rfd::AsyncFileDialog::new().set_parent(&window).add_filter("Payalnik", &[PROJECT_EXT]).set_file_name(suggested_file_name(&name)).save_file().await;
   match picked { Some(h) => with_project_ext(h.path().to_path_buf()), None => return Ok(None) }
  }
 };
 let out = target.clone();
 tauri::async_runtime::spawn_blocking(move || write_project_file(&out, &contents)).await.map_err(|e| e.to_string())??;
 remember_project_path(&target);
 recent_remember(&app, &target);
 Ok(Some(target.display().to_string()))
}

#[cfg(not(standalone))]
#[tauri::command]
async fn project_open(app: tauri::AppHandle, window: tauri::Window) -> Result<Option<OpenedProject>, String> {
 let picked = rfd::AsyncFileDialog::new().set_parent(&window).add_filter("Payalnik", &[PROJECT_EXT, "json"]).pick_file().await;
 let Some(h) = picked else { return Ok(None) };
 let path = h.path().to_path_buf();
 let p = path.clone();
 let contents = tauri::async_runtime::spawn_blocking(move || read_project_file(&p)).await.map_err(|e| e.to_string())??;
 remember_project_path(&path);
 recent_remember(&app, &path);
 Ok(Some(OpenedProject { path: path.display().to_string(), contents }))
}

#[cfg(test)]
mod project_files_tests {
 use super::*;
 use std::path::PathBuf;
 #[test]
 fn keeps_eight_recent_projects_newest_first() {
  let mut l = String::new();
  for i in 0..10 { l = recent_add(&l, &PathBuf::from(format!("/p/{}.payalnik", i))); }
  let r = recent_paths(&l);
  assert_eq!(r.len(), 8);
  assert_eq!(r[0], PathBuf::from("/p/9.payalnik"));
  l = recent_add(&l, &PathBuf::from("/p/5.payalnik"));
  let r = recent_paths(&l);
  assert_eq!((r.len(), r[0].clone(), r[1].clone()), (8, PathBuf::from("/p/5.payalnik"), PathBuf::from("/p/9.payalnik")));
  assert_eq!(r.iter().filter(|p| **p == PathBuf::from("/p/5.payalnik")).count(), 1);
  let e = recent_entries(&l);
  assert_eq!((e[0].name.as_str(), e[0].exists), ("5", false));
 }
 #[test]
 fn adds_the_project_extension_once() {
  assert_eq!(with_project_ext(PathBuf::from("a/b")), PathBuf::from("a/b.payalnik"));
  assert_eq!(with_project_ext(PathBuf::from("a/b.payalnik")), PathBuf::from("a/b.payalnik"));
  assert_eq!(with_project_ext(PathBuf::from("a/b.PAYALNIK")), PathBuf::from("a/b.PAYALNIK"));
  assert_eq!(with_project_ext(PathBuf::from("a/old.json")), PathBuf::from("a/old.json"));
  assert_eq!(with_project_ext(PathBuf::from("a/v1.2")), PathBuf::from("a/v1.2.payalnik"));
 }
 #[test]
 fn suggests_a_safe_name() {
  assert_eq!(suggested_file_name("Теплиця"), "Теплиця.payalnik");
  assert_eq!(suggested_file_name("a/b:c*"), "a_b_c_.payalnik");
  assert_eq!(suggested_file_name("  .. "), "project.payalnik");
  assert_eq!(suggested_file_name(&"x".repeat(300)).len(), 120 + ".payalnik".len());
 }
 #[test]
 fn writes_only_known_paths_and_replaces_atomically() {
  let dir = tempfile::tempdir().unwrap();
  let p = dir.path().join("t.payalnik");
  assert!(!project_path_known(&p));
  write_project_file(&p, "one").unwrap();
  remember_project_path(&p);
  assert!(project_path_known(&p));
  write_project_file(&p, "two").unwrap();
  assert_eq!(read_project_file(&p).unwrap(), "two");
  assert!(!dir.path().join("t.payalnik.tmp").exists());
  assert!(read_project_file(&dir.path().join("missing.payalnik")).unwrap_err().starts_with("Could not open the project"));
 }
}
