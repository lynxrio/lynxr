import {useBlocks} from '../blocks/blocks';
import {useState,type ReactNode,type ComponentRef,type Ref} from 'react';
import {Image,Pressable,StyleSheet,TextInput,View,type TextInputProps} from 'react-native';
import {Back,Button,ErrorText,Field,Icon,Press,Screen,Text,Wordmark,color,styles,useShades} from '../ui';
import {LynxrGuy} from '../preview/LynxrGuy';
import {adapt} from '../adapt';
import {desktop} from '../theme';
// Second name for the shared components, kept so home, inbox and onboarding draw from one source.
export const palette={bg:desktop.bg,text:desktop.text,ink:desktop.text,muted:desktop.muted,field:desktop.flat,chip:desktop.surface2,gum:desktop.gum,error:desktop.bad};
export const flowStyles=StyleSheet.create({
 title:styles.h1,body:styles.body,note:styles.dim,card:styles.card,
 row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},
});
export function FlowScreen({page,title,detail,children,footer,avatar,onProfile,onBack,own=false,onRefresh,refreshing}:{/** What a creating page is called, up in the blocks. */page?:string;onRefresh?:()=>void;refreshing?:boolean;title:string;detail?:string;children:ReactNode;footer?:ReactNode;avatar?:string|null;onProfile?:()=>void;onBack?:()=>void;own?:boolean}){
 return <Screen title={page} onRefresh={onRefresh} refreshing={refreshing} contentStyle={{gap:24}} header={<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:22,minHeight:52}}>
   {onBack?<Back label="Back" onPress={onBack}/>:<Wordmark/>}
   {onProfile&&<Press accessibilityRole="button" accessibilityLabel="Open profile" onPress={onProfile} style={{width:44,height:44,borderRadius:22,backgroundColor:color.softInk,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>{avatar?<Image accessibilityLabel="Your profile photo" source={{uri:avatar}} style={{width:44,height:44}}/>:<Icon name="person.fill" fallback="○" size={19}/>}</Press>}
  </View>} footer={footer?<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:8,gap:8}}>{footer}</View>:undefined}>
  <View style={{gap:6}}><Text own={own} accessibilityRole="header" style={styles.h1}>{title}</Text>{detail&&<Text style={styles.dim}>{detail}</Text>}</View>
  {children}
 </Screen>;
}
export function FlowText({children,quiet=false,own=false}:{children:ReactNode;quiet?:boolean;own?:boolean}){return <Text own={own} style={quiet?styles.dim:styles.body}>{children}</Text>;}
export const FlowError=ErrorText;
export const FlowButton=Button;
export function FlowField({label,...props}:TextInputProps&{label:string;ref?:Ref<ComponentRef<typeof TextInput>>}){return <View style={{gap:7}}><Text style={styles.kicker}>{label}</Text><Field accessibilityLabel={label} {...props}/></View>;}
/** Picked is ink with a check, so it never depends on colour alone. */
export function Choice({label,selected,onPress,disabled=false,own}:{label:string;selected:boolean;onPress:()=>void;disabled?:boolean;own?:boolean}){
 const blocks=!!useBlocks();
 return <Press accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked:selected,disabled}} disabled={disabled} onPress={onPress} style={{minHeight:46,paddingHorizontal:18,paddingVertical:11,borderRadius:blocks?0:23,borderWidth:blocks?3:0,borderColor:color.ink,flexDirection:'row',alignItems:'center',gap:7,backgroundColor:selected?color.fill:blocks?color.bg:color.softInk,opacity:disabled&&!selected?0.45:1}}>{selected&&<Icon name="checkmark" fallback="✓" size={13} tint={color.onFill}/>}<Text own={own} style={[styles.body,{fontWeight:'500',color:selected?color.onFill:color.ink}]}>{label}</Text></Press>;
}
export function CreationButton({onPress}:{onPress:()=>void}){return <Button label="Create a video" onPress={onPress}/>;}
/** Agreement wording stays exactly as written. */
export function Agree({children,label,value,onChange,disabled,tint=color.text2}:{children:ReactNode;label:string;value:boolean;onChange:(v:boolean)=>void;disabled?:boolean;tint?:string}){
 const here=useShades();
 return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked:value,disabled}} disabled={disabled} onPress={()=>onChange(!value)} style={{minHeight:44,flexDirection:'row',gap:12,alignItems:'flex-start',paddingVertical:6}}>
  <View style={{width:24,height:24,borderRadius:useBlocks()?0:8,marginTop:-1,alignItems:'center',justifyContent:'center',backgroundColor:value?here.fill:here.softInk,borderWidth:1.5,borderColor:value?here.fill:adapt('rgba(20,20,18,.45)','rgba(255,253,251,.5)')}}>{value&&<Icon name="checkmark" fallback="✓" size={12} tint={here.onFill}/>}</View>
  <Text own style={[styles.dim,{flex:1,color:tint}]}>{children}</Text>
 </Pressable>;
}
/** Extra detail, one tap away. */
export function More({label,children,tint=color.text2}:{label:string;children:ReactNode;tint?:string}){
 const [open,setOpen]=useState(false);
 return <View style={{gap:10}}><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:6}}><Text style={[styles.dim,{color:tint,fontWeight:'600'}]}>{label}</Text><Icon name={open?'chevron.up':'chevron.down'} fallback="⌄" size={11} tint={tint===color.text2?color.dim:tint}/></Pressable>{open&&children}</View>;
}
export {LynxrGuy};
