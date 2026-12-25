import type {ReactNode} from 'react';
import {Image,Pressable,View} from 'react-native';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {Text} from '../ui';
const back=require('../../assets/home/folder-back.png'),front=require('../../assets/home/folder-front.png');
// The picture is 116 by 93 points with 12 of room around it for its shadow.
const drawn=116,tall=92.8,room=12;
export type Cover={project:string;file:string;start:number};
export type Folder={label:string;count:number|null;/** What pokes out of the top. */holds:'pages'|Cover[];open:()=>void;/** In library: this is the one whose things are listed below. Left out on home, where a folder leads somewhere. */on?:boolean};
const tilt=[[-6,0.1,0.02],[5,0.5,0.06]] as const;
function Page(){return <View style={{flex:1,backgroundColor:'#fffefb',paddingHorizontal:'12%',paddingTop:'9%',gap:4}}>{[88,70,82].map(w=><View key={w} style={{height:3,width:`${w}%`,borderRadius:2,backgroundColor:'#cfcac2'}}/>)}</View>;}
/** The things they have made, each in its folder. The name and how many are on the front of it. */
export function Folders({owner,width,all}:{owner:string;width:number;all:Folder[]}){
 const gap=9,w=Math.min(132,(width-gap*(all.length-1))/all.length),k=w/drawn,h=tall*k,sheet={position:'absolute',left:-room*k,top:-room*k,width:(drawn+room*2)*k,height:(tall+room*2)*k} as const;
 const poke=(key:string|number,i:number,wide:number,inside:ReactNode)=>{const [turn,x,y]=tilt[i]!;return <View key={key} style={{position:'absolute',left:w*(x+(wide>0.4?-0.03*i-0.02:0.03)),top:h*(y-0.17),width:w*wide,height:h*0.72,borderRadius:7,overflow:'hidden',borderWidth:2,borderColor:'#fffefb',backgroundColor:'#fffefb',boxShadow:'0px 1px 3px rgba(20, 30, 40, .2)',transform:[{rotate:`${turn}deg`}]}}>{inside}</View>;};
 return <View style={{flexDirection:'row',justifyContent:'space-between'}}>
  {all.map(({label,count,holds,open,on})=><Pressable key={label} accessibilityRole={on===undefined?'button':'tab'} accessibilityState={on===undefined?undefined:{selected:on}} accessibilityLabel={count===null?label:`${label}, ${count}`} onPress={open} style={({pressed})=>({width:w,height:h,transform:[{scale:pressed?0.96:1}]})}>
   <Image accessible={false} source={back} style={sheet}/>
   {holds==='pages'?!!count&&[0,1].slice(0,count).map(i=>poke(i,i,0.47,<Page/>)):holds.slice(0,2).map((c,i)=>poke(c.project+c.file,i,0.36,<TakeCover fill owner={owner} project={c.project} file={c.file} start={c.start}/>))}
   <Image accessible={false} source={front} style={sheet}/>
   <View style={{position:'absolute',left:w*0.095,right:w*0.06,top:h*0.24+8*k}}>
    <Text maxFontSizeMultiplier={1.25} numberOfLines={1} adjustsFontSizeToFit style={{fontSize:16,lineHeight:21,fontWeight:'400',letterSpacing:-0.2,color:desktop.camera}}>{label}</Text>
    {count!==null&&<Text maxFontSizeMultiplier={1.25} style={{fontSize:15,lineHeight:20,fontWeight:'400',color:'#1d3f57',fontVariant:['tabular-nums']}}>{count}</Text>}
   </View>
   {on&&<View style={{position:'absolute',left:w/2-13,bottom:-13,width:26,height:4,borderRadius:2,backgroundColor:desktop.text}}/>}
  </Pressable>)}
 </View>;
}
