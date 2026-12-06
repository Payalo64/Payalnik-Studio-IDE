import {isFastKind} from './fastBlocks';
import type {Kind} from './core';
import {isSensor} from './sensors';
import {isPeripheral} from './peripherals';
import {isSignal} from './signalBlocks';
import {isStateful} from './statefulBlocks';
import {isExtra,extraBlocks} from './extraBlocks';
import {isLinkKind} from './link';
import {isModbusKind} from './modbus';

/** Palette groups, in display order. */
export const PALETTE_GROUPS=['Входи й виходи','Логіка','Числа й математика','Таймери й регулятори','Пам\'ять і стан','Обробка сигналів','Датчики','Модулі','Зв\'язок','Швидкі (FPGA)','Екран'] as const;
export type PaletteGroup=typeof PALETTE_GROUPS[number];
export function paletteGroup(k:Kind):PaletteGroup{
 if(['input','output','adc','pwm'].includes(k))return 'Входи й виходи';
 if(isFastKind(k))return 'Швидкі (FPGA)';
 if(['constant','not','and','or','xor'].includes(k))return 'Логіка';
 if(['number','add','subtract','multiply','greater'].includes(k))return 'Числа й математика';
 if(['timer','counter','counterUD','pid'].includes(k))return 'Таймери й регулятори';
 if(['uiBool','uiNumber'].includes(k))return 'Екран';
 if(isLinkKind(k)||isModbusKind(k))return 'Зв\'язок';
 if(isSensor(k)||k==='sensorOk')return 'Датчики';
 if(isPeripheral(k))return 'Модулі';
 if(isSignal(k))return 'Обробка сигналів';
 if(isStateful(k))return 'Пам\'ять і стан';
 if(isExtra(k))return extraBlocks[k].output==='bool'&&extraBlocks[k].input==='bool'?'Логіка':'Числа й математика';
 return 'Числа й математика';
}
