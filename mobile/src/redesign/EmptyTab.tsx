import {useEffect,type ReactNode} from 'react';
import {Pressable,View} from 'react-native';
import {desktop} from '../theme';
import {Icon,Text,styles} from '../ui';
import {emptyTab} from './empty';
/** Nothing here yet: one line and the one thing to press. The lynxr in the corner does the rest. */
export function EmptyTab({title,children}:{title:string;children:ReactNode}){
 useEffect(()=>emptyTab(title),[title]);
 return <View style={{gap:28,paddingTop:64}}><Text accessibilityLiveRegion="polite" style={[styles.h2,{textAlign:'center'}]}>{title}</Text>{children}</View>;
}
/** Nothing here yet: the same + as on the streak card, where the first one will go. */
export function EmptyTile({empty,label,hint,onPress}:{/** What is missing, for the lynxr in the corner and for a screen reader. */empty:string;label:string;hint:string;onPress:()=>void}){
 useEffect(()=>emptyTab(empty),[empty]);
 return <PlusTile label={label} hint={`${empty}. ${hint}`} onPress={onPress}/>;
}
/** The plain + tile. Everywhere the same, in creative mode too (owner, 2026-12-24). */
export function PlusTile({label,hint,onPress,width=80,ratio=0.7,busy=false,disabled=busy}:{label:string;hint?:string;onPress:()=>void;width?:number;ratio?:number;busy?:boolean;disabled?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{busy,disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>({width,aspectRatio:ratio,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:desktop.surface2,opacity:pressed||busy?0.55:1})}><Icon name="plus" fallback="+" size={width>120?28:20}/></Pressable>;
}
