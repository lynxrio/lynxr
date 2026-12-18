import {deleteCloudAccount} from '../../src/delete-account';
import {studioNative} from '../../modules/lynxr-studio';
import {Feedback} from '../../src/Feedback';
import { CloudProfile } from '../../src/CloudProfile';
import { AnalyticsSettings } from '../../src/analytics/Settings';
import { Text } from '../../src/ui';
import { useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { shareInbox } from '../../modules/lynxr-share-inbox';
import { useSession } from '../../src/auth';
import { canRequestDeletion, deletionPending, mobileApi, submissionOutbox } from '../../src/jobs';
import type { DeletionStatus } from '../../src/jobs';
import { client, storage } from '../../src/native-client';
import { brand } from '../../src/branding';
import { Back, Button, Disclosure, ErrorText, NavigationRow, Screen, styles } from '../../src/ui';
export default function Settings() {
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
      if(active){setDeletionStatus({owner:session.user.id,status:'unavailable'});setError(e instanceof Error?e.message:'Couldn’t verify account deletion status. Try again.');}
    });
    return ()=>{active=false;};
  },[session.user.id,deletionCheckAttempt]);
  async function deletion() {
    setBusy(true); setError(null);
    try {
      if(storeRelease){
        if(!cloudDeleted){await deleteCloudAccount(client!,session.user.id);setDeletedAccount(session.user.id);}
        if(!studioNative)throw Error('Cloud account deleted. Local Studio cleanup is unavailable; remove this app to clear its local data.');
        await studioNative.deleteOwnerData(session.user.id);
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
      await shareInbox.setOwner(null);
      await submissionOutbox(storage,session.user.id).clear();
      const {error}=await client!.auth.signOut({scope:'local'});
      if(error) throw new Error('Couldn’t sign out. Check your connection and try again.');
    } catch(e) {setError((e as Error).message);} finally {setBusy(false);}
  }
  return <Screen>
    <Back onPress={()=>router.replace('/')}/>
    <Text accessibilityRole="header" style={styles.h1}>Settings</Text>
    <Text style={styles.body}>{session.user.email}</Text>
    <ErrorText message={error}/>
    <CloudProfile key={session.user.id} owner={session.user.id}/>
    <Text style={styles.kicker}>Workspace</Text>
    <NavigationRow label="Brands" icon="tag" onPress={()=>router.push('/brands')}/>
    <NavigationRow label="Plan and usage" icon="chart.bar" onPress={()=>router.push('/plan')}/>
    <Text style={styles.kicker}>Help & privacy</Text>
    <NavigationRow label="Privacy policy" icon="hand.raised" onPress={()=>void Linking.openURL(brand.privacy)}/>
    <NavigationRow label="Contact support" icon="questionmark.circle" onPress={()=>void Linking.openURL(brand.support)}/>
    <NavigationRow label="App information" icon="info.circle" onPress={()=>setInfo(!info)}/>
    {info && <View style={styles.card}>
      <Text style={styles.body}>Version {Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? 'unknown'} · build {Constants.nativeBuildVersion ?? Constants.expoConfig?.ios?.buildNumber ?? 'unknown'}</Text>
      <Text style={styles.dim}>{process.env.EXPO_PUBLIC_LOCAL_TEST === '1' ? 'Isolated environment · example accounts · real generation disconnected' : 'Configured service · capability availability is controlled by the server'}</Text>
      <Text style={styles.dim}>Recording projects are stored on this device. App information contains no account credentials.</Text>
    </View>}
    <Disclosure label="Connected accounts" detail="Instagram and TikTok · not connected"><View style={styles.card}>
      <Text style={styles.body}>Instagram · not connected</Text>
      <Text style={styles.body}>TikTok · not connected</Text>
      <Text style={styles.dim}>Account connection and direct publishing aren’t configured yet. You can share a finished MP4 and choose your account in the destination app.</Text>
      <Text style={styles.dim}>Lynxr holds no Instagram or TikTok grant to disconnect. Manage any sharing permissions in the destination app.</Text>
    </View></Disclosure>
    <Feedback key={session.user.id} owner={session.user.id}/>
    <AnalyticsSettings />
    <Button secondary label="Sign out" disabled={busy} onPress={()=>void signOut()}/>
    <Text style={styles.h2}>Delete account</Text>
    {storeRelease ? <Text style={styles.body}>Permanently delete your Lynxr cloud account, scripts and associated personal data, then remove this account’s local Studio recordings and exports. This also deletes your web account. Copies you saved to Photos or shared to another app remain there.</Text> : <Text style={styles.body}>Request permanent deletion of your entire Lynxr account and associated personal data, including your web account. Fulfillment is manual, within 30 days; we’ll confirm completion by email. This is a deletion request, not immediate deletion. New mobile generation is disabled once requested.</Text>}
    {storeRelease ? <Button secondary label={cloudDeleted?'Finish removing local data':'Delete account permanently'} disabled={busy} busy={busy} onPress={()=>Alert.alert('Permanently delete your account?', 'This deletes your cloud scripts and this account’s local Studio media. It cannot be undone. Exports already saved outside Lynxr remain there.',[{text:'Keep account',style:'cancel'},{text:'Delete permanently',style:'destructive',onPress:()=>void deletion()}])}/> : visibleDeletionStatus==='checking' ? <Text style={styles.dim}>Checking account deletion status…</Text> :
    visibleDeletionStatus==='pending' ? <Text accessibilityLiveRegion="polite" style={styles.body}>Deletion requested. You may sign out now. Contact support if you have questions.</Text> :
    visibleDeletionStatus==='unavailable' ? <>
      <Text style={styles.dim}>Deletion status is unavailable. Verify it before making another request.</Text>
      <Button secondary label="Retry status check" disabled={busy} onPress={()=>setDeletionCheckAttempt(attempt=>attempt+1)}/>
    </> :
    <Button secondary label="Request account deletion" disabled={busy||!canRequestDeletion(visibleDeletionStatus)} onPress={()=>Alert.alert('Delete your Lynxr account?', 'This affects your web account too. Your scripts and account will be permanently removed during fulfillment.',[{text:'Keep account',style:'cancel'},{text:'Request deletion',style:'destructive',onPress:()=>void deletion()}])}/>}
  </Screen>;
}
