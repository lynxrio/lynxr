import { useState } from 'react';
import { View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import type { BrandFields } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { useLibrary } from '../../src/library';
import { useCloudDocument } from '../../src/use-cloud-document';
import { Back,Button,ErrorText,Field,LoadingCard,Screen,styles,Text } from '../../src/ui';

export default function Brands() {
  const owner=useSession()!.user.id;
  return <BrandWorkspace key={owner} owner={owner}/>;
}

function BrandWorkspace({owner}:{owner:string}) {
  const router=useRouter();
  const cloud=useCloudDocument(owner),library=useLibrary();
  const [edit,setEdit]=useState<{id:string;create:boolean;expected:string|null;fields:BrandFields}|null>(null);
  const [saved,setSaved]=useState(false);
  const brands=(Array.isArray(cloud.row?.data.brands)?cloud.row.data.brands:[]) as ({id:string}&BrandFields)[];
  return <Screen>
    <Back onPress={()=>router.replace('/')}/>
    <Text accessibilityRole="header" style={styles.h1}>Brands</Text>
    <Text style={styles.dim}>Your cloud brands are shared with the web application.</Text>
    <ErrorText message={cloud.error}/>
    {cloud.loading?<LoadingCard label="Loading your brands…"/>:<>
      {!brands.length&&<Text style={styles.dim}>No brands yet. Add the company you want to write for.</Text>}
      {brands.map(b=><Button key={b.id} secondary label={'Edit brand '+(b.name||'Untitled brand')} disabled={cloud.busy}
        onPress={()=>{setSaved(false);setEdit({id:b.id,create:false,expected:cloud.row?.updated_at??null,fields:Object.fromEntries(['name','site','description','objective','niche'].map(k=>[k,b[k as keyof BrandFields]??'']))});}}/>)}
      <Button secondary label="Add cloud brand" disabled={cloud.busy||!!cloud.error}
        onPress={()=>{setSaved(false);setEdit({id:randomUUID(),create:true,expected:cloud.row?.updated_at??null,fields:{name:'',site:'',description:'',objective:'',niche:''}});}}/>
      {edit&&<View style={styles.card}>
        <Text style={styles.h2}>{edit.create?'New brand':'Brand details'}</Text>
        {(['name','site','description','objective','niche'] as const).map(field=><View key={field} style={styles.spread}>
          <Text style={styles.kicker}>{field}</Text>
          <Field accessibilityLabel={'Cloud brand '+field} value={edit.fields[field]??''} maxLength={field==='name'?120:4000}
            multiline={field==='description'||field==='objective'} editable={!cloud.busy}
            onChangeText={v=>setEdit({...edit,fields:{...edit.fields,[field]:v}})}/>
        </View>)}
        <Button busy={cloud.busy} label={cloud.busy?'Saving brand…':'Save cloud brand'} disabled={cloud.busy||!edit.fields.name?.trim()||!!cloud.error}
          onPress={()=>void cloud.save({kind:'brand',id:edit.id,create:edit.create,fields:edit.fields},edit.expected).then(async ok=>{if(ok){setEdit(null);setSaved(true);await library.refresh();}})}/>
        <Button secondary label="Keep draft and reload latest" disabled={cloud.busy} onPress={()=>void cloud.reload()}/>
        {cloud.error&&<Text style={styles.dim}>Your draft is retained. After reloading, reopen the brand to review the latest fields before saving.</Text>}
        <Button secondary compact label="Cancel brand edit" disabled={cloud.busy} onPress={()=>setEdit(null)}/>
      </View>}
      {saved&&<Text accessibilityLiveRegion="polite" style={styles.dim}>Brand saved to your web and mobile workspace.</Text>}
      <Button secondary compact label="Refresh brands" disabled={cloud.busy} onPress={()=>void cloud.reload()}/>
    </>}
  </Screen>;
}
