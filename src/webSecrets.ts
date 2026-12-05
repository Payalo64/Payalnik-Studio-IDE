import type {WebSecrets} from './webPanel';

/**
 * Device secrets (Wi-Fi network, access-point and panel passwords, the BLE passkey) live only in this computer's
 * settings, never in the project file, so sharing a project never shares them. They are compiled
 * into the firmware at build time.
 */
const KEY='payalnik.webSecrets';
export const emptySecrets=():WebSecrets=>({wifiSsid:'',wifiPassword:'',apPassword:'',viewPassword:'',controlPassword:'',otaPassword:'',blePasskey:''});
export function loadWebSecrets():WebSecrets{
 try{const v=JSON.parse(localStorage.getItem(KEY)??'null');if(v&&typeof v==='object')return {...emptySecrets(),...Object.fromEntries(Object.entries(v).filter(([k,x])=>k in emptySecrets()&&typeof x==='string'))};}catch{/* storage may be unavailable */}
 return emptySecrets();
}
export function saveWebSecrets(s:WebSecrets){try{localStorage.setItem(KEY,JSON.stringify(s));}catch{/* storage may be unavailable */}}
