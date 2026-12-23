import {Animated,View} from 'react-native';
// Shares of his size, measured from the middle of his face: right under the outer foot of each eye, with a little gap.
const across=0.31,down=0.227,wide=0.3;
const run=(glow:Animated.Value,inputRange:number[],outputRange:number[])=>glow.interpolate({inputRange,outputRange,extrapolate:'clamp'});
/**
 * His cheeks. `glow` runs 0 to 1 as he is held: they come up, deepen and spread. From 1 to 2 the pink runs off both sides of his face and is
 * gone into the page, and backwards it comes home to them. Draw them on his face, under his eyes, so they go wherever it goes.
 */
export function Cheeks({glow,size}:{glow:Animated.Value;size:number}){
 const box=size*wide;
 return <View pointerEvents="none" accessible={false} style={{position:'absolute',left:size/2,top:size/2,width:0,height:0}}>
  {[-1,1].map(side=><Animated.View key={side} style={{position:'absolute',left:side*across*size-box/2,top:down*size-box/2,width:box,height:box,borderRadius:box/2,
   opacity:run(glow,[0,0.6,1,1.9,2],[0,0.66,1,1,0]),
   transform:[{translateX:run(glow,[1,2],[0,side*size*0.85])},{translateY:run(glow,[1,2],[0,size*0.06])},{scale:run(glow,[0,0.6,1,2],[0.55,0.8,1.2,3.6])}],
   backgroundImage:'radial-gradient(circle closest-side at 50% 50%, rgba(240, 86, 155, .9) 0%, rgba(240, 86, 155, .76) 38%, rgba(240, 86, 155, .34) 70%, rgba(240, 86, 155, 0) 100%)'} as never}/>)}
 </View>;
}
