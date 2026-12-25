import {AccessibilityInfo,Animated} from 'react-native';
import {useSyncExternalStore} from 'react';
import {settle} from '../motion';
/** How far the bottom bar and lynxr are tucked away: 0 is up, 1 is the bar gone and only lynxr's top peeking over the edge. They follow the finger down a page and back up. */
export const tuck=new Animated.Value(0);
const range=130,top=12;
let at=0,last=0,listening=false,held=false,down=false,timer:ReturnType<typeof setTimeout>|undefined;
const listeners=new Set<()=>void>(),subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
const mark=()=>{const next=at>0.02;if(next!==down){down=next;listeners.forEach(f=>f());}};
/** Whether they are anywhere but fully up. */
export const useTucked=()=>useSyncExternalStore(subscribe,()=>down);
export const isTucked=()=>down;
// With VoiceOver on, things that move away are only harder to find.
void AccessibilityInfo.isScreenReaderEnabled().then(on=>{listening=on;}).catch(()=>{});
AccessibilityInfo.addEventListener('screenReaderChanged',on=>{listening=on;if(on)rise();});
function glide(to:number,done?:()=>void,duration=240){
 clearTimeout(timer);at=to;
 Animated.timing(tuck,{toValue:to,duration,easing:settle,useNativeDriver:true,isInteraction:false}).start(({finished})=>{if(finished)done?.();});
 mark();
}
export function rise(done?:()=>void){if(at===0){done?.();return;}glide(0,done);}
export const scrollStart=()=>{held=true;clearTimeout(timer);};
/** Every step of a scroll. `most` is as far as the page goes, so the bounce at either end counts for nothing. */
export function scrolled(y:number,most:number){
 const now=Math.max(0,Math.min(Math.max(0,most),y)),by=now-last;last=now;
 if(listening)return;
 // However they got to the top, by the clock included, they are up there.
 if(!held){if(now<=top&&at>0)rise();return;}
 const next=now<=top?0:Math.max(0,Math.min(1,at+by/range));
 if(next===at)return;
 tuck.stopAnimation();at=next;tuck.setValue(at);mark();
}
/** Let go, or come to rest: never left half way. */
export function scrollEnd(speed=0){if(Math.abs(speed)>0.05)return;held=false;if(at>0&&at<1)glide(at>0.5&&last>top?1:0);}
/** A page came to the front somewhere else in its own scroll. */
export function freshPage(){last=0;held=false;rise();}
/** The pages were just made, after signing in or finishing sign-up. Signing out can cut `rise` off half way, so this puts the bar straight up instead of moving it there. */
export function newBar(){clearTimeout(timer);last=at=0;held=false;tuck.stopAnimation();tuck.setValue(0);mark();}
