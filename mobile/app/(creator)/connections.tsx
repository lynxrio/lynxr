import {useRef} from 'react';
import {useRouter} from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {useConnectedEvidence} from '../../src/connected-evidence';
import {canLink,useAccounts} from '../../src/redesign/Accounts';
import {ConnectedEvidence} from '../../src/redesign/ConnectedEvidence';
import {FlowScreen,FlowText} from '../../src/redesign/ui';
export default function ConnectionsScreen(){
 const router=useRouter();
 if(!canLink)return <FlowScreen title="Your accounts" detail="Linking accounts is unavailable in this version." onBack={()=>router.canGoBack()?router.back():router.dismissTo('/')}><FlowText>You can still write, film and save videos without linking one.</FlowText></FlowScreen>;
 return <EnabledConnectionsScreen/>;
}
function EnabledConnectionsScreen(){
 const router=useRouter(),latest=useRef<()=>Promise<unknown>>(async()=>{}),{api,view,busy,run,refresh,refreshing}=useAccounts({changed:()=>latest.current()}),evidence=useConnectedEvidence(api);
 latest.current=evidence.refresh;
 return <FlowScreen title="Your accounts" detail="Link the accounts you post from. Only ones you own." onBack={()=>{if(!busy){if(router.canGoBack())router.back();else router.dismissTo('/');}}} onRefresh={()=>{if(!busy){void refresh();void evidence.refresh();}}} refreshing={refreshing}>
  {view}
  <ConnectedEvidence {...evidence} busy={busy} refresh={()=>void evidence.refresh()} view={url=>void run(async()=>{await WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN});})} create={url=>router.push({pathname:'/create',params:{url}})}/>
  <FlowText quiet>We never ask for your tiktok or instagram password. Some links need tiktok or instagram’s approval first.</FlowText>
 </FlowScreen>;
}
