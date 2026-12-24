import {memo,useRef} from 'react';
import {Animated,View} from 'react-native';
import {desktop} from '../theme';
const cell=21,ahead=6,past=2,sliver=0.0004,tints=['#ff9ac6','#f77db3','#ff9ac6','#f264a5'];
type Row={y:number;inputs:number[];lefts:number[];loose:{at:number;tint:string}[];flecks:{at:number;tint:string}[]};
/** Every row of blocks is one bar that jumps a whole block at a time, so the front of it is square and a little ragged. */
function lay(width:number,height:number,x:number,y:number){
 const start=width+ahead*cell,end=-past*cell,columns=Math.ceil(width/cell),count=Math.ceil(height/cell),far=Math.hypot(Math.max(x,width-x),y)+cell*4;
 let lean=0;
 const rows:Row[]=Array.from({length:count},(_,j)=>{
  lean=Math.max(-3,Math.min(3,lean+(Math.random()-0.5)*4));
  const down=Math.abs(y-(j+0.5)*cell),inputs=[0],lefts=[start];
  for(let c=columns-1;c>=0;c--){
   const reach=Math.hypot(Math.max(0,x-(c+0.5)*cell),down)+(3+lean)*cell*0.8,t=Math.min(0.97,Math.max(0.01,reach/far)),to=c===0?end:c*cell;
   if(t-inputs[inputs.length-1]!<sliver*3){lefts[lefts.length-1]=to;continue;}
   inputs.push(t-sliver,t);lefts.push(lefts[lefts.length-1]!,to);
  }
  inputs.push(1);lefts.push(end);
  const some=(n:number,from:number,to:number)=>Array.from({length:n},()=>({at:from+Math.floor(Math.random()*(to-from)),tint:tints[Math.floor(Math.random()*tints.length)]!}));
  return {y:j*cell,inputs,lefts,loose:some(Math.random()<0.5?1:0,2,5),flecks:some(2,3,columns).map(f=>({...f,tint:f.at%2?'#f264a5':'#ec4c92'}))};
 });
 return {rows,start,wide:start-end};
}
/** Pink blocks taking over the whole screen from where he stands. `fill` 0 to 1 covers it. */
export const Takeover=memo(function Takeover({width,height,x,y,fill}:{width:number;height:number;/** Where he stands, from the top left. */x:number;y:number;fill:Animated.Value}){
 const plan=useRef<ReturnType<typeof lay>|null>(null);plan.current??=lay(width,height,x,y);
 const {rows,start,wide}=plan.current;
 return <View pointerEvents="none" style={{position:'absolute',inset:0,overflow:'hidden'}}>{rows.map(row=>
  <Animated.View key={row.y} style={{position:'absolute',left:0,top:row.y,width:wide,height:cell+0.5,backgroundColor:desktop.gum,transform:[{translateX:fill.interpolate({inputRange:row.inputs,outputRange:row.lefts})}]}}>
   <View style={{position:'absolute',left:0,top:0,width:cell,height:cell+0.5,backgroundColor:'#ff9ac6'}}/><View style={{position:'absolute',left:cell,top:0,width:cell,height:cell+0.5,backgroundColor:'#f77db3'}}/>
   {row.flecks.map((f,i)=><View key={i} style={{position:'absolute',left:f.at*cell,top:0,width:cell,height:cell+0.5,backgroundColor:f.tint}}/>)}
   {row.loose.map((l,i)=><View key={`l${i}`} style={{position:'absolute',left:-l.at*cell,top:0,width:cell,height:cell,backgroundColor:l.tint}}/>)}
  </Animated.View>)}</View>;
});
