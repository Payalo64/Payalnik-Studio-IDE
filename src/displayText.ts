/** Formatting shared by the generated text-display code and the simulator/stand preview. */
export type ScreenText={row:number;col:number;width:number;text:string;decimals:number;color?:string};
export const TEXT_MAX_ABS=1e9;
/** prefix + number (fixed decimals), padded with spaces or cut to `width` characters. */
export function displayText(t:ScreenText,value:number):string{
 const v=Number.isNaN(value)?'nan':Math.abs(value)>=TEXT_MAX_ABS?(value>0?'OVF':'-OVF'):value.toFixed(t.decimals);
 return (t.text+v).padEnd(t.width,' ').slice(0,t.width);
}
export const isAsciiText=(s:string)=>/^[\x20-\x7e]*$/.test(s);
/** C++ that formats one text field into `line` like displayText. */
export function displayTextCpp(t:ScreenText,arg:string):string{
 return [
  '    char v[24]; const double x = '+arg+';',
  '    if (isnan(x)) strcpy(v, "nan"); else if (fabs(x) >= 1e9) strcpy(v, x > 0 ? "OVF" : "-OVF"); else dtostrf(x, 1, '+t.decimals+', v);',
  '    char t[64]; strcpy(t, '+JSON.stringify(t.text)+'); strncat(t, v, sizeof t - strlen(t) - 1);',
  '    char line['+(t.width+1)+']; snprintf(line, sizeof line, "%-'+t.width+'.'+t.width+'s", t);',
 ].join('\n');
}
