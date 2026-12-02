use std::io::Write as _;
// Live debugging session: one serial port stays open between calls (reopening would reset an
// Arduino through DTR every time). The web view sends small protocol frames and polls received
// bytes; framing and CRC are handled in src/debugProtocol.ts.
static DEBUG_PORT: Mutex<Option<Box<dyn serialport::SerialPort>>> = Mutex::new(None);
const DEBUG_FRAME_MAX: usize = 64;

fn debug_port()->std::sync::MutexGuard<'static,Option<Box<dyn serialport::SerialPort>>>{DEBUG_PORT.lock().unwrap_or_else(|p|p.into_inner())}

#[tauri::command]
async fn debug_open(port:String,baud:u32,reset:bool)->Result<(),String>{
 tauri::async_runtime::spawn_blocking(move||{
  if !matches!(baud,9600|19200|38400|57600|115200|230400|250000|460800|921600){return Err("Unsupported baud".into());}
  if !serialport::available_ports().map_err(|e|e.to_string())?.iter().any(|p|p.port_name==port){return Err("Serial port unavailable".into());}
  let mut slot=debug_port();
  *slot=None;
  let mut device=serialport::new(port,baud).timeout(Duration::from_millis(20)).open().map_err(|e|e.to_string())?;
  // ESP32 boards wire RTS to EN and DTR to GPIO0: keep both released so the board runs normally.
  // Arduino boards reset on the DTR edge, which is what `reset` asks for (a fresh start).
  if !reset {let _=device.write_request_to_send(false);let _=device.write_data_terminal_ready(false);}
  *slot=Some(device);
  Ok(())
 }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
fn debug_write(frame:Vec<u8>)->Result<(),String>{
 if frame.is_empty()||frame.len()>DEBUG_FRAME_MAX||frame[0]!=0xA5 {return Err("Invalid debug frame".into());}
 let mut slot=debug_port();
 let device=slot.as_mut().ok_or("Debug session is not open")?;
 device.write_all(&frame).map_err(|e|e.to_string())
}

/// Bytes received since the last call (raw IPC buffer, not a JSON array).
#[tauri::command]
fn debug_read()->Result<tauri::ipc::Response,String>{
 let mut slot=debug_port();
 let device=slot.as_mut().ok_or("Debug session is not open")?;
 let waiting=device.bytes_to_read().map_err(|e|e.to_string())? as usize;
 let mut bytes=vec![0u8;waiting.min(65536)];
 if !bytes.is_empty(){
  match device.read(&mut bytes){Ok(n)=>bytes.truncate(n),Err(e) if e.kind()==std::io::ErrorKind::TimedOut=>bytes.clear(),Err(e)=>return Err(e.to_string())}
 }
 Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn debug_close(){*debug_port()=None;}
