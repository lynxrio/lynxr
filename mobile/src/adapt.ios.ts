import {DynamicColorIOS} from 'react-native';
/** Follows the phone: iOS swaps the two itself, at once and everywhere, with nothing drawn again. It is a color, not text, so never put it inside a string. */
export function adapt(light:string,dark:string):string{return DynamicColorIOS({light,dark}) as unknown as string;}
