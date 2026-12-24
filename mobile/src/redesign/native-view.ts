import type {ComponentType} from 'react';
import type {ViewProps} from 'react-native';
import {requireNativeViewManager} from 'expo-modules-core';
type Expo={getViewConfig?:(module:string,view?:string)=>unknown};
/** One of our own native views, or null in an app build that doesn't have it yet. Asking for a missing one is a red error screen. */
export function nativeView<P>(name:string,module='LynxrStudio'):ComponentType<P>|null{
 try{return (globalThis as {expo?:Expo}).expo?.getViewConfig?.(module,name)?requireNativeViewManager<P>(module,name):null;}catch{return null;}
}
