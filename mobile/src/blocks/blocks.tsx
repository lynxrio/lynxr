import {createContext,useContext,useEffect,useRef,type ReactNode} from 'react';
import {Animated,Easing,Image,Text as NativeText,View,type StyleProp,type TextProps,type TextStyle,type ViewStyle} from 'react-native';
import {useReducedMotion} from '../motion';
import {adapt} from '../adapt';
import {desktop} from '../theme';
import {Icon} from '../ui';
import {inBlocks} from './on';
/**
 * Creating is made of blocks, and nothing else in the app is. Each page is one material. What people read, their footage and the camera stay plain.
 * All of it is drawn by us on a grid of square pixels, letters included. Nothing comes from a game.
 */
export type Tone='coal'|'ice'|'gold'|'plum';
type Fill='paper'|Tone|'gum'|'button'|'off'|'red';
const fills:Record<Fill,number>={coal:require('../../assets/block/fill-coal.png'),ice:require('../../assets/block/fill-ice.png'),gold:require('../../assets/block/fill-gold.png'),plum:require('../../assets/block/fill-plum.png'),
 gum:require('../../assets/block/fill-gum.png'),button:require('../../assets/block/fill-button.png'),off:require('../../assets/block/fill-off.png'),red:require('../../assets/block/fill-red.png'),paper:require('../../assets/block/fill-paper.png')};
const drips={gum:require('../../assets/block/drip-gum.png'),coal:require('../../assets/block/drip-coal.png'),ice:require('../../assets/block/drip-ice.png'),gold:require('../../assets/block/drip-gold.png'),frost:require('../../assets/block/drip-frost.png'),sun:require('../../assets/block/drip-sun.png')} as const;
const pictures={script:require('../../assets/block/script.png'),record:require('../../assets/block/record.png'),editor:require('../../assets/block/editor.png'),post:require('../../assets/block/icon-post.png'),
 back:require('../../assets/block/icon-back.png'),shut:require('../../assets/block/icon-shut.png'),trophy:require('../../assets/block/icon-trophy.png'),crack:require('../../assets/block/icon-crack.png')} as const;
