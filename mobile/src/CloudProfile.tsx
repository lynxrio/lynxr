import { useState } from 'react';
import { View } from 'react-native';
import { useCloudDocument } from './use-cloud-document';
import { Button, ErrorText, Field, styles, Text } from './ui';

export function CloudProfile({owner}:{owner:string}) {
  const cloud=useCloudDocument(owner);
  const [draft,setDraft]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  const [expected,setExpected]=useState<string|null>(null);
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.h2}>Your name</Text>
    {cloud.loading ? <Text style={styles.dim}>Loading account settings…</Text> : <>
      <ErrorText message={cloud.error}/>
      {!cloud.row?.data.name && <Text style={styles.dim}>Add the name you use on Lynxr.</Text>}
      <Field accessibilityLabel="Your name" value={draft??cloud.row?.data.name??''} maxLength={120}
        editable={!cloud.busy} onChangeText={v=>{if(draft===null)setExpected(cloud.row?.updated_at??null);setDraft(v);setSaved(false);}}/>
      <Button secondary label={cloud.busy?'Saving name…':'Save name'} disabled={cloud.busy||!!cloud.error||draft===null}
        onPress={()=>void cloud.save({kind:'profile',name:draft??''},expected).then(ok=>{if(ok){setDraft(null);setSaved(true);}})}/>
      {saved && <Text accessibilityLiveRegion="polite" style={styles.dim}>Name saved to your web and mobile account.</Text>}
      {draft!==null&&<Button secondary compact label="Discard name draft and load latest" disabled={cloud.busy} onPress={()=>{setDraft(null);setSaved(false);void cloud.reload();}}/>}
      <Button secondary compact label="Reload account settings" disabled={cloud.busy} onPress={()=>void cloud.reload()}/>
    </>}
  </View>;
}
