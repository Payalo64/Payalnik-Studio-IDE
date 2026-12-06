// FPGA toolchain (stage 7): OSS CAD Suite in the studio's tools folder, and the one-click build:
// Yosys → nextpnr-himbaechel → gowin_pack → openFPGALoader.
//
// The suite is a pinned YosysHQ release, checked against its SHA-256 and unpacked with the system
// tar (Windows 10+ has one). Board, device and family come from the table below, never from the
// page; the page sends only the three generated files.

const OSS_CAD_RELEASE: &str = "2026-10-25";
struct SuiteArchive { file: &'static str, sha256: &'static str, bytes: u64 }
fn oss_cad_archive(os: &str, arch: &str) -> Option<SuiteArchive> {
 let a = |file, sha256, mb: u64| Some(SuiteArchive { file, sha256, bytes: mb * 1_000_000 });
 match (os, arch) {
  ("windows", "x86_64") => a("oss-cad-suite-windows-x64-20261025.tgz", "bf3ea96081b51cf7b000e79acca3c985631ed345cf80452fdd3c34b3d8e896d6", 577),
  ("linux", "x86_64") => a("oss-cad-suite-linux-x64-20261025.tgz", "4de9b4fe89a368f765aa7fc25b9f71ec9b337a54d76166eafd9e810da90f781e", 714),
  ("linux", "aarch64") => a("oss-cad-suite-linux-arm64-20261025.tgz", "e7adfeddf2d9fd55022c30ad7a9f590af1ec39c86a535a21e311fa8e2891e3fa", 655),
  ("macos", "x86_64") => a("oss-cad-suite-darwin-x64-20261025.tgz", "6c71cfab47497d5fe77881d5fffa00031f5b37db3c3d3e4f50da8c86d148adcd", 485),
  ("macos", "aarch64") => a("oss-cad-suite-darwin-arm64-20261025.tgz", "5038c0410f12f6f650287e6bd7ddbe5da5b271aee40650ab1dcb51099cfbefa6", 502),
  _ => None,
 }
}
fn oss_cad_url(file: &str) -> String { format!("https://github.com/YosysHQ/oss-cad-suite-build/releases/download/{}/{}", OSS_CAD_RELEASE, file) }

