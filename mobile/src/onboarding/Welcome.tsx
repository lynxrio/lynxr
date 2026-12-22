import {AppleSignInButton} from '../apple-auth';
import {useEffect,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useReducedMotion} from '../ui';
import {FlowButton,FlowError} from '../redesign/ui';
import {Scene,LynxrGuy,scene} from './Scene';
const words=['creating','content','REPLACED','by','SCROLLING','blank pages','remember why\nwe started','✦'];
export function Welcome({email,google,apple,busy,error,notice,policy}:{email:()=>void;google:()=>void;apple:()=>void;busy:boolean;error:string|null;notice:string|null;policy:(p:'terms'|'privacy')=>void}){
 const [page,setPage]=useState(1),reduce=useReducedMotion();
 useEffect(()=>{let active=true;void AsyncStorage.getItem('lynxr.onboarding.intro.v1').then(v=>{if(active&&v==='seen')setPage(10);}).catch(()=>{});return()=>{active=false;};},[]);
 function remember(){void AsyncStorage.setItem('lynxr.onboarding.intro.v1','seen').catch(()=>{});}
 function advance(){const next=page<10?page+1:page===10?11:10;setPage(next);if(next>=10)void AsyncStorage.setItem('lynxr.onboarding.intro.v1','seen').catch(()=>{});}
 useEffect(()=>{if(reduce||page<2||page>9||busy)return;const timer=setTimeout(advance,1100);return()=>clearTimeout(timer);},[page,reduce,busy]);
 return <Scene pinkPage={page===10} label="lynxr" footer={<>
  <FlowError message={error}/>{notice&&<Text accessibilityLiveRegion="polite" style={scene.quiet}>{notice}</Text>}
  <FlowButton label={busy?'Signing in…':'Continue with Google'} busy={busy} onPress={()=>{remember();google();}}/>
  <AppleSignInButton busy={busy} onPress={()=>{remember();apple();}}/>
  <FlowButton secondary label="Use email" disabled={busy} onPress={()=>{remember();email();}}/>
  <View style={[scene.row,{justifyContent:'center'}]}><Pressable accessibilityRole="link" onPress={()=>policy('terms')} style={{padding:8}}><Text style={scene.quiet}>Terms</Text></Pressable><Pressable accessibilityRole="link" onPress={()=>policy('privacy')} style={{padding:8}}><Text style={scene.quiet}>Privacy Policy</Text></Pressable></View>
 </>}>
 <Pressable accessibilityRole="button" accessibilityLabel={page<10?'Continue introduction':'See next introduction'} disabled={busy} onPress={advance} style={scene.center}>
  {page===1?<><LynxrGuy size={145} mood="sleep"/><Text style={[scene.title,{textAlign:'center',color:'#B62CA5'}]}>are you ready?</Text><Text style={scene.quiet}>tap to continue</Text></>:page<=9?<Text style={[page===4||page===6?scene.display:scene.title,{textAlign:'center',fontSize:page===4?72:page===6?80:40,color:page===4||page===5?'#DE401F':'#B62CA5'}]}>{words[page-2]}</Text>:<Text accessibilityRole="header" adjustsFontSizeToFit style={[scene.display,{fontSize:88,lineHeight:98,alignSelf:'center'}]}>{page===10?'LESS\nSCROLL\nMORE\nPOST':'LESS\nGUESS\nMORE\nFILM'}</Text>}
 </Pressable>
 </Scene>;
}
