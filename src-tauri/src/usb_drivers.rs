/// USB-to-serial adapters and native USB boards: which chip, whether Windows needs a driver,
/// and the vendor's official driver page. Pure logic; the Tauri commands live in usb.rs.
#[derive(Clone,Copy,PartialEq,Debug)]
enum UsbChip { Ch340, Cp210x, Ftdi, Arduino, Espressif, Rp2040 }
fn usb_chip(vid:u16,pid:u16)->Option<UsbChip>{
 match (vid,pid){
  (0x1A86,0x7523)|(0x1A86,0x5523)|(0x1A86,0x7522)|(0x1A86,0x55D4)|(0x1A86,0x55D3)=>Some(UsbChip::Ch340),
  (0x10C4,0xEA60)|(0x10C4,0xEA70)|(0x10C4,0xEA71)=>Some(UsbChip::Cp210x),
  (0x0403,0x6001)|(0x0403,0x6010)|(0x0403,0x6014)|(0x0403,0x6015)=>Some(UsbChip::Ftdi),
  (0x2341,_)|(0x2A03,_)=>Some(UsbChip::Arduino),
  (0x303A,_)=>Some(UsbChip::Espressif),
  (0x2E8A,_)=>Some(UsbChip::Rp2040),
  _=>None,
 }
}
fn chip_name(c:UsbChip)->&'static str{
 match c{UsbChip::Ch340=>"CH340/CH341/CH9102",UsbChip::Cp210x=>"CP210x",UsbChip::Ftdi=>"FTDI FT232/FT231X",UsbChip::Arduino=>"Arduino (ATmega16U2)",UsbChip::Espressif=>"ESP32 native USB",UsbChip::Rp2040=>"RP2040/RP2350 native USB"}
}
/// Official vendor driver pages; boards with native USB CDC need no driver on Windows 10/11.
fn driver_url(c:UsbChip)->Option<&'static str>{
 match c{
  UsbChip::Ch340=>Some("https://www.wch-ic.com/downloads/CH341SER_EXE.html"),
  UsbChip::Cp210x=>Some("https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers"),
  UsbChip::Ftdi=>Some("https://ftdichip.com/drivers/vcp-drivers/"),
  _=>None,
 }
}
// `standalone`: the unit tests can be built with plain rustc (no serde), see CONTRIBUTING notes in usb.rs.
#[cfg_attr(not(standalone),derive(serde::Serialize))]
#[derive(Clone,PartialEq,Debug)]
struct UsbAdapter{chip:String,vid:String,pid:String,name:String,port:Option<String>,driver:&'static str,url:Option<&'static str>}

fn hex4(s:&str)->Option<u16>{u16::from_str_radix(s.get(0..4)?,16).ok()}
/// Parses lines «Status|Class|InstanceId|FriendlyName» printed by Get-PnpDevice (see usb.rs).
/// A known chip that is not «OK» in class «Ports» has no working driver.
fn parse_pnp(text:&str)->Vec<UsbAdapter>{
 let mut out:Vec<UsbAdapter>=Vec::new();
 for line in text.lines(){
  let f:Vec<&str>=line.trim().splitn(4,'|').collect();
  if f.len()<4{continue;}
  let id=f[2].to_ascii_uppercase();
  let (Some(v),Some(p))=(id.find("VID_").and_then(|i|hex4(&id[i+4..])),id.find("PID_").and_then(|i|hex4(&id[i+4..]))) else {continue};
  let Some(chip)=usb_chip(v,p) else {continue};
  // Composite devices list one interface per entry (…&MI_00): keep the serial one, or the first.
  if id.contains("&MI_")&&!f[1].eq_ignore_ascii_case("Ports"){continue;}
  let ok=f[0].eq_ignore_ascii_case("OK")&&f[1].eq_ignore_ascii_case("Ports");
  let port=f[3].rfind("(COM").and_then(|i|f[3][i+1..].split(')').next()).map(|s|s.to_string());
  let needs=driver_url(chip).is_some();
  let a=UsbAdapter{chip:chip_name(chip).into(),vid:format!("{:04X}",v),pid:format!("{:04X}",p),name:f[3].trim().into(),port,driver:if ok{"ok"}else if needs{"missing"}else{"error"},url:if ok{None}else{driver_url(chip)}};
  if !out.contains(&a){out.push(a);}
 }
 out
}

#[cfg(test)]
mod usb_driver_tests{
 use super::*;
 #[test]
 fn knows_common_chips(){
  assert_eq!(usb_chip(0x1A86,0x7523),Some(UsbChip::Ch340));
  assert_eq!(usb_chip(0x10C4,0xEA60),Some(UsbChip::Cp210x));
  assert_eq!(usb_chip(0x303A,0x1001),Some(UsbChip::Espressif));
  assert_eq!(usb_chip(0x046D,0xC52B),None);
  assert!(driver_url(UsbChip::Ch340).unwrap().starts_with("https://www.wch-ic.com/"));
  assert_eq!(driver_url(UsbChip::Rp2040),None);
 }
 #[test]
 fn finds_missing_and_working_drivers(){
  let text="OK|Ports|USB\\VID_10C4&PID_EA60\\0001|Silicon Labs CP210x USB to UART Bridge (COM7)\r\n\
Error|Other devices|USB\\VID_1A86&PID_7523\\5&1A2B|USB2.0-Serial\r\n\
OK|USB|USB\\VID_046D&PID_C52B\\6&2|USB Receiver\r\n\
OK|Ports|USB\\VID_303A&PID_1001&MI_00\\6&3|USB Serial Device (COM12)\r\n\
OK|USB|USB\\VID_303A&PID_1001&MI_02\\6&4|USB JTAG/serial debug unit\r\n\
garbage line\n";
  let a=parse_pnp(text);
  assert_eq!(a.len(),3);
  assert_eq!((a[0].chip.as_str(),a[0].driver,a[0].port.as_deref(),a[0].url),("CP210x","ok",Some("COM7"),None));
  assert_eq!((a[1].chip.as_str(),a[1].driver,a[1].port.as_deref()),("CH340/CH341/CH9102","missing",None));
  assert_eq!(a[1].url,Some("https://www.wch-ic.com/downloads/CH341SER_EXE.html"));
  assert_eq!((a[2].chip.as_str(),a[2].driver,a[2].port.as_deref()),("ESP32 native USB","ok",Some("COM12")));
 }
}