/// FPGA boards: (device, family, openFPGALoader board, clock MHz). Mirrors fpga.ts. Zynq boards
/// have family "zynq7" and build with openXC7 in Docker. On Lattice the device is nextpnr's part
/// flag (up5k, 12k…); the package is the board's (sg48 for iCEBreaker, CABGA381 for ULX3S).
fn fpga_board(id: &str) -> Option<(&'static str, &'static str, &'static str, u32)> {
 match id {
  "tangnano9k" => Some(("GW1NR-LV9QN88PC6/I5", "GW1N-9C", "tangnano9k", 27)),
  "tangnano20k" => Some(("GW2AR-LV18QN88C8/I7", "GW2A-18C", "tangnano20k", 27)),
  "icebreaker" => Some(("up5k", "ice40", "ice40_generic", 12)),
  "ulx3s_12f" => Some(("12k", "ecp5", "ulx3s", 25)),
  "ulx3s_25f" => Some(("25k", "ecp5", "ulx3s", 25)),
  "ulx3s_45f" => Some(("45k", "ecp5", "ulx3s", 25)),
  "ulx3s_85f" => Some(("85k", "ecp5", "ulx3s", 25)),
  "arty_z7_10" => Some(("xc7z010clg400-1", "zynq7", "arty_z7_10", 125)),
  "arty_z7_20" => Some(("xc7z020clg400-1", "zynq7", "arty_z7_20", 125)),
  "pynq_z2" => Some(("xc7z020clg400-1", "zynq7", "pynq_z2", 125)),
  "zybo_z7_10" => Some(("xc7z010clg400-1", "zynq7", "zybo_z7_10", 125)),
  "zybo_z7_20" => Some(("xc7z020clg400-1", "zynq7", "zybo_z7_20", 125)),
  _ => None,
 }
}
/// openXC7 (yosys, nextpnr-xilinx, Project X-Ray) pinned by digest; mirrors fpga.ts.
const OPENXC7_IMAGE: &str = "regymm/openxc7@sha256:eced1cdd4727549f2d983328e0cf170fb6f6f67d87f19b2bf24365163368c70c";
const ZYNQ_PARTS: [&str; 3] = ["xc7z010clg400-1", "xc7z020clg400-1", "xc7z020clg484-1"];
/// A Zynq board of your own: part, PL clock (MHz) and openFPGALoader cable, all checked here.
#[cfg_attr(not(standalone), derive(serde::Deserialize))]
struct FpgaCustom { part: String, mhz: u32, cable: String }
#[derive(Debug, PartialEq)]
struct FpgaTarget { device: String, family: &'static str, load: Vec<String>, mhz: u32 }
fn fpga_target(board: &str, custom: Option<&FpgaCustom>) -> Result<FpgaTarget, String> {
 if board == "zynq_custom" {
  let c = custom.ok_or("Invalid FPGA settings")?;
  let part = ZYNQ_PARTS.iter().find(|p| **p == c.part).ok_or("Invalid FPGA settings")?;
  if !(1..=450).contains(&c.mhz) || c.cable.is_empty() || c.cable.len() > 24 || !c.cable.chars().all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == '_') { return Err("Invalid FPGA settings".into()); }
  return Ok(FpgaTarget { device: part.to_string(), family: "zynq7", load: vec!["-c".into(), c.cable.clone(), "--fpga-part".into(), part.trim_end_matches("-1").to_string()], mhz: c.mhz });
 }
 let (device, family, loader, mhz) = fpga_board(board).ok_or("Unknown FPGA board")?;
 Ok(FpgaTarget { device: device.into(), family, load: vec!["-b".into(), loader.into()], mhz })
}
/// The logic clock on Zynq: the board clock halved until it is at most 65 MHz (fpgaClockDiv in fpga.ts).
fn zynq_logic_mhz(mhz: u32) -> f64 { let mut f = mhz as f64; while f > 65.0 { f /= 2.0; } f }
/// The open Zynq flow inside the container (the same as openxc7Commands in fpga.ts).
fn openxc7_script(part: &str, mhz: u32) -> String {
 let mhz = zynq_logic_mhz(mhz);
 let db = "/nextpnr-xilinx/xilinx/external/prjxray-db/zynq7";
 [format!("mkdir -p chipdb"),
  format!("test -f chipdb/{p}.bin || (pypy3 /nextpnr-xilinx/xilinx/python/bbaexport.py --device {p} --bba chipdb/{p}.bba && bbasm -l chipdb/{p}.bba chipdb/{p}.bin && rm -f chipdb/{p}.bba)", p = part),
  "yosys -q -l yosys.log -p \"read_verilog payalnik_logic.v payalnik_top.v; synth_xilinx -flatten -abc9 -arch xc7 -top payalnik_top; write_json payalnik.json\"".to_string(),
  format!("nextpnr-xilinx --chipdb chipdb/{}.bin --xdc payalnik.xdc --json payalnik.json --fasm payalnik.fasm --freq {} 2>&1 | tee nextpnr.log", part, mhz),
  format!("fasm2frames --part {} --db-root {} payalnik.fasm > payalnik.frames", part, db),
  format!("xc7frames2bit --part_file {db}/{p}/part.yaml --part_name {p} --frm_file payalnik.frames --output_file payalnik.bit", db = db, p = part)].join(" && ")
}

