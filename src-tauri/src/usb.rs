// Tauri commands for USB adapters and their drivers (logic in usb_drivers.rs; its tests build
// with `rustc --test --cfg standalone src-tauri/src/usb_drivers.rs`).

/// Lists USB-serial adapters and native USB boards. On Windows the Plug and Play list also shows
/// adapters whose driver is missing (no COM port yet); elsewhere only working ports are visible.
#[tauri::command]
async fn usb_adapters()->Result<Vec<UsbAdapter>,String>{
 tauri::async_runtime::spawn_blocking(||{
  if cfg!(windows){
   let script="Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'USB\\VID_*' } | ForEach-Object { \"$($_.Status)|$($_.Class)|$($_.InstanceId)|$($_.FriendlyName)\" }";
   let mut cmd=Command::new("powershell");
   cmd.args(["-NoProfile","-NonInteractive","-Command",script]).stdin(Stdio::null());
   // No console window flashing up from the GUI app.
   #[cfg(windows)]{use std::os::windows::process::CommandExt;cmd.creation_flags(0x0800_0000);}
   let out=cmd.output().map_err(|e|e.to_string())?;
   return Ok(parse_pnp(&String::from_utf8_lossy(&out.stdout)));
  }
  let ports=serialport::available_ports().map_err(|e|e.to_string())?;
  Ok(ports.into_iter().filter_map(|p|match p.port_type{
   serialport::SerialPortType::UsbPort(u)=>usb_chip(u.vid,u.pid).map(|c|UsbAdapter{chip:chip_name(c).into(),vid:format!("{:04X}",u.vid),pid:format!("{:04X}",u.pid),name:u.product.unwrap_or_default(),port:Some(p.port_name),driver:"ok",url:None}),
   _=>None,
  }).collect())
 }).await.map_err(|e|e.to_string())?
}

/// Opens the vendor's driver page in the system browser. Only the fixed official URLs from
/// usb_drivers.rs can be opened, never an address coming from the web view.
#[tauri::command]
fn open_driver_page(chip:String)->Result<(),String>{
 // Besides USB driver pages, only the PlatformIO installer guide may be opened (fixed URL, no input).
 let url=if chip=="PlatformIO"{PIO_INSTALL_URL}else{
  let c=[UsbChip::Ch340,UsbChip::Cp210x,UsbChip::Ftdi].into_iter().find(|c|chip_name(*c)==chip).ok_or("Unknown USB chip")?;
  driver_url(c).ok_or("No driver needed")?
 };
 let status=if cfg!(windows){Command::new("rundll32").args(["url.dll,FileProtocolHandler",url]).status()}
  else if cfg!(target_os="macos"){Command::new("open").arg(url).status()}
  else {Command::new("xdg-open").arg(url).status()};
 status.map_err(|e|e.to_string()).and_then(|s|if s.success(){Ok(())}else{Err("Could not open the browser".into())})
}
