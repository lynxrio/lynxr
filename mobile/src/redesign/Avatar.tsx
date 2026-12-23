import {useEffect,useState} from 'react';
import {Image,View} from 'react-native';
import {studioNative} from '../../modules/lynxr-studio';
import {desktop} from '../theme';
import {Icon} from '../ui';
// Matches AvatarPop.swift: a framed photo is this much taller than its circle, and the extra strip on top is where the head goes.
const rise=0.22,drawn=new Map<string,Promise<string|null>>();
function popped(photo:string){
 let result=drawn.get(photo);
 if(!result){
  if(drawn.size>3)drawn.clear();
  result=Promise.resolve().then(()=>studioNative?.poppedAvatar?.(photo) as Promise<string|null>|undefined).then(v=>v??null).catch(()=>null);
  drawn.set(photo,result);
 }
 return result;
}
/** Their photo in a circle, with their head standing out over the top. `size` is the circle; the head rises above it. */
export function Avatar({photo,size}:{photo?:string|null;size:number}){
 const [pop,setPop]=useState<{photo:string;image:string|null}|null>(null);
 useEffect(()=>{if(!photo)return;let active=true;void popped(photo).then(image=>{if(active)setPop({photo,image});});return()=>{active=false;};},[photo]);
 const ready=pop?.photo===photo?pop:null;
 return <View accessible={false} style={{width:size,height:size}}>
  {photo&&ready?.image?<Image accessible={false} source={{uri:ready.image}} style={{position:'absolute',left:0,bottom:0,width:size,height:size*(1+rise)}}/>
   :<View style={{width:size,height:size,borderRadius:size/2,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:desktop.surface2}}>
    {photo?ready&&<Image accessible={false} source={{uri:photo}} resizeMode="cover" style={{width:size,height:size}}/>:<Icon name="person.fill" fallback="○" size={size*0.46}/>}
   </View>}
 </View>;
}
