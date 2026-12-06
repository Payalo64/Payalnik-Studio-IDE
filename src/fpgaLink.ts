import type {Block,Project} from './core';
import {LINK_MIN_GAP,isLinkKind,validateLinkBlocks} from './link';

/**
 * ESP32 + FPGA hybrid: the FPGA joins the boards' UART link (link.ts) as one more board. The same
 * «ЗВ'ЯЗОК» blocks and frames — A5 5A · network · channel · float32 LE · CRC-8 — so an ESP32 (or any
 * board with a UART link) sends numbers to the FPGA's fast logic and reads its results, while it
 * keeps Wi-Fi, the web panel and the screen.
 *
 * On the FPGA a number is a 32-bit integer: a received value loses its fraction (towards zero, as
 * a C cast) and saturates at ±2³¹; a sent one becomes the nearest float32 (as (float)n in C).
 * Wiring: ESP32 TX → FPGA link RX pin, FPGA link TX pin → ESP32 RX, common ground, 3.3 V levels.
 */
export const FPGA_LINK_PINS=['link_rx','link_tx'] as const;
export type FpgaLinkPin=typeof FPGA_LINK_PINS[number];

/** The link settings an FPGA design uses, or undefined when it has no link blocks. */
export function fpgaLinkConfig(p:Project):{network:number;baud:number}|undefined{
 if(!p.blocks.some(b=>isLinkKind(b.kind)))return undefined;
 const cfg=validateLinkBlocks(p);
 if(!cfg||cfg.transport!=='uart'||!cfg.uart)throw Error('FPGA link needs the UART transport');
 return {network:cfg.network,baud:cfg.uart.baud};
}

const d32=(n:number)=>"32'd"+n;
/**
 * Verilog of the link for payalnik_logic (ports link_rx, link_tx): the engine's declarations,
 * wires and clocked part, and `block` for a link block's wires (emitted in the scheme's order).
 */
