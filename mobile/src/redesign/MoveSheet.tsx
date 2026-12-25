import {Pressable,View} from 'react-native';
import {ErrorText,Icon,Text,color,styles} from '../ui';
import {Sheet} from './Sheet';
/** The small button on a row that opens the sheet below. */
export function MoveButton({title,onPress}:{title:string;onPress:()=>void}){
 return <Pressable accessibilityRole="button" accessibilityLabel={`Move ${title} to a brand`} onPress={onPress} style={({pressed})=>({width:44,height:44,marginRight:-10,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name="ellipsis" fallback="…" size={18} tint={color.text2}/></Pressable>;
}
/** Which brand one script or video belongs to. */
export function MoveSheet({at,heads,error,pick,add,close}:{at:string;heads:{id:string;name:string;own:boolean}[];error:string|null;pick:(id:string)=>void;add:()=>void;close:()=>void}){
 const row=(key:string,label:string,own:boolean,icon:'checkmark'|'plus'|null,press:()=>void)=><Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:icon==='checkmark'}} onPress={press} style={({pressed})=>({minHeight:56,flexDirection:'row',alignItems:'center',gap:12,borderBottomWidth:1,borderBottomColor:color.edge,opacity:pressed?0.55:1})}>
  <Text own={own} numberOfLines={1} style={[styles.body,{flex:1}]}>{label}</Text>{icon&&<Icon name={icon} fallback={icon==='plus'?'+':'✓'} size={17}/>}
 </Pressable>;
 return <Sheet title="Move to" close={close}><ErrorText message={error}/><View>
  {heads.map(h=>row(h.id,h.name,h.own,h.id===at?'checkmark':null,()=>pick(h.id)))}
  {row('add','New brand',false,'plus',add)}
 </View></Sheet>;
}
