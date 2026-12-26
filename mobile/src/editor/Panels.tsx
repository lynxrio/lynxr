import {useEffect,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Image,Keyboard,ScrollView,TextInput,View} from 'react-native';
import {haptic} from '../haptics';
import {day} from '../theme';
import {adjustments,captionLines,clipLength,effects,filters,fonts,setClip,setLayer,setLine,speedClip,transitions,type Clip,type Edit,type Font,type Sound,type Style} from '../studio/timeline';
import type {Project,Take} from '../studio/model';
import {shelfTakes} from '../studio/shelf-project';
import {Still} from '../redesign/ClipGrid';
import {Button,ErrorText,Icon,Press,Text,ToggleRow} from '../ui';
import {Chip,Fill,Ruler,dim,ink,pink,tile,type Glyph} from './kit';
type Change=(e:Edit,key?:string)=>void;
const pct=(v:number)=>`${Math.round(v*100)}%`;
const Pad=({children,gap=18}:{children:ReactNode;gap?:number})=><ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:20,paddingTop:10,paddingBottom:18,gap}}>{children}</ScrollView>;
const Row=({children}:{children:ReactNode})=><ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={{flexGrow:0,marginHorizontal:-20}} contentContainerStyle={{paddingHorizontal:20,gap:8}}>{children}</ScrollView>;
/** A quiet word at the left of a panel's title that does the same to every clip. */
export const ForAll=({onPress}:{onPress:()=>void})=><Press accessibilityRole="button" onPress={()=>{haptic('tick');onPress();}} style={{minHeight:44,justifyContent:'center',paddingHorizontal:4}}><Text maxFontSizeMultiplier={1.2} style={{fontSize:14,fontWeight:'600',color:ink}}>Apply to all</Text></Press>;
export function Speed({edit,clip,change,rest}:{edit:Edit;clip:Clip;change:Change;rest:()=>void}){
 return <Pad><Ruler value={clip.speed} onChange={v=>change(speedClip(edit,clip.id,v),'speed')} onEnd={rest}/><Text style={{textAlign:'center',color:dim,fontSize:14}}>{clipLength(clip).toFixed(1)} seconds long now</Text></Pad>;
}
export const Level=({label,icon,value,max=1,onChange,rest}:{label:string;icon:Glyph;value:number;max?:number;onChange:(v:number)=>void;rest:()=>void})=><Pad><View style={{height:20}}/><Fill label={label} icon={icon} value={value} max={max} show={pct} onChange={v=>onChange(Math.round(v*100)/100)} onEnd={rest}/></Pad>;
export function Fades({fadeIn,fadeOut,longest,onChange,rest}:{fadeIn:number;fadeOut:number;longest:number;onChange:(p:{fadeIn?:number;fadeOut?:number})=>void;rest:()=>void}){
 const s=(v:number)=>`${v.toFixed(1)}s`,most=Math.min(5,longest/2);
 return <Pad><Fill label="Fade in" said="Fade in" value={Math.min(most,fadeIn)} max={most} show={s} onChange={v=>onChange({fadeIn:v})} onEnd={rest}/><Fill label="Fade out" said="Fade out" value={Math.min(most,fadeOut)} max={most} show={s} onChange={v=>onChange({fadeOut:v})} onEnd={rest}/></Pad>;
}
export function Crop({edit,clip,change,rest}:{edit:Edit;clip:Clip;change:Change;rest:()=>void}){
 const put=(patch:Partial<Clip>,key?:string)=>change(setClip(edit,clip.id,patch),key);
 return <Pad gap={14}><Fill label="Zoom" icon="magnifyingglass" min={1} max={4} value={clip.zoom} show={v=>`${v.toFixed(1)}x`} onChange={v=>put({zoom:Math.round(v*100)/100},'zoom')} onEnd={rest}/>
  <Row><Chip label="Fill the screen" on={clip.framing==='fill'} onPress={()=>put({framing:'fill'})}/><Chip label="Show all of it" on={clip.framing==='fit'} onPress={()=>put({framing:'fit',x:0,y:0})}/><Chip label="Mirror" on={clip.flip} onPress={()=>put({flip:!clip.flip})}/><Chip label="Reset" on={false} onPress={()=>put({zoom:1,x:0,y:0,rotation:0,flip:false,framing:'fill'})}/></Row>
  <Text style={{fontSize:13,color:dim,textAlign:'center'}}>Pinch or drag the video to frame it</Text></Pad>;
}
export function Filters({clip,frames,change,edit,rest}:{edit:Edit;clip:Clip;frames:Record<string,string>|null;change:Change;rest:()=>void}){
 return <Pad gap={14}><Row>{[null,...filters].map(f=>{const on=clip.filter===f;return <Press key={f??'none'} accessibilityRole="button" accessibilityLabel={f??'No filter'} accessibilityState={{selected:on}} onPress={()=>{haptic('tick');change(setClip(edit,clip.id,{filter:f}));}} style={{alignItems:'center',gap:6}}>
   <View style={{width:62,height:84,borderRadius:12,overflow:'hidden',backgroundColor:tile,borderWidth:2,borderColor:on?ink:'transparent'}}>{frames?.[f??'none']&&<Image source={{uri:frames[f??'none']}} style={{width:'100%',height:'100%'}}/>}</View>
   <Text style={{fontSize:12,color:on?ink:dim,fontWeight:on?'700':'500'}}>{f??'none'}</Text></Press>;})}</Row>
  {!!clip.filter&&<Fill label="How strong" said="Strength" value={clip.amount} show={pct} onChange={v=>change(setClip(edit,clip.id,{amount:Math.round(v*100)/100}),'amount')} onEnd={rest}/>}</Pad>;
}
const adjustIcons:Record<(typeof adjustments)[number],Glyph>={retouch:'face.smiling',brightness:'sun.max',contrast:'circle.lefthalf.filled',saturation:'drop',warmth:'thermometer.medium',sharpen:'triangle',vignette:'circle.dashed'};
export function Adjusting({clip,edit,change,rest}:{edit:Edit;clip:Clip;change:Change;rest:()=>void}){
 const [on,setOn]=useState<(typeof adjustments)[number]>('brightness'),one=on==='sharpen'||on==='vignette'||on==='retouch',value=clip.adjust[on]??0;
 return <Pad gap={16}><Row>{adjustments.map(a=><Press key={a} accessibilityRole="button" accessibilityLabel={a} accessibilityState={{selected:on===a}} onPress={()=>{haptic('tick');setOn(a);}} style={{width:78,height:62,borderRadius:14,backgroundColor:tile,borderWidth:2,borderColor:on===a?ink:'transparent',alignItems:'center',justifyContent:'center',gap:5}}>
   <Icon name={adjustIcons[a]} fallback="" size={19} tint={clip.adjust[a]?pink:ink}/><Text maxFontSizeMultiplier={1.1} style={{fontSize:12}}>{a}</Text></Press>)}</Row>
  <Fill label={on} min={one?0:-1} max={1} value={value} show={v=>String(Math.round(v*100))} onChange={v=>{const r=Math.abs(v)<0.03?0:Math.round(v*100)/100;if(r===0&&value!==0)haptic('tick');change(setClip(edit,clip.id,{adjust:{...clip.adjust,[on]:r}}),on);}} onEnd={rest}/></Pad>;
}
const transitionIcons:Record<string,Glyph>={black:'moon.fill',white:'sun.max.fill',blur:'drop.fill',zoom:'plus.magnifyingglass',slide:'arrow.left.and.right',spin:'arrow.clockwise'};
export function Transitions({clip,edit,change,rest,played}:{edit:Edit;clip:Clip;change:Change;rest:()=>void;played:()=>void}){
 const now=clip.transition;
 return <Pad gap={16}><Row>{[null,...transitions].map(k=><Press key={k??'none'} accessibilityRole="button" accessibilityLabel={k?`${k} transition`:'No transition'} accessibilityState={{selected:(now?.kind??null)===k}} onPress={()=>{haptic('tick');change(setClip(edit,clip.id,{transition:k?{kind:k,seconds:now?.seconds??0.6}:null}));if(k)played();}}
   style={{width:72,height:72,borderRadius:14,backgroundColor:tile,borderWidth:2,borderColor:(now?.kind??null)===k?ink:'transparent',alignItems:'center',justifyContent:'center',gap:6}}><Icon name={k?transitionIcons[k]!:'nosign'} fallback="" size={20} tint={ink}/><Text maxFontSizeMultiplier={1.1} style={{fontSize:12}}>{k??'none'}</Text></Press>)}</Row>
  {now&&<Fill label="How long" said="Length" min={0.1} max={1.5} value={now.seconds} show={v=>`${v.toFixed(1)}s`} onChange={v=>change(setClip(edit,clip.id,{transition:{...now,seconds:Math.round(v*10)/10}}),'seconds')} onEnd={()=>{rest();played();}}/>}</Pad>;
}
/** Cutting a clip is called split too, so this one goes by what it looks like. */
export const effectName=(k:string)=>k==='split'?'glitch':k;
const effectIcons:Record<string,Glyph>={zoom:'plus.magnifyingglass',shake:'waveform.path',split:'square.on.square',blur:'drop.fill',grain:'circle.grid.3x3.fill',flash:'bolt.fill'};
export const Effects=({on,choose}:{on:string|null;choose:(kind:string)=>void})=><Pad><View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{effects.map(k=><Press key={k} accessibilityRole="button" accessibilityLabel={`${effectName(k)} effect`} accessibilityState={{selected:on===k}} onPress={()=>{haptic('tick');choose(k);}}
  style={{flexBasis:'30%',flexGrow:1,height:70,borderRadius:14,backgroundColor:tile,borderWidth:2,borderColor:on===k?ink:'transparent',alignItems:'center',justifyContent:'center',gap:6}}><Icon name={effectIcons[k]!} fallback="" size={20} tint={ink}/><Text style={{fontSize:13}}>{effectName(k)}</Text></Press>)}</View></Pad>;
