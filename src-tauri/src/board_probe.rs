// Which board is on a serial port: «Визначити плату».
//
// Read-only. Nothing is written to the board's flash or EEPROM; the probe only talks to the
// bootloader that every board already has, then restarts the board's program:
// - USB IDs first (no contact with the board): Arduino Uno/Mega with an ATmega16U2, RP2040/RP2350,
//   Espressif native USB.
// - Espressif ROM bootloader: reset into download mode with DTR/RTS (as esptool does), SYNC, then
//   GET_SECURITY_INFO (chip id on S2 and newer) or the chip magic register at 0x40001000.
//   Afterwards a reset through EN starts the program again.
// - AVR: STK500v1 (Optiboot, Uno/Nano at 115200, old Nano bootloader at 57600) and STK500v2
//   (Mega 2560): sync and read the signature, then leave the bootloader.

/// What the probe found.
#[cfg_attr(not(standalone), derive(serde::Serialize))]
#[derive(Clone, Debug, PartialEq)]
struct BoardGuess {
 /// Chip or board family as people know it: «ESP32-S3», «ATmega328P», «RP2040/RP2350».
 chip: String,
 /// Studio board ids that match, most likely first.
 boards: Vec<String>,
 /// How it was found: "usb" (USB ids only) or "bootloader".
 method: String,
 /// Extra facts for the person: bootloader speed, signature, USB ids.
 detail: String,
}
fn guess(chip: &str, boards: &[&str], method: &str, detail: String) -> BoardGuess {
 BoardGuess { chip: chip.into(), boards: boards.iter().map(|b| b.to_string()).collect(), method: method.into(), detail }
}

/// Boards recognisable from their USB ids alone.
fn guess_from_usb(vid: u16, pid: u16) -> Option<BoardGuess> {
 let ids = format!("USB {:04X}:{:04X}", vid, pid);
 Some(match (vid, pid) {
  (0x2341 | 0x2A03, 0x0043 | 0x0001 | 0x0243 | 0x0069) => guess("ATmega328P", &["uno"], "usb", ids),
  (0x2341 | 0x2A03, 0x0010 | 0x0042 | 0x0242) => guess("ATmega2560", &["megaatmega2560"], "usb", ids),
  (0x2E8A, 0x000F) => guess("RP2350", &["rpipico2w"], "usb", ids),
  (0x2E8A, _) => guess("RP2040/RP2350", &["rpipico", "rpipico2w"], "usb", ids),
  _ => return None,
 })
}

// ---------- Port access (a trait, so the protocols are tested against a fake board) ----------

trait ProbePort {
 fn set_baud(&mut self, baud: u32) -> Result<(), String>;
 fn set_dtr(&mut self, on: bool) -> Result<(), String>;
 fn set_rts(&mut self, on: bool) -> Result<(), String>;
 fn write_all(&mut self, data: &[u8]) -> Result<(), String>;
 /// Reads what arrives within `ms`; an empty result means silence.
 fn read_for(&mut self, ms: u64) -> Result<Vec<u8>, String>;
 fn clear(&mut self) -> Result<(), String>;
 fn sleep(&mut self, ms: u64);
}

// ---------- Espressif ROM bootloader ----------

