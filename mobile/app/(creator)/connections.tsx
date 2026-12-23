import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,View} from 'react-native';
import {useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useSession} from '../../src/auth';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {socialApi,type Connections,type SocialPlatform} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {ConnectedEvidence} from '../../src/redesign/ConnectedEvidence';
import {Agree,Choice,FlowButton,FlowError,FlowField,FlowScreen,FlowText,More,flowStyles} from '../../src/redesign/ui';
import {color,LoadingCard,Text,styles} from '../../src/ui';
const named=(p:SocialPlatform)=>p==='tiktok'?'TikTok':'Instagram';
export default function ConnectionsScreen(){
 const router=useRouter();
 if(process.env.EXPO_PUBLIC_APP_STORE_RELEASE==='1')return <FlowScreen title="Your accounts" detail="Linking accounts is unavailable in this version." onBack={()=>router.canGoBack()?router.back():router.replace('/')}><FlowText>You can still write, film and save videos without linking one.</FlowText></FlowScreen>;
 return <EnabledConnectionsScreen/>;
}
function EnabledConnectionsScreen(){
 const owner=useSession()!.user.id,router=useRouter(),api=useMemo(()=>socialApi(client!,owner,backendUrl,publishableKey),[owner]);
 const evidence=useConnectedEvidence(api);
 const alive=useRef(true),lock=useRef(false),generation=useRef(0);
 const [data,setData]=useState<Connections|null>(null),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[p,setP]=useState<SocialPlatform>('instagram'),[h,setH]=useState(''),[consent,setConsent]=useState(false);
 async function refresh(){const n=++generation.current;setLoading(true);try{const next=await api.connections();if(alive.current&&n===generation.current){setData(next);setError(null);}}catch(e){if(alive.current&&n===generation.current)setError(e instanceof Error?e.message:'We couldn’t load your accounts. Pull down to try again.');}finally{if(alive.current&&n===generation.current)setLoading(false);}}
 useEffect(()=>{alive.current=true;void refresh();const sub=AppState.addEventListener('change',s=>{if(s==='active'&&!lock.current)void refresh();});return()=>{alive.current=false;generation.current++;sub.remove();};},[api]);
 async function run(action:()=>Promise<unknown>,message?:string){if(lock.current)return;lock.current=true;setBusy(true);setError(null);setNotice(null);try{await action();if(!alive.current)return;if(message)setNotice(message);await refresh();await evidence.refresh();}catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t work. Try again.');}finally{lock.current=false;if(alive.current)setBusy(false);}}
 function confirm(title:string,detail:string,verb:string,action:()=>Promise<unknown>){Alert.alert(title,detail,[{text:'cancel',style:'cancel'},{text:verb,style:'destructive',onPress:()=>void run(action)}]);}
 const off=busy||!!error;
 return <FlowScreen title="Your accounts" detail="Link the accounts you post from. Only ones you own." onBack={()=>{if(!busy){if(router.canGoBack())router.back();else router.replace('/');}}} onRefresh={()=>{if(!busy){void refresh();void evidence.refresh();}}} refreshing={loading&&!!data}>
  <FlowError message={error}/>{notice&&<Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text>}{loading&&!data&&<LoadingCard label="Checking your accounts…"/>}
  {data&&<>
   {data.profiles.map(profile=>{
    const c=data.connected.find(c=>c.platform===profile.platform&&c.handle===profile.handle),offered=data.platforms[profile.platform],site=named(profile.platform);
    return <View style={{gap:12,paddingBottom:20,borderBottomWidth:1,borderBottomColor:color.edge}} key={profile.platform+profile.handle}>
     <View style={{gap:2}}><Text own style={styles.h2}>@{profile.handle}</Text>
      <FlowText quiet>{site} · {!profile.verified_at?'not confirmed yet':c?.status==='active'?`linked since ${new Date(c.since).toLocaleDateString()}`:c?'needs linking again':'confirmed yours, not linked'}</FlowText></View>
     {!profile.verified_at&&<>
      <View style={{gap:8}}>
       <FlowText>1. Put this code in your public bio</FlowText>
       <View style={{alignSelf:'flex-start',backgroundColor:color.panel,borderRadius:18,paddingHorizontal:18,paddingVertical:12}}><Text own selectable accessibilityLabel={`Bio code ${profile.verify_code}`} style={styles.h2}>{profile.verify_code}</Text></View>
       <FlowText>2. Come back and tap check</FlowText>
       <FlowText quiet>It isn’t instant. Leave the code in until this says confirmed.</FlowText>
      </View>
      <FlowButton label="Check my bio" disabled={off} onPress={()=>void run(()=>api.check(profile.platform,profile.handle),'We’ll check it. Pull down in a bit to see if it worked.')}/>
     </>}
     {profile.verified_at&&offered&&c?.status!=='active'&&<FlowButton label={c?`Link ${site} again`:`Link ${site}`} disabled={off} onPress={()=>void run(async()=>{const url=await api.start(profile.platform,profile.handle);if(alive.current)await WebBrowser.openBrowserAsync(url);},'If you finished signing in, it shows as linked here. If it doesn’t, try again.')}/>}
     {!offered&&<FlowText quiet>Linking {site} isn’t available yet.</FlowText>}
     {c?.status==='active'&&c.provider_api==='tiktok_display_v2'&&<>
      <FlowButton secondary label="Update my numbers" disabled={off} onPress={()=>void run(async()=>{const result=await api.sync(profile.platform,profile.handle);if(alive.current)setNotice(result.cached?'These are your latest saved numbers. We checked not long ago.':'Your numbers are up to date.');})}/>
      <FlowText quiet>This reads the counts on your public videos. It doesn’t include watch time, and it doesn’t let us post for you or train AI on your videos.</FlowText>
     </>}
     <More label="Unlink or remove">
      <View style={{gap:8}}>
       {c&&<FlowButton secondary label={`Unlink ${site}`} disabled={off} onPress={()=>confirm(`unlink ${site}?`,`This deletes our access and the numbers we got with it. It doesn’t delete your ${site} account.`,'unlink',async()=>{const r=await api.disconnect(profile.platform,profile.handle);if(alive.current)setNotice(r.remoteRevocation==='confirmed'?`Unlinked, and ${site} confirmed it.`:`We deleted our access and your private numbers, but ${site} didn’t confirm it. If lynxr still shows in your connected apps there, remove it.`);})}/>}
       <FlowButton secondary label="Remove this account" disabled={off} onPress={()=>confirm('remove this account?',`lynxr removes this account and the numbers we tracked for it. Your ${site} account doesn’t change.`,'remove',()=>api.remove(profile.platform,profile.handle))}/>
      </View>
     </More>
    </View>;})}
   {data.profiles.length===0&&<FlowText quiet>No accounts added yet.</FlowText>}
   {data.profiles.length<4&&<View style={{gap:14}}><Text style={styles.h2}>{data.profiles.length?'Add another':'Add your account'}</Text>
    <View style={flowStyles.row}>{(['instagram','tiktok'] as const).map(v=><Choice key={v} label={named(v)} selected={p===v} disabled={busy} onPress={()=>setP(v)}/>)}</View>
    <FlowField label="Your username" placeholder="@you" autoCapitalize="none" autoCorrect={false} value={h} onChangeText={setH} maxLength={31} editable={!busy}/>
    <Agree label="Authorize public account verification and tracking" value={consent} onChange={setConsent} disabled={busy}>I own this account and authorize lynxr to verify it and track my public content and performance. This does not authorize model training or public sharing.</Agree>
    <FlowButton secondary={data.profiles.length>0} label="Add account" disabled={off||!consent||!h.trim()} onPress={()=>void run(async()=>{await api.add(p,h.trim().replace(/^@/,'').toLowerCase(),consent);if(alive.current){setH('');setConsent(false);}})}/>
   </View>}
  </>}
  <ConnectedEvidence {...evidence} busy={busy} refresh={()=>void evidence.refresh()} view={url=>void run(async()=>{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});})} create={url=>router.push({pathname:'/create',params:{url}})}/>
  <FlowText quiet>We never ask for your tiktok or instagram password. Some links need tiktok or instagram’s approval first.</FlowText>
 </FlowScreen>;
}
