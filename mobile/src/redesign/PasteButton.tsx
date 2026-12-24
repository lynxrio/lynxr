import {useState} from 'react';
import {View} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {Slab,useBlocks} from '../blocks/blocks';
import {haptic} from '../haptics';
import {noVideo} from '../pasted';
import {desktop} from '../theme';
import {Button,ErrorText,Text,styles} from '../ui';
/** What the block around it is filled with, so Apple's button sits in it like its face. */
const pink='#c42f73';
/**
 * One tap takes what they copied. On iPhone it is Apple's own paste button in our colours: the only kind that doesn't make iOS ask "allow
 * paste?" every time. Nothing is read before the tap. `take` returns false when there was nothing it could use.
 */
export function PasteButton({take,hint,said=hint,missed:none=noVideo,disabled=false}:{take:(text:string)=>boolean;hint?:string;/** The same for a screen reader, where nothing is written above the button. */said?:string;/** What to say when there was nothing to use. */missed?:string;disabled?:boolean}){
 const [missed,setMissed]=useState(false),blocks=!!useBlocks();
 const got=(text:string)=>{if(disabled)return;const ok=take(text);setMissed(!ok);haptic(ok?'success':'tap');};
 return <View style={{gap:10}}>
  {missed?<ErrorText message={none}/>:!!hint&&<Text style={styles.dim}>{hint}</Text>}
  {Clipboard.isPasteButtonAvailable
   ?<View pointerEvents={disabled?'none':'auto'} style={{opacity:disabled?0.4:1,...(blocks?{height:73,paddingTop:6,paddingHorizontal:6}:{})}}>{blocks&&<Slab kind="primary"/>}<Clipboard.ClipboardPasteButton accessibilityHint={said} acceptedContentTypes={[Clipboard.ContentType.URL,Clipboard.ContentType.PLAIN_TEXT,Clipboard.ContentType.IMAGE]}
     backgroundColor={blocks?pink:desktop.action} foregroundColor={desktop.onAction} cornerStyle={blocks?'fixed':'capsule'} displayMode="iconAndLabel" onPress={d=>got(d.type==='text'?d.text:'')} style={{height:58,width:'100%'}}/></View>
   :<Button label="Paste" disabled={disabled} onPress={()=>void Clipboard.getStringAsync().then(got,()=>got(''))}/>}
 </View>;
}
