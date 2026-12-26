import {openPage} from '../../src/redesign/pages';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { BrandFields } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { useLibrary } from '../../src/library';
import { useCloudDocument } from '../../src/use-cloud-document';
import { Back,Button,ErrorText,Field,LoadingCard,NavigationRow,Screen,styles,Text } from '../../src/ui';

const fields=[['name','Name','their name'],['site','Website','theirsite.com'],['description','What they do','what they make and who buys it'],['objective','What they want','more sales, more signups…'],['niche','Niche','skincare, fitness…']] as const;
export default function Brands() {
  const owner=useSession()!.user.id;
  return <BrandWorkspace key={owner} owner={owner}/>;
}

function BrandWorkspace({owner}:{owner:string}) {
  const router=useRouter(),{edit:asked}=useLocalSearchParams<{edit?:string}>();
  const cloud=useCloudDocument(owner),library=useLibrary();
  const [edit,setEdit]=useState<{id:string;create:boolean;expected:string|null;fields:BrandFields}|null>(null);
  const [saved,setSaved]=useState(false);
  const brands=(Array.isArray(cloud.row?.data.brands)?cloud.row.data.brands:[]) as ({id:string}&BrandFields)[];
  const start=(next:NonNullable<typeof edit>)=>{setSaved(false);setEdit(next);};
  const add=()=>start({id:randomUUID(),create:true,expected:cloud.row?.updated_at??null,fields:{name:'',site:'',description:'',objective:'',niche:''}});
  const change=(b:{id:string}&BrandFields)=>start({id:b.id,create:false,expected:cloud.row?.updated_at??null,fields:Object.fromEntries(['name','site','description','objective','niche'].map(k=>[k,b[k as keyof BrandFields]??'']))});
  const leave=()=>router.canGoBack()?router.back():openPage(router,'library');
  // Opened from library for one brand: straight to its form, and straight back after.
  const opened=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    if(!asked||opened.current||cloud.loading||!cloud.row&&asked!=='new')return;
    opened.current=true;
    if(asked==='new')add();else{const b=brands.find(b=>b.id===asked);if(b)change(b);}
  },[asked,cloud.loading,cloud.row]);
  return <Screen scrollKey={edit?.id??'list'} onRefresh={edit?undefined:()=>{if(!cloud.busy)void cloud.reload();}} refreshing={cloud.loading&&!!cloud.row}
    header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label={edit?'Cancel brand edit':'Back'} disabled={cloud.busy} onPress={()=>edit&&!asked?setEdit(null):leave()}/></View>}
    footer={cloud.loading&&!edit?undefined:<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:8,gap:4}}>
      {edit?<>
        <Button busy={cloud.busy} label="Save brand" disabled={cloud.busy||!edit.fields.name?.trim()||!!cloud.error}
          onPress={()=>void cloud.save({kind:'brand',id:edit.id,create:edit.create,fields:edit.fields},edit.expected).then(async ok=>{if(ok){if(!asked){setEdit(null);setSaved(true);}await library.refresh();if(asked&&alive.current)leave();}})}/>
        {cloud.error&&<Button quiet label="Get the latest, keep my edits" disabled={cloud.busy} onPress={()=>void cloud.reload().then(row=>{if(row)setEdit(e=>e&&{...e,expected:row.updated_at??null});})}/>}
      </>:<Button label="Add a brand" disabled={cloud.busy||!!cloud.error}
        onPress={add}/>}
    </View>}>
    <Text accessibilityRole="header" style={styles.h1}>{edit?edit.create?'New brand':'Edit brand':'Brands'}</Text>
    <ErrorText message={cloud.error}/>
    {edit?<>
      {cloud.error&&<Text style={styles.dim}>What you typed is still here. Get the latest, then save again.</Text>}
      {fields.map(([field,label,hint])=><View key={field} style={{gap:7}}>
        <Text style={styles.kicker}>{label}</Text>
        <Field accessibilityLabel={'Brand '+label} placeholder={hint} value={edit.fields[field]??''} maxLength={field==='name'?120:4000}
          multiline={field==='description'||field==='objective'} editable={!cloud.busy} autoCapitalize={field==='site'?'none':undefined} keyboardType={field==='site'?'url':undefined}
          onChangeText={v=>setEdit({...edit,fields:{...edit.fields,[field]:v}})}/>
      </View>)}
    </>:cloud.loading&&!cloud.row?<LoadingCard label="Loading your brands…"/>:<>
      {saved&&<Text accessibilityLiveRegion="polite" style={styles.dim}>Saved. It’s on the website too.</Text>}
      {!brands.length&&!cloud.error&&<Text style={styles.dim}>No brands yet. Add one and your scripts can sound like them.</Text>}
      <View>{brands.map(b=><NavigationRow key={b.id} own={!!b.name} icon="tag" label={b.name||'Untitled brand'} disabled={cloud.busy}
        onPress={()=>change(b)}/>)}</View>
    </>}
  </Screen>;
}