export function fpgaLinkVerilog(p:Project,arg:(b:Block,port:string)=>string,ident:(id:string)=>string):{decl:string[];comb:string[];seq:string[];block:(b:Block)=>string[]}{
 const cfg=fpgaLinkConfig(p);
 if(!cfg)return {decl:[],comb:[],seq:[],block:()=>[]};
 const links=p.blocks.filter(b=>isLinkKind(b.kind));
 const channels=[...new Set(links.filter(b=>b.kind!=='linkSend').map(b=>b.number!))].sort((a,b)=>a-b);
 const senders=links.filter(b=>b.kind==='linkSend');
 const net="8'd"+cfg.network;
 const decl=[
  '  // Link: UART 8N1 at '+cfg.baud+' baud, network '+cfg.network+'; frames A5 5A · network · channel · float32 LE · CRC-8.',
  '  localparam integer LK_BAUD = '+cfg.baud+';',
  '  localparam integer LK_DIV = (CLK_HZ + LK_BAUD / 2) / LK_BAUD > 2 ? (CLK_HZ + LK_BAUD / 2) / LK_BAUD : 2;',
  "  function [7:0] lk_crc(input [7:0] c, input [7:0] d); integer i; reg [7:0] x; begin x = c ^ d; for (i = 0; i < 8; i = i + 1) x = x[7] ? ((x << 1) ^ 8'h07) : (x << 1); lk_crc = x; end endfunction",
  '  // float32 → integer: towards zero, saturating (as a C cast).',
  '  function signed [31:0] lk_f2i(input [31:0] f); reg [31:0] m, a; begin',
  "    if (f[30:23] < 8'd127) lk_f2i = 32'sd0;",
  "    else if (f[30:23] >= 8'd158) lk_f2i = f[31] ? 32'sh80000000 : 32'sh7FFFFFFF;",
  "    else begin m = {9'd1, f[22:0]}; a = f[30:23] >= 8'd150 ? m << (f[30:23] - 8'd150) : m >> (8'd150 - f[30:23]); lk_f2i = f[31] ? -$signed(a) : $signed(a); end",
  '  end endfunction',
  '  // integer → float32: the nearest value, ties to even (as (float)n in C).',
  '  function [31:0] lk_i2f(input signed [31:0] n); reg [31:0] a, w; reg [24:0] r; reg [7:0] e; integer i, p; begin',
  "    if (n == 32'sd0) lk_i2f = 32'd0;",
  '    else begin',
  '      a = n[31] ? -n : n; p = 0;',
  '      for (i = 0; i < 32; i = i + 1) if (a[i]) p = i;',
  '      w = a << (31 - p);',
  "      r = {1'b0, w[31:8]} + (w[7] && (|w[6:0] || w[8]));",
  "      e = p + 127;",
  "      if (r[24]) begin r = r >> 1; e = e + 8'd1; end",
  '      lk_i2f = {n[31], e, r[22:0]};',
  '    end',
  '  end endfunction',
  "  reg [1:0] lk_sy = 2'b11;",
  "  reg [15:0] lk_rc = 16'd0; reg [3:0] lk_rb = 4'd0; reg lk_rbusy = 1'b0; reg [7:0] lk_rsh = 8'd0; reg lk_rdone = 1'b0; reg [7:0] lk_rbyte = 8'd0;",
  "  reg [3:0] lk_fn = 4'd0; reg [7:0] lk_fnet = 8'd0; reg [7:0] lk_fch = 8'd0; reg [7:0] lk_fcrc = 8'd0; reg [31:0] lk_fv = 32'd0;",
  "  reg lk_ok = 1'b0; reg [7:0] lk_och = 8'd0; reg signed [31:0] lk_oval = 32'sd0; reg signed [31:0] lk_fi = 32'sd0;",
  ...channels.map(ch=>"  reg signed [31:0] lrv_"+ch+" = 32'sd0; reg [31:0] lrt_"+ch+" = 32'd0; reg lrs_"+ch+" = 1'b0;"),
  ...(senders.length?[
   "  reg lk_tbusy = 1'b0; reg [3:0] lk_ti = 4'd0; reg [3:0] lk_tbit = 4'd0; reg [15:0] lk_tc = 16'd0; reg [7:0] lk_tch = 8'd0; reg signed [31:0] lk_tval = 32'sd0; reg lk_txr = 1'b1;",
   "  reg [31:0] lk_tf = 32'd0; reg [7:0] lk_tcrc = 8'd0;",
   ...senders.map(b=>"  reg ls_s_"+ident(b.id)+" = 1'b0; reg signed [31:0] ls_b_"+ident(b.id)+" = 32'sd0; reg [31:0] ls_t_"+ident(b.id)+" = 32'd0;")]:[]),
 ];
 const block=(b:Block):string[]=>{
  const id=ident(b.id),ch=b.number!;
  if(b.kind==='linkRecv')return ['  wire signed [31:0] v_'+id+' = lrv_'+ch+';'];
  if(b.kind==='linkAlive')return ['  wire v_'+id+' = lrs_'+ch+' && (ms - lrt_'+ch+') < '+d32(b.interval!)+';'];
  // Sends on a change (at most every LINK_MIN_GAP ms) and repeats every period, as the boards do.
  const v=arg(b,'a');
  return ['  wire ls_w_'+id+' = !ls_s_'+id+' || ('+v+' != ls_b_'+id+' && (ms - ls_t_'+id+') >= '+d32(LINK_MIN_GAP)+') || (ms - ls_t_'+id+') >= '+d32(b.interval!)+';'];
 };
 const comb:string[]=[];
 if(senders.length)comb.push(
  "  wire [7:0] lk_tb = lk_ti == 4'd0 ? 8'hA5 : lk_ti == 4'd1 ? 8'h5A : lk_ti == 4'd2 ? "+net+" : lk_ti == 4'd3 ? lk_tch : lk_ti == 4'd4 ? lk_tf[7:0] : lk_ti == 4'd5 ? lk_tf[15:8] : lk_ti == 4'd6 ? lk_tf[23:16] : lk_ti == 4'd7 ? lk_tf[31:24] : lk_tcrc;",
  '  assign link_tx = lk_txr;');
 else comb.push("  assign link_tx = 1'b1;");
 const seq=[
  '    // Link receiver: start bit found on the falling edge, every bit sampled in its middle.',
  '    lk_sy <= {lk_sy[0], link_rx};',
  "    lk_rdone <= 1'b0;",
  "    if (!lk_rbusy) begin if (!lk_sy[1]) begin lk_rbusy <= 1'b1; lk_rc <= LK_DIV / 2; lk_rb <= 4'd0; end end",
  "    else if (lk_rc != 16'd0) lk_rc <= lk_rc - 16'd1;",
  '    else begin',
  '      lk_rc <= LK_DIV - 1;',
  "      if (lk_rb == 4'd0) begin if (lk_sy[1]) lk_rbusy <= 1'b0; lk_rb <= 4'd1; end",
  "      else if (lk_rb != 4'd9) begin lk_rsh <= {lk_sy[1], lk_rsh[7:1]}; lk_rb <= lk_rb + 4'd1; end",
  "      else begin lk_rbusy <= 1'b0; if (lk_sy[1]) begin lk_rdone <= 1'b1; lk_rbyte <= lk_rsh; end end",
  '    end',
  '    // The conversion is registered (the value is complete a byte before the CRC), off the critical path.',
  '    lk_fi <= lk_f2i(lk_fv);',
  '    // Frames: the same rules as the boards (link.ts parseLinkStream).',
  "    lk_ok <= 1'b0;",
  '    if (lk_rdone) begin',
  "      if (lk_fn == 4'd0) begin if (lk_rbyte == 8'hA5) lk_fn <= 4'd1; end",
  "      else if (lk_fn == 4'd1) lk_fn <= lk_rbyte == 8'h5A ? 4'd2 : lk_rbyte == 8'hA5 ? 4'd1 : 4'd0;",
  '      else begin',
  "        lk_fn <= lk_fn == 4'd8 ? 4'd0 : lk_fn + 4'd1;",
  "        if (lk_fn != 4'd8) lk_fcrc <= lk_crc(lk_fn == 4'd2 ? 8'd0 : lk_fcrc, lk_rbyte);",
  "        if (lk_fn == 4'd2) lk_fnet <= lk_rbyte;",
  "        if (lk_fn == 4'd3) lk_fch <= lk_rbyte;",
  "        if (lk_fn >= 4'd4 && lk_fn <= 4'd7) lk_fv <= {lk_rbyte, lk_fv[31:8]};",
  "        if (lk_fn == 4'd8 && lk_fnet == "+net+" && lk_fcrc == lk_rbyte && lk_fv[30:23] != 8'hFF) begin lk_ok <= 1'b1; lk_och <= lk_fch; lk_oval <= lk_fi; end",
  '      end',
  '    end',
  ...channels.map(ch=>"    if (lk_ok && lk_och == 8'd"+ch+") begin lrv_"+ch+" <= lk_oval; lrt_"+ch+" <= ms; lrs_"+ch+" <= 1'b1; end"),
 ];
 if(senders.length)seq.push(
  '    // Link transmitter: one frame at a time, the first sender that is due. The float and the CRC are',
  '    // registered in two steps after the value is taken; they are first needed 40 bit times later.',
  '    lk_tf <= lk_i2f(lk_tval);',
  "    lk_tcrc <= lk_crc(lk_crc(lk_crc(lk_crc(lk_crc(lk_crc(8'd0, "+net+"), lk_tch), lk_tf[7:0]), lk_tf[15:8]), lk_tf[23:16]), lk_tf[31:24]);",
  '    if (!lk_tbusy) begin',
  ...senders.map((b,i)=>{const id=ident(b.id),v=arg(b,'a');
   return '      '+(i?'else ':'')+'if (ls_w_'+id+") begin lk_tbusy <= 1'b1; lk_ti <= 4'd0; lk_tbit <= 4'd0; lk_tc <= 16'd0; lk_tch <= 8'd"+b.number+'; lk_tval <= '+v+"; ls_s_"+id+" <= 1'b1; ls_b_"+id+' <= '+v+'; ls_t_'+id+' <= ms; end';}),
  '    end',
  "    else if (lk_tc != 16'd0) lk_tc <= lk_tc - 16'd1;",
  '    else begin',
  '      lk_tc <= LK_DIV - 1;',
  "      if (lk_tbit == 4'd0) begin lk_txr <= 1'b0; lk_tbit <= 4'd1; end",
  "      else if (lk_tbit <= 4'd8) begin lk_txr <= lk_tb[lk_tbit - 4'd1]; lk_tbit <= lk_tbit + 4'd1; end",
  "      else if (lk_tbit == 4'd9) begin lk_txr <= 1'b1; lk_tbit <= 4'd10; end",
  "      else if (lk_ti == 4'd8) lk_tbusy <= 1'b0;",
  "      else begin lk_ti <= lk_ti + 4'd1; lk_txr <= 1'b0; lk_tbit <= 4'd1; end",
  '    end');
 return {decl,comb,seq,block};
}
