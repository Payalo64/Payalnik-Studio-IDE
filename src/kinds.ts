import type {Kind} from './core';
import {isSensor} from './sensors';
import {isSignal} from './signalBlocks';
import {isStateful} from './statefulBlocks';
import {isExtra} from './extraBlocks';
import {isVarKind} from './variables';
import {isPeripheral} from './peripherals';
import {isLinkKind} from './link';
import {isModbusKind} from './modbus';
import {isMacroKind} from './macros';
import {isModuleKind} from './customModules';
import {isFastKind} from './fastBlocks';

const base=['input','output','constant','not','and','or','xor','adc','number','add','subtract','multiply','greater','pwm','timer','counter','uiBool','uiNumber','pid','counterUD','i2cRead','i2cPort','i2cText','sensorOk'];
/** Every block kind the generator understands; used to validate files and clipboard data. */
export const isKind=(k:unknown):k is Kind=>typeof k==='string'&&(base.includes(k)||isSensor(k)||isSignal(k)||isStateful(k)||isExtra(k)||isVarKind(k)||isPeripheral(k)||isLinkKind(k)||isModbusKind(k)||isMacroKind(k)||isModuleKind(k)||isFastKind(k));
