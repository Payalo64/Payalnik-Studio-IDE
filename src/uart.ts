/**
 * Serial ports for the link between boards and Modbus RTU: which UART a pin pair maps to on boards
 * with fixed UART pins, and the C++ that opens it on every board family (ESP32 Serial1 on any pins,
 * RP2040/RP2350 UART0/UART1, ATmega2560 Serial1–3, software serial on other AVR boards and ESP8266).
 */
export type UartFormat='8N1'|'8E1'|'8O1'|'8N2';
export const UART_FORMATS:UartFormat[]=['8N1','8E1','8O1','8N2'];

/** Hardware UART a pin pair maps to on the RP2040/RP2350 (Serial1 = UART0, Serial2 = UART1). */
export function rpUart(tx:number,rx:number):1|2|null{
 if([0,12,16,28].includes(tx)&&[1,13,17,29].includes(rx))return 1;
 if([4,8,20,24].includes(tx)&&[5,9,21,25].includes(rx))return 2;
 return null;
}
/** ATmega2560 hardware serial port for a pin pair (TX, RX). */
export function megaUart(tx:number,rx:number):1|2|3|null{
 return tx===18&&rx===19?1:tx===16&&rx===17?2:tx===14&&rx===15?3:null;
}

/**
 * Defines <prefix>_UART (the stream) and <prefix>_BEGIN() for the pins. Software serial ports only
 * support 8N1 (checked on the board).
 */
export function uartCpp(prefix:string,v:string,tx:number,rx:number,baud:number,format:UartFormat='8N1'){
 const cfg='SERIAL_'+format,rp=rpUart(tx,rx)??1,mega=megaUart(tx,rx)??1;
 return {
  includes:['#if !defined(ARDUINO_ARCH_ESP32) && !defined(ARDUINO_ARCH_RP2040) && !defined(__AVR_ATmega2560__)','#include <SoftwareSerial.h>','#endif'],
  globals:[
   '#if defined(ARDUINO_ARCH_ESP32)',
   '#define '+prefix+'_UART Serial1',
   '#define '+prefix+'_BEGIN() Serial1.begin('+baud+', '+cfg+', '+rx+', '+tx+')',
   '#elif defined(ARDUINO_ARCH_RP2040)',
   '#define '+prefix+'_UART Serial'+rp,
   '#define '+prefix+'_BEGIN() do { Serial'+rp+'.setTX('+tx+'); Serial'+rp+'.setRX('+rx+'); Serial'+rp+'.begin('+baud+', '+cfg+'); } while (0)',
   '#elif defined(__AVR_ATmega2560__)',
   '#define '+prefix+'_UART Serial'+mega,
   '#define '+prefix+'_BEGIN() Serial'+mega+'.begin('+baud+', '+cfg+')',
   '#else',
   'static SoftwareSerial '+v+'('+rx+', '+tx+');',
   '#define '+prefix+'_UART '+v,
   '#define '+prefix+'_BEGIN() '+v+'.begin('+baud+')',
   '#endif'],
 };
}
