/** «arduino-cli Version: 1.5.1 Commit: … Date: …» → «1.5.1»; other tools keep their text. */
export const shortVersion=(v:string)=>/\bv?(\d+\.\d+(?:\.\d+)?)\b/.exec(v)?.[1]??v;
/** «arduino-cli core list» → installed version by package id (esp32:esp32 → 3.2.1). */
export function installedCores(list:string):Record<string,string>{
 const out:Record<string,string>={};
 for(const line of list.split('\n')){const [id,version]=line.trim().split(/\s+/);if(id&&version&&/^[\w.-]+:[\w.-]+$/.test(id)&&/^\d/.test(version))out[id]=version;}
 return out;
}