export type Picture=keyof typeof pictures;
/** The shade under white letters, so they read on each ground. */
export const shades:Record<Tone,string>={coal:'#7a2450',ice:'#153f69',gold:'#4a3002',plum:'#2a0a1b'};
const under:Record<Tone,'gum'|'frost'|'sun'>={coal:'gum',ice:'frost',gold:'sun',plum:'gum'},line:Record<Tone,string>={coal:'#ff9ac6',ice:'#cfe6ff',gold:'#fbe88c',plum:'#ff9ac6'};
const pages:Record<string,Tone>={create:'coal',script:'coal',inbox:'coal','scripts/[id]':'coal',record:'ice',editor:'gold','studio/[project]':'gold',post:'plum'};
export const toneOf=(page:string):Tone|null=>inBlocks?pages[page]??null:null;
const Here=createContext<Tone|null>(null);
export function InBlocks({tone,children}:{tone:Tone|null;children:ReactNode}){return <Here.Provider value={inBlocks?tone:null}>{children}</Here.Provider>;}
/** What the page this is drawn on is made of. null: it is not one of the creating pages. */
export const useBlocks=()=>useContext(Here);
const all={position:'absolute',left:0,right:0,top:0,bottom:0} as const,quiet={pointerEvents:'none',accessibilityElementsHidden:true,importantForAccessibility:'no-hide-descendants'} as const;
export const drop=24;
/** A wall of one material, filling its parent. `shift` moves the pattern along, so two are not twins. */
export function Ground({fill,shift=0}:{fill:Fill;shift?:number}){return <View {...quiet} style={[all,{overflow:'hidden'}]}><Image source={fills[fill]} fadeDuration={0} resizeMode="repeat" style={{position:'absolute',left:-shift,top:0,right:0,bottom:0,width:undefined,height:undefined}}/></View>;}
/** What hangs down off the ground above. */
export function Drip({of,style}:{of:keyof typeof drips;style?:StyleProp<ViewStyle>}){return <View {...quiet} style={[{position:'absolute',left:0,right:0,height:drop,overflow:'hidden'},style]}><Image source={drips[of]} fadeDuration={0} style={{width:552,height:drop}}/></View>;}
const plainPictures={script:['text.alignleft','≡'],record:['video.fill','●'],editor:['scissors','✂'],post:['paperplane.fill','➤'],back:['chevron.left','‹'],shut:['xmark','×'],trophy:['trophy.fill','★'],crack:['exclamationmark.circle','!']} as const;
export function Drawn({name,size=36,style}:{name:Picture;size?:number;style?:StyleProp<import('react-native').ImageStyle>}){if(!inBlocks)return <Icon name={plainPictures[name][0]} fallback={plainPictures[name][1]} size={size*0.8} tint={desktop.onCamera}/>;return <Image accessible={false} source={pictures[name]} fadeDuration={0} style={[{width:size,height:size},style]}/>;}
/** Our own square letters. One pixel is a tenth of the size, so keep to 20, 30, 40 and 50. */
export function Pixels({size=30,tint=desktop.onCamera,shade,style,...props}:TextProps&{size?:number;tint?:string;shade?:string|null}){
 if(!inBlocks){const real=size>60?size*0.8:size>=30?20:16;return <NativeText maxFontSizeMultiplier={1.3} numberOfLines={1} {...props} style={[{fontSize:real,lineHeight:real*1.25,fontWeight:size>60?'800':'600',letterSpacing:-real*0.02,color:tint,textTransform:'lowercase'},size>60&&{textShadowColor:'rgba(20,20,18,.5)',textShadowRadius:16},style]}/>;}
 const drop=size/10;
 return <NativeText maxFontSizeMultiplier={1} numberOfLines={1} {...props} style={[{fontFamily:'LynxrBlock',fontSize:size,lineHeight:size*1.2,color:tint,textTransform:'lowercase'} as TextStyle,shade?{textShadowColor:shade,textShadowOffset:{width:drop,height:drop},textShadowRadius:0}:null,style]}/>;
}
const cut={primary:{fill:'button',light:'#ff9ac6',dark:'#7d1a48'},secondary:{fill:'coal',light:'#4a4642',dark:'#0f0e0d'},/** The one that is picked, on a page. */chosen:{fill:'coal',light:'#4a4642',dark:'#0f0e0d'},off:{fill:'off',light:'#f1eee9',dark:'#c3beb6'},red:{fill:'red',light:'#ff8f78',dark:'#8d2412'},/** Something to press that isn't a button of its own: a row, a tab, a clip. */plain:{fill:null,light:'#ffffff',dark:'#d3cdc3'}} as const;
export type Cut=keyof typeof cut;
const soft:Record<Cut,string>={primary:desktop.gum,secondary:'rgba(20,20,18,.72)',chosen:adapt('rgba(20,20,18,.72)','#fffdfb'),off:desktop.disabled,red:desktop.ember,plain:desktop.surface2};
/** Behind a control, filling it: pressed out of a block, light along the top, dark underneath. */
export function Slab({kind,shift=0}:{kind:Cut;shift?:number}){
 if(!inBlocks)return <View {...quiet} style={[all,{borderRadius:23,backgroundColor:soft[kind]}]}/>;
 const {fill,light,dark}=cut[kind],rim=3;
 return <View {...quiet} style={[all,{backgroundColor:kind==='off'?'#a5a098':desktop.text}]}><View style={{position:'absolute',left:rim,right:rim,top:rim,bottom:rim,overflow:'hidden'}}>
  {fill?<Ground fill={fill} shift={shift}/>:<View style={[all,{backgroundColor:desktop.bg}]}/>}
  <View style={{position:'absolute',left:0,right:0,top:0,height:3,backgroundColor:light}}/><View style={{position:'absolute',left:0,width:3,top:0,bottom:6,backgroundColor:light}}/>
  <View style={{position:'absolute',left:0,right:0,bottom:0,height:6,backgroundColor:dark}}/><View style={{position:'absolute',right:0,width:3,top:3,bottom:0,backgroundColor:dark}}/>
 </View></View>;
}
export const labelOn:Record<'primary'|'secondary'|'off',{tint:string;shade:string|null}>={primary:{tint:desktop.onCamera,shade:'#4d1230'},secondary:{tint:desktop.onCamera,shade:'#7a2450'},off:{tint:'#6b665e',shade:null}};
const signs={
 right:['1...','11..','111.','1111','111.','11..','1...'],left:['...1','..11','.111','1111','.111','..11','...1'],
 down:['1111111','.11111.','..111..','...1...'],up:['...1...','..111..','.11111.','1111111'],
 plus:['..1..','..1..','11111','..1..','..1..'],minus:['11111'],play:['1....','111..','11111','111..','1....'],pause:['11.11','11.11','11.11','11.11','11.11'],
 flip:['..11111.1','.1.....11','1.....111','1........','.........','........1','111.....1','11.....1.','1.11111..'],
 sparkle:['....1....','....1....','...111...','.1111111.','...111...','....1....','....1..1.','......111','.......1.'],
 words:['.11.......','1..1......','1..1...11.','1111..1..1','1..1..1111','1..1..1..1','1..1..1..1'],
} as const;
export type SignName=keyof typeof signs;
const symbols={right:['chevron.right','›'],left:['chevron.left','‹'],down:['chevron.down','⌄'],up:['chevron.up','⌃'],plus:['plus','+'],minus:['minus','−'],play:['play.fill','▶'],pause:['pause.fill','⏸'],flip:['arrow.triangle.2.circlepath','↻'],words:['textformat.size','Aa'],sparkle:['sparkles','✦']} as const;
/** Small signs in the same squares, for inside a control that has its own label. */
export function Sign({name,px=3,tint=desktop.text}:{name:SignName;px?:number;tint?:string}){
 if(!inBlocks)return <Icon name={symbols[name][0]} fallback={symbols[name][1]} size={name==='flip'||name==='words'||name==='sparkle'?21:17} tint={tint}/>;
 const rows=signs[name];
 return <View {...quiet} style={{width:rows[0].length*px,height:rows.length*px}}>{rows.flatMap((row,y)=>[...row.matchAll(/1+/g)].map(run=><View key={y+'-'+run.index} style={{position:'absolute',left:run.index*px,top:y*px,width:run[0].length*px,height:px,backgroundColor:tint}}/>))}</View>;
}
/** Like something kept in a chest: a dark square sunk in, with a drawing in it. */
export function Slot({name,size=48}:{name:Picture;size?:number}){
 return <View {...quiet} style={{width:size,height:size,padding:3,backgroundColor:desktop.text}}><View style={{flex:1,overflow:'hidden',alignItems:'center',justifyContent:'center'}}><Ground fill="coal"/>
  <View style={{position:'absolute',left:0,right:0,top:0,height:3,backgroundColor:'#0f0e0d'}}/><View style={{position:'absolute',left:0,right:0,bottom:0,height:3,backgroundColor:'#4a4642'}}/><View style={{position:'absolute',right:0,width:3,top:0,bottom:0,backgroundColor:'#4a4642'}}/>
  <Drawn name={name} size={Math.round(size*0.62/12)*12}/></View></View>;
}
/** The top of a creating page: its material up behind the clock, dripping onto the page below. `children` is the row with the way back. */
export function Top({tone,title,above,children}:{tone:Tone;title?:string;/** The safe area over it. */above:number;children:ReactNode}){
 return <View style={{zIndex:2,paddingBottom:10}}>
  <View {...quiet} style={{position:'absolute',left:0,right:0,top:-above,bottom:0}}><Ground fill={tone} shift={tone==='gold'?12:30}/><View style={{position:'absolute',left:0,right:0,bottom:0,height:6,backgroundColor:line[tone]}}/><Drip of={under[tone]} style={{bottom:-drop}}/></View>
  {children}
  {!!title&&<View pointerEvents="none" style={{position:'absolute',left:80,right:22,top:0,height:52,justifyContent:'center'}}><Pixels accessible accessibilityRole="header" adjustsFontSizeToFit size={40} shade={shades[tone]}>{title}</Pixels></View>}
 </View>;
}
const stack=['coal','ice','gold'] as const,each=420,rest=900,fall=Easing.in(Easing.quad);
/** Waiting: blocks land on top of each other, one at a time, and start over. */
export function Stacking({label,size=44}:{label?:string;size?:number}){
 const reduced=useReducedMotion(),t=useRef(new Animated.Value(0)).current,long=stack.length*each+rest;
 useEffect(()=>{
  if(reduced){t.setValue(0.9);return;}
  const a=Animated.loop(Animated.timing(t,{toValue:1,duration:long,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));a.start();return()=>a.stop();
 },[reduced,t,long]);
 const gone=1-140/long;
 return <View style={{alignItems:'center',gap:16,paddingVertical:20}}>
  <View {...quiet} style={{width:size,height:size*3.6,justifyContent:'flex-end'}}>{stack.map((fill,i)=>{
   const from=i*each/long,to=(i*each+260)/long,steps=[0,.25,.5,.75,1];
   return <Animated.View key={fill} style={{position:'absolute',left:0,bottom:i*(size-3),width:size,height:size,opacity:t.interpolate({inputRange:[0,from,from+.001,gone,1],outputRange:[i?0:1,i?0:1,1,1,0]}),
    transform:[{translateY:t.interpolate({inputRange:steps.map(s=>from+(to-from)*s),outputRange:steps.map(s=>-size*1.6*(1-fall(s))),extrapolate:'clamp'})}]}}><Brick fill={fill}/></Animated.View>;})}</View>
  {!!label&&<NativeText style={{color:desktop.text,fontSize:17,fontWeight:'600',textAlign:'center',textTransform:'lowercase'}}>{label}</NativeText>}
 </View>;
}
function Brick({fill}:{fill:'coal'|'ice'|'gold'}){return <View style={{flex:1,padding:3,backgroundColor:desktop.text}}><View style={{flex:1,overflow:'hidden'}}><Ground fill={fill}/><View style={{height:6,backgroundColor:fill==='coal'?desktop.gum:fill==='ice'?'#a5d2ff':'#f4d23c'}}/></View></View>;}
/** What went wrong, next to a block that cracked. */
export function Cracked({message}:{message:string}){return <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Drawn name="crack" size={36}/><NativeText style={{flex:1,color:desktop.bad,fontSize:15,lineHeight:21,fontWeight:'500',textTransform:'lowercase'}}>{message}</NativeText></View>;}