fn suite_dir() -> Option<std::path::PathBuf> { tools_dir().map(|d| d.join("oss-cad-suite")) }
fn suite_marker() -> Option<std::path::PathBuf> { suite_dir().map(|d| d.join("payalnik-release.txt")) }
fn suite_part() -> Option<std::path::PathBuf> { tools_dir().map(|d| d.join("oss-cad-suite.download")) }
/// A suite tool: bin/<name>[.exe]; gowin_pack may also be a Python entry point.
fn suite_tool(name: &str) -> Option<std::path::PathBuf> {
 let bin = suite_dir()?.join("bin");
 [bin.join(exe(name)), bin.join(name)].into_iter().find(|p| p.is_file())
}
/// The suite's own environment (what its environment script sets), for every tool it runs.
#[cfg(not(standalone))]
fn suite_command(tool: &std::path::Path) -> Result<std::process::Command, String> {
 let root = suite_dir().ok_or("No folder for tools")?;
 let mut cmd = std::process::Command::new(tool);
 quiet(&mut cmd);
 let mut path = vec![root.join("bin"), root.join("lib")];
 if let Some(p) = std::env::var_os("PATH") { path.extend(std::env::split_paths(&p)); }
 cmd.env("PATH", std::env::join_paths(path).map_err(|e| e.to_string())?)
  .env("YOSYSHQ_ROOT", &root)
  .env("OPENFPGALOADER_SOJ_DIR", root.join("share").join("openFPGALoader"))
  .stdin(std::process::Stdio::null());
 Ok(cmd)
}
static FPGA_TOOLS_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct FpgaToolsStatus { installed: Option<String>, release: String, download_bytes: Option<u64>, archive_bytes: Option<u64>, can_install: bool, docker: Option<String> }

#[cfg(not(standalone))]
#[tauri::command]
fn fpga_tools_status() -> FpgaToolsStatus {
 let archive = oss_cad_archive(std::env::consts::OS, std::env::consts::ARCH);
 FpgaToolsStatus {
  installed: suite_marker().and_then(|m| std::fs::read_to_string(m).ok()).map(|s| s.trim().to_string()).filter(|_| suite_tool("yosys").is_some()),
  release: OSS_CAD_RELEASE.into(),
  download_bytes: suite_part().and_then(|p| std::fs::metadata(p).ok()).map(|m| m.len()),
  archive_bytes: archive.as_ref().map(|a| a.bytes),
  can_install: archive.is_some(),
  docker: find_tool("docker").map(|p| p.display().to_string()),
 }
}

/// Downloads, checks and unpacks OSS CAD Suite into the studio's tools folder.
#[cfg(not(standalone))]
#[tauri::command]
async fn install_fpga_tools() -> Result<String, String> {
 tauri::async_runtime::spawn_blocking(|| {
  let _guard = FPGA_TOOLS_LOCK.try_lock().map_err(|_| "FPGA tools are already being installed".to_string())?;
  let archive = oss_cad_archive(std::env::consts::OS, std::env::consts::ARCH).ok_or("OSS CAD Suite is not available for this system")?;
  let dir = tools_dir().ok_or("No folder for tools")?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let part = suite_part().ok_or("No folder for tools")?;
  let _ = std::fs::remove_file(&part);
  let mut curl = std::process::Command::new("curl"); quiet(&mut curl);
  let out = curl.args(["-L", "--fail", "--silent", "--show-error", "--proto", "=https", "--max-time", "7200", "-o"]).arg(&part).arg(oss_cad_url(archive.file))
   .stdin(std::process::Stdio::null()).output().map_err(|e| format!("Download failed: {}", e))?;
  if !out.status.success() { let _ = std::fs::remove_file(&part); return Err(format!("Download failed: {}", String::from_utf8_lossy(&out.stderr).trim())); }
  if sha256_file(&part)? != archive.sha256 { let _ = std::fs::remove_file(&part); return Err("Downloaded OSS CAD Suite failed the SHA-256 check".into()); }
  // Unpack next to the final folder, then swap, so a failed unpack never leaves half a suite.
  let tmp = dir.join("oss-cad-suite.unpack");
  let _ = std::fs::remove_dir_all(&tmp);
  std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
  let mut tar = std::process::Command::new("tar"); quiet(&mut tar);
  let out = tar.arg("-xzf").arg(&part).arg("-C").arg(&tmp).stdin(std::process::Stdio::null()).output().map_err(|e| format!("Unpacking failed: {}", e))?;
  let _ = std::fs::remove_file(&part);
  if !out.status.success() { let _ = std::fs::remove_dir_all(&tmp); return Err(format!("Unpacking failed: {}", String::from_utf8_lossy(&out.stderr).trim())); }
  let inner = tmp.join("oss-cad-suite");
  if !inner.join("bin").is_dir() { let _ = std::fs::remove_dir_all(&tmp); return Err("Unpacking failed: no oss-cad-suite/bin".into()); }
  let target = suite_dir().ok_or("No folder for tools")?;
  let _ = std::fs::remove_dir_all(&target);
  std::fs::rename(&inner, &target).map_err(|e| format!("Unpacking failed: {}", e))?;
  let _ = std::fs::remove_dir_all(&tmp);
  std::fs::write(suite_marker().unwrap(), OSS_CAD_RELEASE).map_err(|e| e.to_string())?;
  let yosys = suite_tool("yosys").ok_or("Installed OSS CAD Suite has no yosys")?;
  let out = suite_command(&yosys)?.arg("-V").output().map_err(|e| e.to_string())?;
  if !out.status.success() { return Err("Installed OSS CAD Suite does not run".into()); }
  Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
 }).await.map_err(|e| e.to_string())?
}