fn slip(packet: &[u8]) -> Vec<u8> {
 let mut out = vec![0xC0];
 for &b in packet { match b { 0xC0 => out.extend([0xDB, 0xDC]), 0xDB => out.extend([0xDB, 0xDD]), _ => out.push(b) } }
 out.push(0xC0);
 out
}
/// Splits a byte stream into SLIP frames (unescaped); bytes outside frames are skipped.
fn unslip(stream: &[u8]) -> Vec<Vec<u8>> {
 let mut frames = Vec::new();
 let mut cur: Option<Vec<u8>> = None;
 let mut esc = false;
 for &b in stream {
  match (&mut cur, b) {
   (None, 0xC0) => cur = Some(Vec::new()),
   (None, _) => {}
   (Some(f), 0xC0) => { if f.is_empty() { continue; } frames.push(std::mem::take(f)); cur = None; }
   (Some(f), 0xDB) if !esc => { esc = true; let _ = f; }
   (Some(f), _) => { if esc { f.push(match b { 0xDC => 0xC0, 0xDD => 0xDB, x => x }); esc = false; } else { f.push(b); } }
  }
 }
 frames
}
fn esp_command(op: u8, data: &[u8]) -> Vec<u8> {
 let mut p = vec![0x00, op];
 p.extend((data.len() as u16).to_le_bytes());
 p.extend(0u32.to_le_bytes());
 p.extend(data);
 slip(&p)
}
const ESP_SYNC: u8 = 0x08;
const ESP_READ_REG: u8 = 0x0A;
const ESP_SECURITY_INFO: u8 = 0x14;
/// A response to `op`: (value, data). Data holds the payload followed by status bytes.
fn esp_response(frames: &[Vec<u8>], op: u8) -> Option<(u32, Vec<u8>)> {
 frames.iter().rev().find(|f| f.len() >= 8 && f[0] == 0x01 && f[1] == op).map(|f| (u32::from_le_bytes([f[4], f[5], f[6], f[7]]), f[8..].to_vec()))
}
/// Chip from GET_SECURITY_INFO's chip id (ESP32-S3, C3 and newer report it).
fn esp_chip_by_id(id: u32) -> Option<(&'static str, &'static [&'static str])> {
 Some(match id {
  2 => ("ESP32-S2", &[]),
  5 => ("ESP32-C3", &["esp32-c3-devkitm-1", "esp32-c3-supermini"]),
  9 => ("ESP32-S3", &["esp32-s3-devkitc-1"]),
  12 => ("ESP32-C2", &[]),
  13 => ("ESP32-C6", &["esp32-c6-devkitc-1"]),
  16 => ("ESP32-H2", &[]),
  18 => ("ESP32-P4", &[]),
  23 => ("ESP32-C5", &[]),
  _ => return None,
 })
}
/// Chip from the magic word at 0x40001000 (older ROMs without a chip id).
fn esp_chip_by_magic(magic: u32) -> Option<(&'static str, &'static [&'static str])> {
 const ESP32: &[&str] = &["esp32dev", "lcdwiki-e32r28t", "lcdwiki-e32r35t", "lcdwiki-e32r40t", "lcdwiki-e32r24p", "lcdwiki-e32r28t-1", "lcdwiki-e32r32p"];
 Some(match magic {
  0xFFF0_C101 => ("ESP8266", &["nodemcuv2", "d1_mini", "esp01_1m"]),
  0x00F0_1D83 => ("ESP32", ESP32),
  0x0000_07C6 => ("ESP32-S2", &[]),
  0x0000_0009 => ("ESP32-S3", &["esp32-s3-devkitc-1"]),
  0x6921_506F | 0x1B31_506F | 0x4881_606F | 0x4361_606F => ("ESP32-C3", &["esp32-c3-devkitm-1", "esp32-c3-supermini"]),
  0x2CE0_806F => ("ESP32-C6", &["esp32-c6-devkitc-1"]),
  0x6F51_306F | 0x7C41_A06F => ("ESP32-C2", &[]),
  0xD7B7_3E80 => ("ESP32-H2", &[]),
  _ => return None,
 })
}
/// Puts an ESP into the ROM bootloader. `usb_jtag`: native USB-Serial/JTAG (303A:1001) needs
/// a different DTR/RTS dance than the classic two-transistor auto-reset circuit.
fn esp_enter_bootloader(port: &mut dyn ProbePort, usb_jtag: bool) -> Result<(), String> {
 if usb_jtag {
  port.set_rts(false)?; port.set_dtr(false)?; port.sleep(100);
  port.set_dtr(true)?; port.set_rts(false)?; port.sleep(100);
  port.set_rts(true)?; port.set_dtr(false)?; port.set_rts(true)?; port.sleep(100);
  port.set_dtr(false)?; port.set_rts(false)?;
 } else {
  port.set_dtr(false)?; port.set_rts(true)?; port.sleep(100);
  port.set_dtr(true)?; port.set_rts(false)?; port.sleep(50);
  port.set_dtr(false)?;
 }
 Ok(())
}
/// Restarts the program: EN low for 100 ms (IO0 released).
fn esp_run(port: &mut dyn ProbePort) -> Result<(), String> {
 port.set_dtr(false)?; port.set_rts(true)?; port.sleep(100); port.set_rts(false)?; Ok(())
}
fn esp_probe(port: &mut dyn ProbePort, usb_jtag: bool) -> Result<Option<BoardGuess>, String> {
 port.set_baud(115_200)?;
 esp_enter_bootloader(port, usb_jtag)?;
 port.clear()?;
 let mut sync = vec![0x07, 0x07, 0x12, 0x20];
 sync.extend([0x55; 32]);
 let mut synced = false;
 for _ in 0..6 {
  port.write_all(&esp_command(ESP_SYNC, &sync))?;
  let got = port.read_for(150)?;
  if esp_response(&unslip(&got), ESP_SYNC).is_some() { synced = true; break; }
 }
 if !synced { esp_run(port)?; return Ok(None); }
 // The ROM answers SYNC up to eight times; let those replies drain before the next command.
 port.sleep(50); port.read_for(50)?;
 let mut found = None;
 port.write_all(&esp_command(ESP_SECURITY_INFO, &[]))?;
 if let Some((_, data)) = esp_response(&unslip(&port.read_for(200)?), ESP_SECURITY_INFO) {
  // flags(4) crypt_cnt(1) key_purposes(7) chip_id(4) eco(4) + status; a failed command is short.
  if data.len() >= 20 + 2 && data[20] == 0 {
   let id = u32::from_le_bytes([data[12], data[13], data[14], data[15]]);
   found = esp_chip_by_id(id).map(|(c, b)| guess(c, b, "bootloader", format!("ROM chip id {}", id)));
  }
 }
 if found.is_none() {
  port.write_all(&esp_command(ESP_READ_REG, &0x4000_1000u32.to_le_bytes()))?;
  if let Some((magic, data)) = esp_response(&unslip(&port.read_for(200)?), ESP_READ_REG) {
   if data.first() == Some(&0) {
    found = Some(esp_chip_by_magic(magic).map(|(c, b)| guess(c, b, "bootloader", format!("magic 0x{:08X}", magic)))
     .unwrap_or_else(|| guess("Espressif", &[], "bootloader", format!("unknown magic 0x{:08X}", magic))));
   }
  }
 }
 esp_run(port)?;
 Ok(found.or_else(|| Some(guess("Espressif", &[], "bootloader", "ROM answered SYNC".into()))))
}

// ---------- AVR bootloaders ----------

fn avr_chip(sig: [u8; 3]) -> Option<(&'static str, &'static [&'static str])> {
 Some(match sig {
  [0x1E, 0x95, 0x0F] => ("ATmega328P", &["uno", "nanoatmega328new", "nanoatmega328", "lgt8f328p"]),
  [0x1E, 0x95, 0x14] => ("ATmega328", &["uno", "nanoatmega328"]),
  [0x1E, 0x95, 0x16] => ("ATmega328PB", &[]),
  [0x1E, 0x94, 0x06] | [0x1E, 0x94, 0x0B] => ("ATmega168", &["nanoatmega168"]),
  [0x1E, 0x98, 0x01] => ("ATmega2560", &["megaatmega2560"]),
  [0x1E, 0x97, 0x03] => ("ATmega1280", &[]),
  [0x1E, 0x95, 0x87] => ("ATmega32U4", &[]),
  _ => return None,
 })
}
/// Resets an AVR board through DTR (the auto-reset capacitor), as avrdude's «arduino» programmer.
fn avr_reset(port: &mut dyn ProbePort) -> Result<(), String> {
 port.set_dtr(false)?; port.set_rts(false)?; port.sleep(250);
 port.set_dtr(true)?; port.set_rts(true)?; port.sleep(50);
 port.clear()
}
/// STK500v1 (Optiboot and the old ATmegaBOOT): GET_SYNC, READ_SIGN, LEAVE_PROGMODE.
fn stk500v1_probe(port: &mut dyn ProbePort, baud: u32) -> Result<Option<BoardGuess>, String> {
 port.set_baud(baud)?;
 avr_reset(port)?;
 let mut synced = false;
 for _ in 0..8 {
  port.write_all(&[0x30, 0x20])?;
  let got = port.read_for(120)?;
  if got.windows(2).any(|w| w == [0x14, 0x10]) { synced = true; break; }
 }
 if !synced { return Ok(None); }
 port.clear()?;
 port.write_all(&[0x75, 0x20])?;
 let got = port.read_for(200)?;
 port.write_all(&[0x51, 0x20])?; // leave: Optiboot restarts the program at once
 let _ = port.read_for(50);
 let Some(i) = got.windows(5).position(|w| w[0] == 0x14 && w[4] == 0x10) else { return Ok(None) };
 let sig = [got[i + 1], got[i + 2], got[i + 3]];
 let detail = format!("STK500v1 {} baud, signature {:02X}{:02X}{:02X}", baud, sig[0], sig[1], sig[2]);
 Ok(Some(match avr_chip(sig) {
  // The old Nano bootloader runs at 57600; Uno and new Nano at 115200.
  Some(("ATmega328P", _)) if baud == 57_600 => guess("ATmega328P", &["nanoatmega328", "lgt8f328p"], "bootloader", detail),
  Some(("ATmega328P", _)) => guess("ATmega328P", &["uno", "nanoatmega328new"], "bootloader", detail),
  Some((c, b)) => guess(c, b, "bootloader", detail),
  None => guess("AVR", &[], "bootloader", detail),
 }))
}
fn stk500v2_message(seq: u8, body: &[u8]) -> Vec<u8> {
 let mut m = vec![0x1B, seq, (body.len() >> 8) as u8, body.len() as u8, 0x0E];
 m.extend(body);
 let sum = m.iter().fold(0u8, |a, b| a ^ b);
 m.push(sum);
 m
}
/// Body of the first valid STK500v2 message with the given sequence number.
fn stk500v2_body(stream: &[u8], seq: u8) -> Option<Vec<u8>> {
 for i in 0..stream.len() {
  if stream[i] != 0x1B || i + 5 > stream.len() || stream[i + 1] != seq || stream[i + 4] != 0x0E { continue; }
  let len = ((stream[i + 2] as usize) << 8) | stream[i + 3] as usize;
  let end = i + 5 + len;
  if end >= stream.len() { continue; }
  if stream[i..=end].iter().fold(0u8, |a, b| a ^ b) == 0 { return Some(stream[i + 5..end].to_vec()); }
 }
 None
}
/// STK500v2 (Mega 2560 «wiring» bootloader): SIGN_ON, READ_SIGNATURE_ISP ×3, LEAVE_PROGMODE.
fn stk500v2_probe(port: &mut dyn ProbePort) -> Result<Option<BoardGuess>, String> {
 port.set_baud(115_200)?;
 avr_reset(port)?;
 let mut seq = 1u8;
 let mut signed_on = false;
 for _ in 0..4 {
  port.write_all(&stk500v2_message(seq, &[0x01]))?;
  if let Some(b) = stk500v2_body(&port.read_for(150)?, seq) { if b.len() >= 2 && b[0] == 0x01 && b[1] == 0x00 { signed_on = true; break; } }
  seq = seq.wrapping_add(1);
 }
 if !signed_on { return Ok(None); }
 let mut sig = [0u8; 3];
 for (n, s) in sig.iter_mut().enumerate() {
  seq = seq.wrapping_add(1);
  port.write_all(&stk500v2_message(seq, &[0x1B, 0x04, 0x30, 0x00, n as u8, 0x00]))?;
  match stk500v2_body(&port.read_for(150)?, seq) { Some(b) if b.len() >= 3 && b[0] == 0x1B && b[1] == 0x00 => *s = b[2], _ => return Ok(None) }
 }
 seq = seq.wrapping_add(1);
 port.write_all(&stk500v2_message(seq, &[0x11, 0x01, 0x01]))?;
 let _ = port.read_for(50);
 let detail = format!("STK500v2 115200 baud, signature {:02X}{:02X}{:02X}", sig[0], sig[1], sig[2]);
 Ok(Some(match avr_chip(sig) { Some((c, b)) => guess(c, b, "bootloader", detail), None => guess("AVR", &[], "bootloader", detail) }))
}

/// Tries the bootloaders in turn: Espressif first (the most common boards here), then AVR.
fn probe_port(port: &mut dyn ProbePort, usb: Option<(u16, u16)>) -> Result<Option<BoardGuess>, String> {
 if let Some((vid, pid)) = usb {
  if let Some(g) = guess_from_usb(vid, pid) { return Ok(Some(g)); }
  if vid == 0x303A { return esp_probe(port, pid == 0x1001); }
 }
 if let Some(g) = esp_probe(port, false)? { return Ok(Some(g)); }
 if let Some(g) = stk500v1_probe(port, 115_200)? { return Ok(Some(g)); }
 if let Some(g) = stk500v2_probe(port)? { return Ok(Some(g)); }
 stk500v1_probe(port, 57_600)
}

#[cfg(not(standalone))]
struct SerialProbePort(Box<dyn serialport::SerialPort>);
#[cfg(not(standalone))]
impl ProbePort for SerialProbePort {
 fn set_baud(&mut self, baud: u32) -> Result<(), String> { self.0.set_baud_rate(baud).map_err(|e| e.to_string()) }
 fn set_dtr(&mut self, on: bool) -> Result<(), String> { self.0.write_data_terminal_ready(on).map_err(|e| e.to_string()) }
 fn set_rts(&mut self, on: bool) -> Result<(), String> { self.0.write_request_to_send(on).map_err(|e| e.to_string()) }
 fn write_all(&mut self, data: &[u8]) -> Result<(), String> { std::io::Write::write_all(&mut self.0, data).map_err(|e| e.to_string()) }
 fn read_for(&mut self, ms: u64) -> Result<Vec<u8>, String> {
  let end = std::time::Instant::now() + std::time::Duration::from_millis(ms);
  let mut out = Vec::new();
  let mut buf = [0u8; 256];
  while std::time::Instant::now() < end && out.len() < 4096 {
   match std::io::Read::read(&mut self.0, &mut buf) {
    Ok(n) => out.extend_from_slice(&buf[..n]),
    Err(e) if e.kind() == std::io::ErrorKind::TimedOut => {}
    Err(e) => return Err(e.to_string()),
   }
  }
  Ok(out)
 }
 fn clear(&mut self) -> Result<(), String> { self.0.clear(serialport::ClearBuffer::Input).map_err(|e| e.to_string()) }
 fn sleep(&mut self, ms: u64) { std::thread::sleep(std::time::Duration::from_millis(ms)) }
}

/// Serial ports with their USB ids and what the ids alone tell (no contact with the board).
#[cfg_attr(not(standalone), derive(serde::Serialize))]
#[derive(Clone, Debug, PartialEq)]
struct PortInfo { name: String, vid: Option<String>, pid: Option<String>, product: Option<String>, guess: Option<BoardGuess> }

#[cfg(not(standalone))]
#[tauri::command]
async fn port_details() -> Result<Vec<PortInfo>, String> {
 tauri::async_runtime::spawn_blocking(|| {
  let ports = serialport::available_ports().map_err(|e| e.to_string())?;
  Ok(ports.into_iter().map(|p| match p.port_type {
   serialport::SerialPortType::UsbPort(u) => PortInfo { name: p.port_name, vid: Some(format!("{:04X}", u.vid)), pid: Some(format!("{:04X}", u.pid)), product: u.product, guess: guess_from_usb(u.vid, u.pid) },
   _ => PortInfo { name: p.port_name, vid: None, pid: None, product: None, guess: None },
  }).collect())
 }).await.map_err(|e| e.to_string())?
}

/// «Визначити плату»: asks the board's bootloader. The board restarts its program twice or three
/// times; nothing is written to it.
#[cfg(not(standalone))]
#[tauri::command]
async fn identify_board(port: String) -> Result<Option<BoardGuess>, String> {
 tauri::async_runtime::spawn_blocking(move || {
  let _guard = device_lock()?;
  let info = serialport::available_ports().map_err(|e| e.to_string())?.into_iter().find(|p| p.port_name == port).ok_or("Selected serial port unavailable")?;
  let usb = match info.port_type { serialport::SerialPortType::UsbPort(u) => Some((u.vid, u.pid)), _ => None };
  if let Some((vid, pid)) = usb { if let Some(g) = guess_from_usb(vid, pid) { return Ok(Some(g)); } }
  let serial = serialport::new(&port, 115_200).timeout(std::time::Duration::from_millis(20)).open().map_err(|e| format!("Could not open the port: {}", e))?;
  let mut p = SerialProbePort(serial);
  probe_port(&mut p, usb)
 }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod board_probe_tests {
 use super::*;
 /// A fake board: answers whatever its `reply` function returns for each write, at the right baud.
 struct FakeBoard { baud: u32, pending: Vec<u8>, writes: Vec<Vec<u8>>, reply: Box<dyn FnMut(u32, &[u8]) -> Vec<u8>> }
 impl FakeBoard { fn new(reply: impl FnMut(u32, &[u8]) -> Vec<u8> + 'static) -> Self { FakeBoard { baud: 0, pending: vec![], writes: vec![], reply: Box::new(reply) } } }
 impl ProbePort for FakeBoard {
  fn set_baud(&mut self, baud: u32) -> Result<(), String> { self.baud = baud; Ok(()) }
  fn set_dtr(&mut self, _: bool) -> Result<(), String> { Ok(()) }
  fn set_rts(&mut self, _: bool) -> Result<(), String> { Ok(()) }
  fn write_all(&mut self, data: &[u8]) -> Result<(), String> { self.writes.push(data.to_vec()); let r = (self.reply)(self.baud, data); self.pending.extend(r); Ok(()) }
  fn read_for(&mut self, _: u64) -> Result<Vec<u8>, String> { Ok(std::mem::take(&mut self.pending)) }
  fn clear(&mut self) -> Result<(), String> { self.pending.clear(); Ok(()) }
  fn sleep(&mut self, _: u64) {}
 }
 /// An ESP ROM: answers SYNC, and either GET_SECURITY_INFO (chip id) or READ_REG (magic).
 fn esp_rom(chip_id: Option<u32>, magic: u32) -> FakeBoard {
  FakeBoard::new(move |baud, data| {
   if baud != 115_200 { return vec![]; }
   let frames = unslip(data);
   let Some(f) = frames.first() else { return vec![] };
   if f.len() < 8 || f[0] != 0 { return vec![]; }
   let resp = |op: u8, value: u32, payload: Vec<u8>| { let mut r = vec![0x01, op]; r.extend((payload.len() as u16).to_le_bytes()); r.extend(value.to_le_bytes()); r.extend(payload); slip(&r) };
   match f[1] {
    ESP_SYNC => (0..8).flat_map(|_| resp(ESP_SYNC, 0, vec![0, 0, 0, 0])).collect(),
    ESP_SECURITY_INFO => match chip_id {
     Some(id) => { let mut p = vec![0u8; 12]; p.extend(id.to_le_bytes()); p.extend([0u8; 4]); p.extend([0, 0, 0, 0]); resp(ESP_SECURITY_INFO, 0, p) }
     None => resp(ESP_SECURITY_INFO, 0, vec![1, 5]),
    },
    ESP_READ_REG => { let addr = u32::from_le_bytes([f[8], f[9], f[10], f[11]]); if addr == 0x4000_1000 { resp(ESP_READ_REG, magic, vec![0, 0]) } else { resp(ESP_READ_REG, 0, vec![1, 5]) } }
    _ => vec![],
   }
  })
 }
 /// An Optiboot board at `at` baud with a signature.
 fn optiboot(at: u32, sig: [u8; 3]) -> FakeBoard {
  FakeBoard::new(move |baud, data| {
   if baud != at { return vec![]; }
   match data { [0x30, 0x20] => vec![0x14, 0x10], [0x75, 0x20] => vec![0x14, sig[0], sig[1], sig[2], 0x10], [0x51, 0x20] => vec![0x14, 0x10], _ => vec![] }
  })
 }
 fn wiring_2560() -> FakeBoard {
  FakeBoard::new(|baud, data| {
   if baud != 115_200 || data.len() < 6 || data[0] != 0x1B { return vec![]; }
   let seq = data[1];
   let body = &data[5..data.len() - 1];
   match body[0] {
    0x01 => { let mut b = vec![0x01, 0x00, 8]; b.extend(b"AVRISP_2"); stk500v2_message(seq, &b) }
    0x1B => stk500v2_message(seq, &[0x1B, 0x00, [0x1E, 0x98, 0x01][body[4] as usize], 0x00]),
    0x11 => stk500v2_message(seq, &[0x11, 0x00]),
    _ => vec![],
   }
  })
 }

 #[test]
 fn slip_round_trips() {
  let data = vec![0x01, 0xC0, 0xDB, 0x00, 0xC0];
  assert_eq!(slip(&data), vec![0xC0, 0x01, 0xDB, 0xDC, 0xDB, 0xDD, 0x00, 0xDB, 0xDC, 0xC0]);
  let mut stream = vec![0x55, 0x00];
  stream.extend(slip(&data)); stream.extend(slip(&[7]));
  assert_eq!(unslip(&stream), vec![data, vec![7]]);
 }
 #[test]
 fn recognises_boards_from_usb_ids() {
  assert_eq!(guess_from_usb(0x2341, 0x0043).unwrap().boards, vec!["uno"]);
  assert_eq!(guess_from_usb(0x2A03, 0x0042).unwrap().chip, "ATmega2560");
  assert_eq!(guess_from_usb(0x2E8A, 0x000A).unwrap().boards, vec!["rpipico", "rpipico2w"]);
  assert!(guess_from_usb(0x1A86, 0x7523).is_none());
  assert!(guess_from_usb(0x303A, 0x1001).is_none());
 }
 #[test]
 fn finds_esp_chips_by_chip_id_or_magic() {
  let mut s3 = esp_rom(Some(9), 0);
  let g = probe_port(&mut s3, Some((0x303A, 0x1001))).unwrap().unwrap();
  assert_eq!((g.chip.as_str(), g.boards[0].as_str()), ("ESP32-S3", "esp32-s3-devkitc-1"));
  let mut c6 = esp_rom(Some(13), 0);
  assert_eq!(probe_port(&mut c6, Some((0x1A86, 0x55D4))).unwrap().unwrap().chip, "ESP32-C6");
  let mut esp32 = esp_rom(None, 0x00F0_1D83);
  let g = probe_port(&mut esp32, Some((0x10C4, 0xEA60))).unwrap().unwrap();
  assert_eq!((g.chip.as_str(), g.boards[0].as_str(), g.detail.as_str()), ("ESP32", "esp32dev", "magic 0x00F01D83"));
  let mut esp8266 = esp_rom(None, 0xFFF0_C101);
  assert_eq!(probe_port(&mut esp8266, None).unwrap().unwrap().boards, vec!["nodemcuv2", "d1_mini", "esp01_1m"]);
  let mut odd = esp_rom(None, 0x1234_5678);
  assert_eq!(probe_port(&mut odd, None).unwrap().unwrap().chip, "Espressif");
 }
 #[test]
 fn finds_avr_boards_by_bootloader() {
  let mut uno = optiboot(115_200, [0x1E, 0x95, 0x0F]);
  let g = probe_port(&mut uno, Some((0x1A86, 0x7523))).unwrap().unwrap();
  assert_eq!(g.boards, vec!["uno", "nanoatmega328new"]);
  assert!(g.detail.contains("115200") && g.detail.contains("1E950F"));
  assert_eq!(uno.writes.last().unwrap(), &vec![0x51, 0x20], "leaves the bootloader");
  let mut old_nano = optiboot(57_600, [0x1E, 0x95, 0x0F]);
  assert_eq!(probe_port(&mut old_nano, None).unwrap().unwrap().boards[0], "nanoatmega328");
  let mut nano168 = optiboot(57_600, [0x1E, 0x94, 0x06]);
  assert_eq!(probe_port(&mut nano168, None).unwrap().unwrap().boards, vec!["nanoatmega168"]);
  let mut mega = wiring_2560();
  let g = probe_port(&mut mega, Some((0x1A86, 0x7523))).unwrap().unwrap();
  assert_eq!((g.chip.as_str(), g.boards[0].as_str()), ("ATmega2560", "megaatmega2560"));
 }
 #[test]
 fn reports_nothing_for_a_silent_port_and_writes_no_flash() {
  let mut silent = FakeBoard::new(|_, _| vec![]);
  assert_eq!(probe_port(&mut silent, None).unwrap(), None);
  // Only probe commands go out: ESP SYNC/READ_REG/SECURITY_INFO, STK GET_SYNC/READ_SIGN/LEAVE,
  // STK500v2 SIGN_ON/READ_SIGNATURE/LEAVE — never a write or erase command.
  for w in &silent.writes {
   if w[0] == 0xC0 { assert!([ESP_SYNC, ESP_READ_REG, ESP_SECURITY_INFO].contains(&unslip(w)[0][1])); }
   else if w[0] == 0x1B { assert!([0x01, 0x1B, 0x11].contains(&w[5])); }
   else { assert!([0x30, 0x75, 0x51].contains(&w[0])); }
  }
 }
 #[test]
 fn stk500v2_frames_carry_a_checksum() {
  let m = stk500v2_message(3, &[0x01]);
  assert_eq!(m, vec![0x1B, 3, 0, 1, 0x0E, 0x01, 0x1B ^ 3 ^ 1 ^ 0x0E ^ 0x01]);
  assert_eq!(stk500v2_body(&m, 3), Some(vec![0x01]));
  let mut bad = m.clone(); *bad.last_mut().unwrap() ^= 1;
  assert_eq!(stk500v2_body(&bad, 3), None);
  assert_eq!(stk500v2_body(&m, 4), None);
 }
}
