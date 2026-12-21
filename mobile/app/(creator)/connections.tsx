import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,Switch,View} from 'react-native';
import {useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useSession} from '../../src/auth';
import {backendUrl,client,publishableKey} from '../../src/native-client';
import {socialApi,type Connections,type SocialPlatform} from '../../src/social-api';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {ConnectedEvidence} from '../../src/redesign/ConnectedEvidence';
import {Choice,FlowButton,FlowError,FlowField,FlowScreen,FlowText,flowStyles} from '../../src/redesign/ui';
export default function ConnectionsScreen(){
 const router=useRouter();
 if(process.env.EXPO_PUBLIC_APP_STORE_RELEASE==='1')return <FlowScreen title="Your accounts." detail="Account connections are unavailable in this version." footer={<FlowButton secondary label="Back" onPress={()=>router.canGoBack()?router.back():router.replace('/')}/>}><FlowText>You can create scripts, record and export without connecting a social account.</FlowText></FlowScreen>;
 return <EnabledConnectionsScreen/>;
}
function EnabledConnectionsScreen(){
 const owner=useSession()!.user.id,router=useRouter(),api=useMemo(()=>socialApi(client!,owner,backendUrl,publishableKey),[owner]);
 const evidence=useConnectedEvidence(api);
 const alive=useRef(true),lock=useRef(false),generation=useRef(0);
 const [data,setData]=useState<Connections|null>(null),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[p,setP]=useState<SocialPlatform>('instagram'),[h,setH]=useState(''),[consent,setConsent]=useState(false);
 async function refresh(){const n=++generation.current;setLoading(true);try{const next=await api.connections();if(alive.current&&n===generation.current){setData(next);setError(null);}}catch(e){if(alive.current&&n===generation.current)setError(e instanceof Error?e.message:'Couldn’t load account connections.');}finally{if(alive.current&&n===generation.current)setLoading(false);}}
 useEffect(()=>{alive.current=true;void refresh();const sub=AppState.addEventListener('change',s=>{if(s==='active'&&!lock.current)void refresh();});return()=>{alive.current=false;generation.current++;sub.remove();};},[api]);
 async function run(action:()=>Promise<unknown>,message?:string){if(lock.current)return;lock.current=true;setBusy(true);setError(null);setNotice(null);try{await action();if(!alive.current)return;if(message)setNotice(message);await refresh();await evidence.refresh();}catch(e){if(alive.current)setError(e instanceof Error?e.message:'Couldn’t complete this account action.');}finally{lock.current=false;if(alive.current)setBusy(false);}}
 function confirm(title:string,detail:string,action:()=>Promise<unknown>){Alert.alert(title,detail,[{text:'Cancel',style:'cancel'},{text:'Confirm',style:'destructive',onPress:()=>void run(action)}]);}
 return <FlowScreen title="Your accounts." detail="Only accounts you own. Verification and OAuth authorization are separate steps." footer={<FlowButton secondary label="Back" onPress={()=>router.canGoBack()?router.back():router.replace('/')} disabled={busy}/>}>
  <FlowError message={error}/>{notice&&<FlowText>{notice}</FlowText>}{loading&&<FlowText>Checking connection status…</FlowText>}
  <FlowButton secondary label="Refresh account status" disabled={busy||loading} onPress={()=>void refresh()}/>
  {data&&<>
   {data.profiles.map(profile=>{const c=data.connected.find(c=>c.platform===profile.platform&&c.handle===profile.handle);return <View style={flowStyles.card} key={profile.platform+profile.handle}>
    <FlowText>{profile.platform} · @{profile.handle}</FlowText>
    <FlowText quiet>{profile.verified_at?'Profile verified.':`Place ${profile.verify_code} in your public bio, then request verification. Verification depends on the processing service; it is not immediate.`}</FlowText>
    <FlowText>{c?.status==='active'?`Connected since ${new Date(c.since).toLocaleDateString()}`:c?'Access needs reconnection.':'No OAuth connection.'}</FlowText>
    {!profile.verified_at&&<FlowButton secondary label="Request bio verification" disabled={busy||!!error} onPress={()=>void run(()=>api.check(profile.platform,profile.handle),'Verification requested. Refresh later to check the result.')}/>}
    {profile.verified_at&&data.platforms[profile.platform]&&c?.status!=='active'&&<FlowButton label={c?'Reconnect':'Connect securely'} disabled={busy||!!error} onPress={()=>void run(async()=>{const url=await api.start(profile.platform,profile.handle);if(alive.current)await WebBrowser.openBrowserAsync(url);},'Authorization window closed. Connection status is checked with Lynxr; closing the browser does not prove success.')}/>}
    {!data.platforms[profile.platform]&&<FlowText quiet>OAuth connection is not currently offered by the server for this platform.</FlowText>}
    {c?.status==='active'&&c.provider_api==='tiktok_display_v2'&&<>
     <FlowText quiet>Read your authorized public video counts. No watch-time, retention, publishing or model-training permission is implied.</FlowText>
     <FlowButton secondary label="Sync my TikTok videos and counts" disabled={busy||!!error} onPress={()=>void run(async()=>{const result=await api.sync(profile.platform,profile.handle);if(alive.current)setNotice(result.cached?'Recent saved observations retained with their original timestamp.':'Account observations synchronized.');})}/>
    </>}
    {c&&<FlowButton secondary label="Disconnect OAuth access" disabled={busy||!!error} onPress={()=>confirm('Disconnect account?','This deletes the stored grant and figures obtained with it. It does not delete your social account.',async()=>{const r=await api.disconnect(profile.platform,profile.handle);if(alive.current)setNotice(r.remoteRevocation==='confirmed'?'Disconnected and provider revocation confirmed.':'Lynxr removed the grant and private observations. Remote revocation was not confirmed; remove Lynxr from your platform’s connected apps if it still appears.');})}/>}
    <FlowButton secondary label="Remove profile and tracking data" disabled={busy||!!error} onPress={()=>confirm('Remove profile?','Lynxr will remove this profile and its tracked data. Your Instagram or TikTok account is unchanged.',()=>api.remove(profile.platform,profile.handle))}/>
   </View>;})}
   {data.profiles.length===0&&<FlowText>No accounts added yet.</FlowText>}
   {data.profiles.length<4&&<View style={flowStyles.card}><FlowText>Add your public profile</FlowText><View style={flowStyles.row}>{(['instagram','tiktok'] as const).map(v=><Choice key={v} label={v} selected={p===v} disabled={busy} onPress={()=>setP(v)}/>)}</View>
    <FlowField label="Public username" autoCapitalize="none" autoCorrect={false} value={h} onChangeText={setH} maxLength={31} editable={!busy}/>
    <View style={flowStyles.row}><View style={{flex:1}}><FlowText quiet>I own this account and authorize Lynxr to verify it and track my public content and performance. This does not authorize model training or public sharing.</FlowText></View><Switch accessibilityLabel="Authorize public account verification and tracking" value={consent} onValueChange={setConsent} disabled={busy}/></View>
    <FlowButton label="Add profile" disabled={busy||!!error||!consent||!h.trim()} onPress={()=>void run(async()=>{await api.add(p,h.trim().replace(/^@/,'').toLowerCase(),consent);if(alive.current){setH('');setConsent(false);}})}/>
   </View>}
  </>}
  <ConnectedEvidence {...evidence} busy={busy} refresh={()=>void evidence.refresh()} view={url=>void run(async()=>{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});})} create={url=>router.push({pathname:'/create',params:{url}})}/>
  <FlowText quiet>Some account connections require platform approval. Only connections currently offered by Lynxr are available. Your platform password is never requested by Lynxr.</FlowText>
 </FlowScreen>;
}
