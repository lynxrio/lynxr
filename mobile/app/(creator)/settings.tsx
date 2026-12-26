import {deleteCloudAccount} from '../../src/delete-account';
import {studioNative} from '../../modules/lynxr-studio';
import {Feedback} from '../../src/Feedback';
import { CloudProfile } from '../../src/CloudProfile';
import { LookSetting } from '../../src/LookSetting';
import { AnalyticsSettings } from '../../src/analytics/Settings';
import { Text } from '../../src/ui';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { shareInbox } from '../../modules/lynxr-share-inbox';
import { useSession } from '../../src/auth';
import { canRequestDeletion, deletionPending, mobileApi, submissionOutbox } from '../../src/jobs';
import type { DeletionStatus } from '../../src/jobs';
import { client, storage } from '../../src/native-client';
import { PageLink } from '../../src/redesign/Pager';
import { brand } from '../../src/branding';
import { getHelp, openLink } from '../../src/help';
import { Button, ErrorText, Group, NavigationRow, Reveal, Screen, styles } from '../../src/ui';
export default function ProfileLink() { return <PageLink page="profile"/>; }
export function Settings() {
  const session=useSession()!;
  const router=useRouter();
  const storeRelease=process.env.EXPO_PUBLIC_APP_STORE_RELEASE==='1';
  const [deletedAccount,setDeletedAccount]=useState<string|null>(null);
  const cloudDeleted=deletedAccount===session.user.id;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [deletionStatus,setDeletionStatus]=useState<{owner:string;status:DeletionStatus}>({owner:session.user.id,status:'checking'});
  const [deletionCheckAttempt,setDeletionCheckAttempt]=useState(0);
  const [info,setInfo]=useState(false);
  const visibleDeletionStatus=deletionStatus.owner===session.user.id?deletionStatus.status:'checking';
  useEffect(()=>{
    let active=true;
    if(storeRelease){setDeletionStatus({owner:session.user.id,status:'clear'});return ()=>{active=false;};}
    setDeletionStatus({owner:session.user.id,status:'checking'});
    setError(null);
    void mobileApi(client!,session.user.id).snapshot().then(snapshot=>{
      if(active)setDeletionStatus({owner:session.user.id,status:deletionPending(snapshot)?'pending':'clear'});
    }).catch(e=>{
      if(active){setDeletionStatus({owner:session.user.id,status:'unavailable'});setError(e instanceof Error?e.message:'We couldn’t check if your account is being deleted. Try again.');}
    });
    return ()=>{active=false;};
  },[session.user.id,deletionCheckAttempt]);
  async function deletion() {
    setBusy(true); setError(null);
    try {
      if(storeRelease){
        if(!cloudDeleted){await deleteCloudAccount(client!,session.user.id);setDeletedAccount(session.user.id);}
        if(!studioNative)throw Error('Your account is deleted, but we couldn’t clear the videos on this phone. Delete the app to remove them.');
        await studioNative.deleteOwnerData(session.user.id);
        await shareInbox.deleteOwnerData(session.user.id);
        await shareInbox.setOwner(null);
        await submissionOutbox(storage,session.user.id).clear();
        await client!.auth.signOut({scope:'local'});
      }else{await mobileApi(client!,session.user.id).deletion();setDeletionStatus({owner:session.user.id,status:'pending'});}
    }
    catch(e) {setError((e as Error).message);} finally {setBusy(false);}
  }
  async function signOut() {
    setBusy(true); setError(null);
    try {
      await submissionOutbox(storage,session.user.id).clear();
      const {error}=await client!.auth.signOut({scope:'local'});
      if(error) throw new Error('We couldn’t sign you out. Check your connection and try again.');
    } catch(e) {setError((e as Error).message);} finally {setBusy(false);}
  }
  return <Screen bar contentStyle={{gap:28}} header={<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:8}}><Text accessibilityRole="header" style={[styles.h1,{fontSize:34,lineHeight:42}]}>You</Text>
      <Text own style={styles.dim}>{session.user.email}</Text></View>}>
    <ErrorText message={error}/>
    <CloudProfile key={session.user.id} owner={session.user.id}/>
    <Group>
      <NavigationRow label="Your niches and weekly goal" icon="target" onPress={()=>router.push('/onboarding')}/>
      <NavigationRow label="Tiktok and instagram" icon="link" onPress={()=>router.push('/connections')}/>
      <NavigationRow label="Your plan" icon="chart.bar" onPress={()=>router.push('/plan')}/>
    </Group>
    <LookSetting/>
    <Group>
      <NavigationRow label="Get help" icon="questionmark.circle" onPress={()=>void getHelp()}/>
      <NavigationRow label="Privacy policy" icon="hand.raised" onPress={()=>void openLink(brand.privacy)}/>
      <NavigationRow label="Terms of service" icon="doc.text" onPress={()=>void openLink('https://lynxr.io/terms/')}/>
      <NavigationRow label="About this app" icon="info.circle" onPress={()=>setInfo(!info)}/>
      <Reveal on={info}>{info && <View style={{gap:4,paddingVertical:14}}>
        <Text style={styles.body}>Version {Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? 'unknown'} ({Constants.nativeBuildVersion ?? Constants.expoConfig?.ios?.buildNumber ?? 'unknown'})</Text>
        {process.env.EXPO_PUBLIC_LOCAL_TEST === '1' && <Text style={styles.dim}>Test version. Example accounts only, and no real scripts get written.</Text>}
        <Text style={styles.dim}>Videos you film are kept on this phone.</Text>
      </View>}</Reveal>
      <Feedback key={session.user.id} owner={session.user.id}/>
    </Group>
    <AnalyticsSettings />
    <Button secondary label="Sign out" disabled={busy} onPress={()=>void signOut()}/>
    <View style={{gap:12,marginTop:12}}>
      <Text style={styles.h2}>Delete account</Text>
      {storeRelease ? <Text own style={styles.dim}>This permanently deletes your lynxr account, your scripts and the personal data tied to them, then removes this account’s recordings and finished videos from this phone. It deletes your account on the website too. Videos you saved to Photos or shared to another app stay there.</Text> : <Text own style={styles.dim}>This asks us to permanently delete your whole lynxr account and the personal data tied to it, including your account on the website. We do it by hand within 30 days and email you when it’s done, so it isn’t instant. New scripts are turned off as soon as you ask.</Text>}
      {storeRelease ? <Button secondary label={cloudDeleted?'Finish clearing this phone':'Delete my account'} disabled={busy} busy={busy} onPress={()=>Alert.alert('delete your account for good?', 'This deletes your scripts and this account’s videos on this phone. It can’t be undone. Videos you already saved outside lynxr stay there.',[{text:'keep account',style:'cancel'},{text:'delete for good',style:'destructive',onPress:()=>void deletion()}])}/> : visibleDeletionStatus==='checking' ? <Text style={styles.dim}>Checking your account…</Text> :
      visibleDeletionStatus==='pending' ? <Text accessibilityLiveRegion="polite" style={styles.body}>We got your request to delete your account. You can sign out now. Questions? Tap get help.</Text> :
      visibleDeletionStatus==='unavailable' ? <>
        <Text style={styles.dim}>We can’t tell if you already asked to delete your account. Check again before you ask.</Text>
        <Button secondary label="Check again" disabled={busy} onPress={()=>setDeletionCheckAttempt(attempt=>attempt+1)}/>
      </> :
      <Button secondary label="Ask to delete my account" disabled={busy||!canRequestDeletion(visibleDeletionStatus)} onPress={()=>Alert.alert('delete your lynxr account?', 'This deletes your account on the website too. Your scripts and account are removed for good once we finish.',[{text:'keep account',style:'cancel'},{text:'ask to delete',style:'destructive',onPress:()=>void deletion()}])}/>}
    </View>
  </Screen>;
}
