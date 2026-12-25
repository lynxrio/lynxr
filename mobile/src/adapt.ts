/** One color for light and one for dark. Only iOS can hold both in a single color and swap them itself (adapt.ios.ts); anywhere else it is the light one. */
export function adapt(light:string,_dark:string):string{return light;}
