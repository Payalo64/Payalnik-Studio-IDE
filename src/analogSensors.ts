export type AnalogCalibration={rawMin:number;rawMax:number;valueMin:number;valueMax:number};
export function validateCalibration(c:AnalogCalibration){
 if(![c.rawMin,c.rawMax,c.valueMin,c.valueMax].every(Number.isFinite)||c.rawMin<0||c.rawMax>4095||c.rawMin>=c.rawMax)throw Error('Invalid analog calibration');
}
export function convertAnalog(raw:number,c:AnalogCalibration){
 validateCalibration(c);
 if(!Number.isFinite(raw))throw Error('Invalid ADC sample');
 const fraction=Math.max(0,Math.min(1,(raw-c.rawMin)/(c.rawMax-c.rawMin)));
 return (1-fraction)*c.valueMin+fraction*c.valueMax;
}
export const analogPresets={
 percent:{rawMin:0,rawMax:4095,valueMin:0,valueMax:100},
 invertedPercent:{rawMin:0,rawMax:4095,valueMin:100,valueMax:0}
} satisfies Record<string,AnalogCalibration>;
