import {useState} from 'react';
import {View} from 'react-native';
import {useRouter} from 'expo-router';
import {desktop} from '../theme';
import {ErrorText,Field,Icon,Press} from '../ui';
import {videoUrl} from '../video-url';
/** Paste a video, get your version. Who it's for is asked on the next page. */
export function PasteBox(){
 const router=useRouter(),[url,setUrl]=useState(''),[error,setError]=useState<string|null>(null),off=!url.trim();
 function go(){try{const canonical=videoUrl(url);setError(null);setUrl('');router.push({pathname:'/create',params:{url:canonical}});}catch(e){setError((e as Error).message);}}
 return <View style={{gap:6}}>
  <View style={{flexDirection:'row',alignItems:'center',backgroundColor:desktop.surface,borderRadius:29,boxShadow:desktop.shadowCard,padding:6,gap:4}}>
   <Field accessibilityLabel="Paste a video link" clearButtonMode="while-editing" placeholder="paste a tiktok or instagram video" value={url} onChangeText={v=>{setUrl(v);setError(null);}} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={go}
    style={{flex:1,minWidth:0,borderWidth:0,backgroundColor:'transparent',minHeight:46,paddingHorizontal:14}}/>
   <Press accessibilityRole="button" accessibilityLabel="Use this video" testID="create-script" accessibilityState={{disabled:off}} disabled={off} onPress={go}
    style={{width:46,height:46,borderRadius:23,alignItems:'center',justifyContent:'center',backgroundColor:off?desktop.disabled:desktop.action}}><Icon name="arrow.up" fallback="↑" size={18} tint={off?desktop.onDisabled:desktop.onAction}/></Press>
  </View>
  <ErrorText message={error}/>
 </View>;
}
