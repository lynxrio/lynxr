import {useState} from 'react';
import {View} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {haptic} from '../haptics';
import {noVideo} from '../pasted';
import {desktop} from '../theme';
import {Button,ErrorText,Text,styles} from '../ui';
/**
 * One tap takes what they copied. On iPhone it is Apple's own paste button in our colours: the only kind that doesn't make iOS ask "allow
 * paste?" every time. Nothing is read before the tap. `take` returns false when there was nothing it could use.
 */
export function PasteButton({take,hint,disabled=false}:{take:(text:string)=>boolean;hint?:string;disabled?:boolean}){
 const [missed,setMissed]=useState(false);
 const got=(text:string)=>{if(disabled)return;const ok=take(text);setMissed(!ok);haptic(ok?'success':'tap');};
 return <View style={{gap:10}}>
  {missed?<ErrorText message={noVideo}/>:!!hint&&<Text style={styles.dim}>{hint}</Text>}
  {Clipboard.isPasteButtonAvailable
   ?<View pointerEvents={disabled?'none':'auto'} style={{opacity:disabled?0.4:1}}><Clipboard.ClipboardPasteButton accessibilityHint={hint} acceptedContentTypes={[Clipboard.ContentType.URL,Clipboard.ContentType.PLAIN_TEXT,Clipboard.ContentType.IMAGE]}
     backgroundColor={desktop.action} foregroundColor={desktop.onAction} cornerStyle="capsule" displayMode="iconAndLabel" onPress={d=>got(d.type==='text'?d.text:'')} style={{height:58,width:'100%'}}/></View>
   :<Button label="Paste" disabled={disabled} onPress={()=>void Clipboard.getStringAsync().then(got,()=>got(''))}/>}
 </View>;
}