/// The constraints file of a family (fpgaConstraints in fpga.ts).
fn constraints_file(family: &str) -> &'static str {
 match family { "zynq7" => "payalnik.xdc", "ice40" => "payalnik.pcf", "ecp5" => "payalnik.lpf", _ => "payalnik.cst" }
}
/// The files the page may send: exactly the generated design and the family's constraints.
fn check_fpga_files(files: &[(String, String)], family: &str) -> Result<(), String> {
 let names = ["payalnik_logic.v", "payalnik_top.v", constraints_file(family)];
 if files.len() != names.len() || names.iter().any(|n| files.iter().filter(|(f, _)| f == n).count() != 1) { return Err("Invalid FPGA files".into()); }
 if files.iter().any(|(_, d)| d.len() > 4_000_000) { return Err("Invalid FPGA files".into()); }
 Ok(())
}
/// The open-flow steps for a Gowin or Lattice board: (tool, arguments), run in the design folder,
/// and the bitstream they make. The same as fpgaOpenSteps in fpga.ts.
fn fpga_steps(board: &str, load: bool) -> Result<(Vec<(&'static str, Vec<String>)>, &'static str), String> {
 let t = fpga_target(board, None)?;
 let (device, family, mhz) = (t.device.as_str(), t.family, t.mhz.to_string());
 let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
 let yosys = |synth: &str| ("yosys", s(&["-q", "-l", "yosys.log", "-p", &format!("read_verilog payalnik_logic.v payalnik_top.v; {} -top payalnik_top -json payalnik.json; tee -o stat.txt stat", synth)]));
 let (mut steps, bit) = match family {
  "ice40" => (vec![yosys("synth_ice40 -dsp"),
   ("nextpnr-ice40", s(&[&format!("--{}", device), "--package", "sg48", "--json", "payalnik.json", "--pcf", "payalnik.pcf", "--asc", "payalnik.asc", "--freq", &mhz, "--report", "report.json"])),
   ("icepack", s(&["payalnik.asc", "payalnik.bin"]))], "payalnik.bin"),
  "ecp5" => (vec![yosys("synth_ecp5"),
   ("nextpnr-ecp5", s(&[&format!("--{}", device), "--package", "CABGA381", "--json", "payalnik.json", "--lpf", "payalnik.lpf", "--textcfg", "payalnik.config", "--freq", &mhz, "--report", "report.json"])),
   ("ecppack", s(&["--compress", "payalnik.config", "payalnik.bit"]))], "payalnik.bit"),
  "GW1N-9C" | "GW2A-18C" => (vec![yosys("synth_gowin"),
   ("nextpnr-himbaechel", s(&["--json", "payalnik.json", "--write", "payalnik_pnr.json", "--device", device, "--vopt", &format!("family={}", family), "--vopt", "cst=payalnik.cst", "--freq", &mhz, "--report", "report.json"])),
   ("gowin_pack", s(&["-d", family, "-o", "payalnik.fs", "payalnik_pnr.json"]))], "payalnik.fs"),
  _ => return Err("Unknown FPGA board".into()),
 };
 if load { let mut a = t.load.clone(); a.push(bit.into()); steps.push(("openFPGALoader", a)); }
 Ok((steps, bit))
}

#[cfg_attr(not(standalone), derive(serde::Serialize))]
struct FpgaBuildResult { ok: bool, step: String, log: String, report: Option<String>, report_kind: String, loaded: bool }

/// Builds the design; with `load`, writes it into the board's SRAM (lost on power-off).
/// Gowin: OSS CAD Suite. Zynq: openXC7 in Docker (chip databases kept in the tools folder),
/// then openFPGALoader from OSS CAD Suite.
#[cfg(not(standalone))]
#[tauri::command]
async fn fpga_build(board: String, files: Vec<(String, String)>, load: bool, custom: Option<FpgaCustom>) -> Result<FpgaBuildResult, String> {
 tauri::async_runtime::spawn_blocking(move || {
  let target = fpga_target(&board, custom.as_ref())?;
  let zynq = target.family == "zynq7";
  check_fpga_files(&files, target.family)?;
  let _guard = if load { Some(device_lock()?) } else { None };
  let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
  for (name, data) in &files { std::fs::write(dir.path().join(name), data).map_err(|e| e.to_string())?; }
  let mut log = String::new();
  let fail = |log: String, step: &str, report: Option<String>, kind: &str| Ok(FpgaBuildResult { ok: false, step: step.into(), log, report, report_kind: kind.into(), loaded: false });
  let (report, kind, bitstream) = if zynq {
   let docker = find_tool("docker").ok_or("Docker not found")?;
   let chipdb = tools_dir().ok_or("No folder for tools")?.join("xc7-chipdb");
   std::fs::create_dir_all(&chipdb).map_err(|e| e.to_string())?;
   let args = docker_args(&dir.path().display().to_string(), &chipdb.display().to_string(), &openxc7_script(&target.device, target.mhz));
   let mut cmd = std::process::Command::new(docker); quiet(&mut cmd);
   let out = cmd.args(&args).stdin(std::process::Stdio::null()).output().map_err(|e| format!("docker: {}", e))?;
   let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
   log.push_str(&format!("$ docker run {} (openXC7)\n{}\n", OPENXC7_IMAGE, tail(&text, 16_000)));
   let report = std::fs::read_to_string(dir.path().join("nextpnr.log")).ok();
   if !out.status.success() || !dir.path().join("payalnik.bit").is_file() { return fail(log, "openXC7", report, "log"); }
   (report, "log", "payalnik.bit")
  } else {
   let (steps, bit) = fpga_steps(&board, false)?;
   for (tool, args) in steps {
    let path = suite_tool(tool).ok_or("FPGA tools not installed")?;
    let out = suite_command(&path)?.args(&args).current_dir(dir.path()).output().map_err(|e| format!("{}: {}", tool, e))?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    log.push_str(&format!("$ {} {}\n{}\n", tool, args.join(" "), tail(&text, 12_000)));
    if !out.status.success() {
     if tool == "yosys" { if let Ok(l) = std::fs::read_to_string(dir.path().join("yosys.log")) { log.push_str(tail(&l, 8_000)); } }
     return fail(log, tool, std::fs::read_to_string(dir.path().join("report.json")).ok(), "json");
    }
   }
   if !dir.path().join(bit).is_file() { return fail(log, "nextpnr", std::fs::read_to_string(dir.path().join("report.json")).ok(), "json"); }
   (std::fs::read_to_string(dir.path().join("report.json")).ok(), "json", bit)
  };
  if load {
   let path = suite_tool("openFPGALoader").ok_or("FPGA tools not installed")?;
   let mut args = target.load.clone(); args.push(bitstream.into());
   let out = suite_command(&path)?.args(&args).current_dir(dir.path()).output().map_err(|e| format!("openFPGALoader: {}", e))?;
   log.push_str(&format!("$ openFPGALoader {}\n{}{}\n", args.join(" "), String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)));
   if !out.status.success() { return fail(log, "openFPGALoader", report, kind); }
  }
  Ok(FpgaBuildResult { ok: true, step: String::new(), log, report, report_kind: kind.into(), loaded: load })
 }).await.map_err(|e| e.to_string())?
}
/// docker run for the open Zynq flow: the design folder as /work, the chip databases kept between builds.
fn docker_args(work: &str, chipdb: &str, script: &str) -> Vec<String> {
 ["run", "--rm", "-v", &format!("{}:/work", work), "-v", &format!("{}:/work/chipdb", chipdb), "-w", "/work", OPENXC7_IMAGE, "sh", "-c", script].iter().map(|s| s.to_string()).collect()
}
fn tail(s: &str, max: usize) -> &str { if s.len() <= max { s } else { let mut i = s.len() - max; while !s.is_char_boundary(i) { i += 1; } &s[i..] } }

