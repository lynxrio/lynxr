import {useState} from 'react';
import {Image,View} from 'react-native';
import {Icon,Text} from '../ui';
import type {Ref} from '../saved-videos';
import {tint} from './StreakGrid';
/** What a video they put in looks like. Without a picture: whose it is, on the color of where it is from. */
export function Poster({of,small=false,fit='cover'}:{of:Ref;small?:boolean;fit?:'cover'|'contain'}){
 const [bad,setBad]=useState<string|null>(null);
 return <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:tint[of.from],alignItems:'center',justifyContent:small?'flex-start':'center',gap:8,paddingTop:small?5:0}}>
  {of.cover&&bad!==of.cover?<Image accessible={false} source={{uri:of.cover}} resizeMode={fit} onError={()=>setBad(of.cover)} style={{position:'absolute',left:0,top:0,width:'100%',height:'100%'}}/>
   :<><Icon name="play.fill" fallback="▶" size={small?11:26}/>{!small&&<Text own numberOfLines={1} style={{fontSize:14,fontWeight:'500',paddingHorizontal:12}}>{of.who??of.from}</Text>}</>}
 </View>;
}
