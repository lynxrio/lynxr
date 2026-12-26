import {useEffect,useState,type ReactNode} from 'react';
import {Image,View} from 'react-native';
import {Icon,Text} from '../ui';
import type {Ref} from '../saved-videos';
import {pictures} from '../thumbnail';
import {tint} from './StreakGrid';
const looked=pictures((url,init)=>fetch(url,init));
type Of=Pick<Ref,'url'|'from'|'who'|'cover'>;
/** The video's own picture: lynxr's copy when there is one, or the one it has where it was posted. Until it is here, and when there is none, `children`. */
export function Thumb({of,fit='cover',children}:{of:Of;fit?:'cover'|'contain';children:ReactNode}){
 const [bad,setBad]=useState<readonly string[]>([]),[found,setFound]=useState<{url:string;uri:string|null}|null>(null),[here,setHere]=useState<string|null>(null);
 const own=of.cover&&!bad.includes(of.cover)?of.cover:null,other=found?.url===of.url?found.uri:looked.now(of.url),uri=own??(other&&!bad.includes(other)?other:null);
 useEffect(()=>{if(own)return;let on=true;void looked.find(of.url).then(u=>{if(on)setFound({url:of.url,uri:u});});return()=>{on=false;};},[of.url,own]);
 return <>
  {here!==uri||!uri?children:null}
  {uri&&<Image accessible={false} source={{uri}} resizeMode={fit} onLoad={()=>setHere(uri)} onError={()=>{looked.forget(of.url);setBad(b=>[...b,uri]);}} style={{position:'absolute',inset:0}}/>}
 </>;
}
/** What a video they put in looks like. Without a picture: whose it is, on the color of where it is from. */
export function Poster({of,small=false,fit='cover'}:{of:Of;small?:boolean;fit?:'cover'|'contain'}){
 return <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:tint[of.from],alignItems:'center',justifyContent:small?'flex-start':'center',gap:8,paddingTop:small?5:0}}>
  <Thumb of={of} fit={fit}><Icon name="play.fill" fallback="▶" size={small?11:26}/>{!small&&<Text own numberOfLines={1} style={{fontSize:14,fontWeight:'500',paddingHorizontal:12}}>{of.who??of.from}</Text>}</Thumb>
 </View>;
}
