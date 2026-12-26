import { useState } from 'react';
import { View } from 'react-native';
import { useCloudDocument } from './use-cloud-document';
import { Button, ErrorText, Field, styles, Text } from './ui';

export function CloudProfile({owner}:{owner:string}) {
  const cloud=useCloudDocument(owner);
  const [draft,setDraft]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  const [expected,setExpected]=useState<string|null>(null);
  return <View style={{gap:8}}>
    <Text style={styles.kicker}>Your name</Text>
    {cloud.loading&&!cloud.row ? <Text style={styles.dim}>Getting your name…</Text> : <>
      <Field accessibilityLabel="Your name" placeholder="what should we call you?" value={draft??cloud.row?.data.name??''} maxLength={120}
        editable={!cloud.busy} onChangeText={v=>{if(draft===null)setExpected(cloud.row?.updated_at??null);setDraft(v);setSaved(false);}}/>
      <ErrorText message={cloud.error}/>
      {draft!==null&&<View style={{flexDirection:'row',gap:8}}>
        <Button compact busy={cloud.busy} label="Save name" disabled={cloud.busy||!!cloud.error}
          onPress={()=>void cloud.save({kind:'profile',name:draft??''},expected).then(ok=>{if(ok){setDraft(null);setSaved(true);}})}/>
        <Button quiet compact label="Undo" accessibilityLabel="Undo name change" disabled={cloud.busy} onPress={()=>{setDraft(null);setSaved(false);void cloud.reload();}}/>
      </View>}
      {!!cloud.error&&<View style={{alignItems:'flex-start'}}><Button secondary compact label="Try again" disabled={cloud.busy} onPress={()=>void cloud.reload().then(row=>{if(row)setExpected(row.updated_at??null);})}/></View>}
      {saved && <Text accessibilityLiveRegion="polite" style={styles.dim}>Saved. It’s on the website too.</Text>}
    </>}
  </View>;
}