#[cfg(test)]
mod fpga_tools_tests {
 use super::*;
 #[test]
 fn pins_the_suite_per_system() {
  for (os, arch) in [("windows", "x86_64"), ("linux", "x86_64"), ("linux", "aarch64"), ("macos", "x86_64"), ("macos", "aarch64")] {
   let a = oss_cad_archive(os, arch).unwrap();
   assert!(a.file.starts_with("oss-cad-suite-") && a.file.ends_with("-20261025.tgz"), "{}", a.file);
   assert!(a.sha256.len() == 64 && a.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
   assert!(a.bytes > 400_000_000);
  }
  assert!(oss_cad_archive("windows", "aarch64").is_none());
  assert_eq!(oss_cad_url("x.tgz"), "https://github.com/YosysHQ/oss-cad-suite-build/releases/download/2026-10-25/x.tgz");
 }
 #[test]
 fn builds_only_the_generated_design_for_known_boards() {
  let f = |n: &str| (n.to_string(), "x".to_string());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("payalnik.cst")], "GW1N-9C").is_ok());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("payalnik.xdc")], "zynq7").is_ok());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("payalnik.pcf")], "ice40").is_ok());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("payalnik.lpf")], "ecp5").is_ok());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("payalnik.xdc")], "GW1N-9C").is_err());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v")], "GW1N-9C").is_err());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_top.v"), f("../evil.cst")], "GW1N-9C").is_err());
  assert!(check_fpga_files(&[f("payalnik_logic.v"), f("payalnik_logic.v"), f("payalnik.cst")], "GW1N-9C").is_err());
  let (steps, bit) = fpga_steps("tangnano9k", true).unwrap();
  assert_eq!(bit, "payalnik.fs");
  assert_eq!(steps.iter().map(|s| s.0).collect::<Vec<_>>(), vec!["yosys", "nextpnr-himbaechel", "gowin_pack", "openFPGALoader"]);
  assert!(steps[1].1.join(" ").contains("--device GW1NR-LV9QN88PC6/I5 --vopt family=GW1N-9C --vopt cst=payalnik.cst --freq 27 --report report.json"));
  assert_eq!(steps[3].1, vec!["-b", "tangnano9k", "payalnik.fs"]);
  assert_eq!(fpga_steps("tangnano20k", false).unwrap().0.len(), 3);
  // Lattice: the same commands as fpgaOpenSteps (fpga.test.ts checks the other side).
  let (ice, bit) = fpga_steps("icebreaker", true).unwrap();
  assert_eq!(bit, "payalnik.bin");
  assert_eq!(ice.iter().map(|s| format!("{} {}", s.0, s.1.join(" "))).collect::<Vec<_>>(), vec![
   "yosys -q -l yosys.log -p read_verilog payalnik_logic.v payalnik_top.v; synth_ice40 -dsp -top payalnik_top -json payalnik.json; tee -o stat.txt stat",
   "nextpnr-ice40 --up5k --package sg48 --json payalnik.json --pcf payalnik.pcf --asc payalnik.asc --freq 12 --report report.json",
   "icepack payalnik.asc payalnik.bin",
   "openFPGALoader -b ice40_generic payalnik.bin"]);
  let (ecp, bit) = fpga_steps("ulx3s_85f", true).unwrap();
  assert_eq!(bit, "payalnik.bit");
  assert_eq!(ecp.iter().map(|s| format!("{} {}", s.0, s.1.join(" "))).collect::<Vec<_>>(), vec![
   "yosys -q -l yosys.log -p read_verilog payalnik_logic.v payalnik_top.v; synth_ecp5 -top payalnik_top -json payalnik.json; tee -o stat.txt stat",
   "nextpnr-ecp5 --85k --package CABGA381 --json payalnik.json --lpf payalnik.lpf --textcfg payalnik.config --freq 25 --report report.json",
   "ecppack --compress payalnik.config payalnik.bit",
   "openFPGALoader -b ulx3s payalnik.bit"]);
  assert_eq!(fpga_steps("ulx3s_12f", false).unwrap().0[1].1[0], "--12k");
  assert!(fpga_steps("tangnano9k; rm", false).is_err());
  assert!(fpga_steps("pynq_z2", false).is_err());
 }
 #[test]
 fn zynq_targets_and_the_open_flow() {
  let t = fpga_target("pynq_z2", None).unwrap();
  assert_eq!((t.device.as_str(), t.family, t.mhz), ("xc7z020clg400-1", "zynq7", 125));
  assert_eq!(t.load, vec!["-b", "pynq_z2"]);
  assert_eq!(fpga_target("zybo_z7_10", None).unwrap().device, "xc7z010clg400-1");
  let c = |part: &str, mhz, cable: &str| FpgaCustom { part: part.into(), mhz, cable: cable.into() };
  let t = fpga_target("zynq_custom", Some(&c("xc7z010clg400-1", 50, "digilent_hs2"))).unwrap();
  assert_eq!(t.load, vec!["-c", "digilent_hs2", "--fpga-part", "xc7z010clg400"]);
  assert!(fpga_target("zynq_custom", None).is_err());
  assert!(fpga_target("zynq_custom", Some(&c("xc7z045ffg900-2", 50, "digilent"))).is_err());
  assert!(fpga_target("zynq_custom", Some(&c("xc7z010clg400-1", 50, "x; rm -rf"))).is_err());
  assert!(fpga_target("zynq_custom", Some(&c("xc7z010clg400-1", 0, "ft2232"))).is_err());
  let sh = openxc7_script("xc7z020clg400-1", 125);
  assert!(sh.contains("bbaexport.py --device xc7z020clg400-1 --bba chipdb/xc7z020clg400-1.bba"));
  assert!(sh.contains("synth_xilinx -flatten -abc9 -arch xc7 -top payalnik_top"));
  assert!(sh.contains("nextpnr-xilinx --chipdb chipdb/xc7z020clg400-1.bin --xdc payalnik.xdc --json payalnik.json --fasm payalnik.fasm --freq 62.5 2>&1"));
  assert_eq!(zynq_logic_mhz(50), 50.0); assert_eq!(zynq_logic_mhz(450), 56.25);
  assert!(sh.contains("xc7frames2bit --part_file /nextpnr-xilinx/xilinx/external/prjxray-db/zynq7/xc7z020clg400-1/part.yaml"));
  let a = docker_args("/tmp/x", "/t/db", "true");
  assert_eq!(a[..5], ["run", "--rm", "-v", "/tmp/x:/work", "-v"]);
  assert_eq!(a[7], "/work"); assert_eq!(a[8], OPENXC7_IMAGE);
  assert_eq!(tail("абвгд", 4), "гд");
 }
}
