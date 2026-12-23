import type {ComponentType} from 'react';
import type {ViewProps} from 'react-native';
import {requireNativeViewManager,requireOptionalNativeModule} from 'expo-modules-core';
type Expo={getViewConfig?:(module:string,view?:string)=>unknown};
/** One of our own native views, or null in an app build that doesn't have it yet. Asking for a missing one is a red error screen. */
export function nativeView<P>(name:string,module='LynxrStudio'):ComponentType<P>|null{
 try{return (globalThis as {expo?:Expo}).expo?.getViewConfig?.(module,name)?requireNativeViewManager<P>(module,name):null;}catch{return null;}
}
type GlassProps=ViewProps&{glassEffectStyle:'clear'|'regular';colorScheme:'dark'|'light';tintColor?:string};
/** Apple's liquid glass, from iOS 26. It waits until it can be seen: iOS never draws glass that was made while it was still faded out. Null where there is none. */
export const LiquidGlass:ComponentType<GlassProps>|null=requireOptionalNativeModule<{isGlassEffectAPIAvailable?:boolean}>('ExpoGlassEffect')?.isGlassEffectAPIAvailable?nativeView<GlassProps>('GlassView','ExpoGlassEffect'):null;