const faces='😂 😭 😍 🥹 😎 🤯 😳 🫠 🙄 😤 💀 🤡 👀 👇 👉 👆 🙌 👏 🔥 ✨ 💯 ❤️ 💖 ⭐️ ✅ ❌ ❗️ ❓ 🎉 🛍️ 📦 💸 💅 🧴 🍓 ☕️'.split(' ');
export const Stickers=({choose}:{choose:(face:string)=>void})=><Pad><View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between'}}>{faces.map(f=><Press key={f} accessibilityRole="button" accessibilityLabel={f} onPress={()=>{haptic('tick');choose(f);}} style={{width:'16.6%',height:54,alignItems:'center',justifyContent:'center'}}><Text own maxFontSizeMultiplier={1} style={{fontSize:32}}>{f}</Text></Press>)}</View></Pad>;
const inks=['#fffdfb','#141412',day.gum,'#ff5b3a','#f4d23c','#7ed08f','#79bdff','#b79bff'] as const;
const names=['white','black','pink','orange','yellow','green','blue','purple'];
const faceOf:Record<Font,object>={classic:{fontWeight:'800'},bold:{fontWeight:'900',fontFamily:undefined},serif:{fontFamily:'Georgia',fontWeight:'700'},type:{fontFamily:'Menlo',fontWeight:'700'},hand:{fontFamily:'Noteworthy-Bold'},loud:{fontFamily:'ArchivoBlack'}};
const Dots=({value,label,none,onPick}:{value:string|null;label:string;none?:boolean;onPick:(c:string|null)=>void})=><Row>{[...(none?[null]:[]),...inks].map((c,i)=>{const name=c?names[inks.indexOf(c as never)]:'none';return <Press key={c??'none'} accessibilityRole="button" accessibilityLabel={`${label}: ${name}`} accessibilityState={{selected:value===c}} onPress={()=>{haptic('tick');onPick(c);}} style={{width:44,height:44,borderRadius:22,borderWidth:2,borderColor:value===c?ink:'transparent',alignItems:'center',justifyContent:'center'}}>
  {c?<View style={{width:32,height:32,borderRadius:16,backgroundColor:c,borderWidth:c==='#141412'||c==='#fffdfb'?1.5:0,borderColor:dim}}/>:<Icon name="nosign" fallback="x" size={28} tint={dim}/>}</Press>;})}</Row>;
