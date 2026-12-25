import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { readProfile } from '../../shared/creator-profile';
import { useLibrary } from './library';
import { client } from './native-client';
import { productApi } from './product-api';
import { Avatar } from './redesign/Avatar';
import { studioService } from './studio/service';
import { useCloudDocument } from './use-cloud-document';
import { Button, ErrorText, Field, Press, styles, Text } from './ui';

export function CloudProfile({owner}:{owner:string}) {
  const cloud=useCloudDocument(owner);
  const [draft,setDraft]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  const [expected,setExpected]=useState<string|null>(null);
  const library=useLibrary(),api=useMemo(()=>productApi(client!,owner),[owner]);
  const [choosing,setChoosing]=useState(false),[photoError,setPhotoError]=useState<string|null>(null);
  let photo:string|null=null;
  try{photo=cloud.row?readProfile(cloud.row.data).avatar??null:null;}catch{/* an unreadable profile keeps the plain picture */}
  async function choosePhoto(){
    if(choosing||!cloud.row)return;setChoosing(true);setPhotoError(null);
    try{
      const avatar=await studioService(owner).chooseAvatar();if(!avatar)return;
      await api.profileSave({avatar},cloud.row.updated_at??null);await cloud.reload();await library.refresh();
    }catch(e){setPhotoError(e instanceof Error?e.message:'That photo didn’t save. Try again.');}
    finally{setChoosing(false);}
  }
  const photoOff=choosing||cloud.busy||!cloud.row||draft!==null;
  return <View style={{gap:8}}>
    <View style={{flexDirection:'row',alignItems:'flex-end',gap:16,paddingTop:14,paddingBottom:10}}>
      <Press accessible={false} disabled={photoOff} onPress={()=>void choosePhoto()}><Avatar photo={photo} size={84}/></Press>
      <View style={{flex:1,alignItems:'flex-start',justifyContent:'center',height:84}}><Button secondary compact busy={choosing} disabled={photoOff} label={photo?'Change picture':'Add your picture'} onPress={()=>void choosePhoto()}/></View>
    </View>
    <ErrorText message={photoError}/>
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
      {draft===null&&!!cloud.error&&<View style={{alignItems:'flex-start'}}><Button secondary compact label="Try again" disabled={cloud.busy} onPress={()=>void cloud.reload()}/></View>}
      {saved && <Text accessibilityLiveRegion="polite" style={styles.dim}>Saved. It’s on the website too.</Text>}
    </>}
  </View>;
}