export type Tab='font'|'color'|'box'|'align'|'motion';
const tabs:{id:Tab;icon:Glyph;label:string}[]=[{id:'font',icon:'textformat',label:'Font'},{id:'color',icon:'paintpalette.fill',label:'Color'},{id:'box',icon:'a.square.fill',label:'Background'},{id:'align',icon:'text.aligncenter',label:'Alignment'},{id:'motion',icon:'sparkles',label:'How it comes in'}];
const Tabs=({at,pick,motion}:{at:Tab|null;pick:(t:Tab)=>void;motion:boolean})=><View accessibilityRole="tablist" style={{flexDirection:'row',paddingHorizontal:12}}>{tabs.filter(t=>motion||t.id!=='motion').map(t=><Press key={t.id} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{selected:at===t.id}} onPress={()=>{haptic('tick');pick(t.id);}} style={{flex:1,height:46,alignItems:'center',justifyContent:'center'}}><Icon name={t.icon} fallback="" size={20} tint={at===t.id?ink:dim}/><View style={{position:'absolute',bottom:3,width:18,height:2.5,borderRadius:2,backgroundColor:at===t.id?ink:'transparent'}}/></Press>)}</View>;
function Look({tab,value,motion,put}:{tab:Tab;value:Style;motion?:string;put:(p:Partial<Style>&{in?:'none'|'fade'|'pop'|'slide'})=>void}){
 if(tab==='font')return <Pad><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{fonts.map(f=><Press key={f} accessibilityRole="button" accessibilityLabel={`${f} font`} accessibilityState={{selected:value.font===f}} onPress={()=>{haptic('tick');put({font:f});}} style={{flexBasis:'30%',flexGrow:1,height:52,borderRadius:12,backgroundColor:tile,borderWidth:2,borderColor:value.font===f?ink:'transparent',alignItems:'center',justifyContent:'center'}}><Text style={[{fontSize:16},faceOf[f]]}>{f}</Text></Press>)}</View></Pad>;
 if(tab==='color')return <Pad><Dots label="Text color" value={value.color} onPick={c=>put({color:c!})}/></Pad>;
 if(tab==='box')return <Pad gap={14}><Dots none label="Background" value={value.box} onPick={c=>put({box:c,...(c&&c===value.color?{color:c==='#141412'?'#fffdfb':'#141412'}:{})})}/><Row><Chip label="Outline" on={value.outline&&!value.box} onPress={()=>put({outline:!(value.outline&&!value.box),box:null})}/></Row></Pad>;
 if(tab==='align')return <Pad><Row>{(['left','center','right'] as const).map(a=><Chip key={a} label={a} on={value.align===a} onPress={()=>put({align:a})}><Icon name={a==='left'?'text.alignleft':a==='right'?'text.alignright':'text.aligncenter'} fallback={a} size={20} tint={ink}/></Chip>)}</Row></Pad>;
 return <Pad><Row>{(['none','fade','pop','slide'] as const).map(m=><Chip key={m} label={m} on={motion===m} onPress={()=>put({in:m})}/>)}</Row></Pad>;
}
/** Typing, and how the words look. The keyboard and the looks take turns in the same place. */
export function Words({edit,id,change,typing,onTyping}:{edit:Edit;id:string;change:Change;typing:boolean;onTyping:(on:boolean)=>void}){
 const w=edit.words.find(x=>x.id===id),field=useRef<ComponentRef<typeof TextInput>>(null),[tab,setTab]=useState<Tab>('font');
 useEffect(()=>{if(typing){const t=setTimeout(()=>field.current?.focus(),60);return()=>clearTimeout(t);}},[]);
 if(!w)return null;const put=(p:Partial<typeof w>,key?:string)=>change(setLayer(edit,'words',id,p),key??'words');
 return <View style={{flex:1}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:8,marginHorizontal:14,paddingLeft:14,borderRadius:16,backgroundColor:tile,minHeight:46}}>
   <TextInput ref={field} accessibilityLabel="Your text" placeholder="type something" placeholderTextColor={dim} selectionColor={pink} multiline maxLength={280} value={w.text} onChangeText={text=>put({text})} onFocus={()=>onTyping(true)} onBlur={()=>onTyping(false)} style={{flex:1,maxHeight:76,color:ink,fontSize:17,paddingVertical:11}}/>
   <Press accessibilityRole="button" accessibilityLabel={typing?'Hide the keyboard':'Show the keyboard'} onPress={()=>{if(typing)Keyboard.dismiss();else field.current?.focus();}} style={{width:46,height:46,alignItems:'center',justifyContent:'center'}}><Icon name={typing?'keyboard.chevron.compact.down':'keyboard'} fallback="" size={20} tint={ink}/></Press></View>
  <Tabs motion at={typing?null:tab} pick={t=>{setTab(t);Keyboard.dismiss();}}/>
  {!typing&&<Look tab={tab} value={w} motion={w.in} put={put}/>}
 </View>;
}
export function Captions({edit,change,making,more,error,make,seek,onTyping,typing}:{edit:Edit;change:Change;making:boolean;/** Some clips haven't been listened to yet. */more:boolean;error:string|null;make:()=>void;seek:(t:number)=>void;onTyping:(on:boolean)=>void;typing:boolean}){
 const lines=captionLines({...edit,captions:{...edit.captions,on:true}}),[tab,setTab]=useState<Tab|null>(null);
 if(!lines.length)return <Pad><Text style={{textAlign:'center',color:dim,fontSize:15,lineHeight:21}}>We listen to your clips on this iPhone and write down what you say.</Text><ErrorText message={error}/><Button label={making?'Listening':'Make captions'} busy={making} onPress={make}/></Pad>;
 return <View style={{flex:1}}>
  <Tabs motion={false} at={tab} pick={t=>{Keyboard.dismiss();setTab(tab===t?null:t);}}/>
  {tab&&!typing?<Look tab={tab} value={edit.captions} put={({in:_,...p})=>change({...edit,captions:{...edit.captions,...p}},'captions')}/>
  :<Pad gap={8}><ErrorText message={error}/>{more&&!typing&&<Button secondary compact label={making?'Listening':'Caption the new clips'} busy={making} onPress={make}/>}{lines.map(l=><View key={l.key} style={{flexDirection:'row',alignItems:'center',borderRadius:14,backgroundColor:tile}}>
   <Press accessibilityRole="button" accessibilityLabel={`Go to ${l.start.toFixed(1)} seconds`} onPress={()=>seek(l.start+0.02)} style={{width:46,height:46,alignItems:'center',justifyContent:'center'}}><Icon name="play.fill" fallback="" size={13} tint={dim}/></Press>
   <TextInput accessibilityLabel="Caption" value={l.text} maxLength={280} onFocus={()=>{onTyping(true);seek(l.start+0.02);}} onBlur={()=>onTyping(false)} onChangeText={t=>change(setLine(edit,l,t||' '),'line'+l.key)} selectionColor={pink} style={{flex:1,minHeight:46,color:ink,fontSize:16,paddingRight:14}}/></View>)}</Pad>}
 </View>;
}
/** B-roll from their folder, next to the way to their photos. */
export function OnTop({owner,shelf,busy,error,photos,choose}:{owner:string;shelf:Project;busy:boolean;error:string|null;photos:()=>void;choose:(t:Take)=>void}){
 const box={width:74,height:106,borderRadius:12,overflow:'hidden'} as const;
 return <Pad gap={12}><ErrorText message={error}/><Row><Press accessibilityRole="button" accessibilityLabel="From your photos" disabled={busy} onPress={photos} style={{...box,backgroundColor:tile,alignItems:'center',justifyContent:'center',gap:6}}><Icon name="photo.on.rectangle" fallback="+" size={20} tint={ink}/><Text maxFontSizeMultiplier={1.15} style={{fontSize:12,fontWeight:'500'}}>Photos</Text></Press>
  {shelfTakes(shelf).map((t,i)=><Press key={t.id} accessibilityRole="button" accessibilityLabel={`B-roll ${i+1}`} disabled={busy} onPress={()=>choose(t)} style={{...box,opacity:busy?0.5:1}}><Still owner={owner} project={shelf.id} file={t.file} length={t.duration??0}/></Press>)}</Row></Pad>;
}
/** Where the next clip comes from. */
export function Adding({film,photos}:{film:()=>void;photos:()=>void}){
 const one=(icon:Glyph,label:string,hint:string,go:()=>void)=><Press accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={()=>{haptic('tick');go();}} style={{flex:1,height:124,borderRadius:18,backgroundColor:tile,alignItems:'center',justifyContent:'center',gap:12}}><Icon name={icon} fallback="+" size={28} tint={ink}/><Text maxFontSizeMultiplier={1.3} style={{fontSize:16,fontWeight:'600'}}>{label}</Text></Press>;
 return <Pad gap={12}><View style={{flexDirection:'row',gap:10}}>{one('video','Film','Opens the camera',film)}{one('photo.on.rectangle','Camera roll','Opens your photos',photos)}</View></Pad>;
}
export function Sounds({shelf,choose,busy,error,agreed,onAgree,files,voice}:{shelf:Sound[];choose:(s:Sound)=>void;busy:boolean;error:string|null;agreed:boolean;onAgree:(v:boolean)=>void;files:()=>void;voice:()=>void}){
 return <Pad gap={12}><ErrorText message={error}/><Button secondary label="Record your voice" disabled={busy} onPress={voice}/>
  <ToggleRow label="I’m allowed to use this music in my video" value={agreed} onValueChange={onAgree} disabled={busy}/>
  {shelf.length>0&&<Row>{shelf.map(s=><Press key={s.id} accessibilityRole="button" accessibilityLabel={`Add ${s.name}`} accessibilityState={{disabled:busy||!agreed}} disabled={busy||!agreed} onPress={()=>choose(s)} style={{minHeight:44,maxWidth:200,paddingHorizontal:14,borderRadius:22,flexDirection:'row',alignItems:'center',gap:7,backgroundColor:tile,opacity:busy||!agreed?0.45:1}}><Icon name="music.note" fallback="♪" size={14} tint={ink}/><Text own numberOfLines={1} style={{fontSize:14,fontWeight:'500',flexShrink:1}}>{s.name}</Text></Press>)}</Row>}
  <Button label={busy?'Adding it':'Add a sound from Files'} busy={busy} disabled={busy||!agreed} onPress={files}/></Pad>;
}
export function Voice({on,busy,seconds,error,press}:{on:boolean;busy:boolean;seconds:number;error:string|null;press:()=>void}){
 return <View style={{flex:1,alignItems:'center',justifyContent:'center',gap:14,paddingBottom:14}}>
  <Press accessibilityRole="button" accessibilityLabel={on?'Stop recording':'Record your voice'} disabled={busy} onPress={press} style={{width:78,height:78,borderRadius:39,borderWidth:4,borderColor:ink,alignItems:'center',justifyContent:'center',opacity:busy?0.5:1}}><View style={{width:on?30:60,height:on?30:60,borderRadius:on?8:30,backgroundColor:day.ember}}/></Press>
  {error?<ErrorText message={error}/>:<Text style={{fontSize:14,color:on?ink:dim,fontVariant:['tabular-nums']}}>{on?`${seconds}s, tap to stop`:'tap and talk over your video'}</Text>}</View>;
}
