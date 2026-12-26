import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {Studio} from '../../app/(creator)/studio/[project]';
import {useSession} from '../auth';
import {useLibrary} from '../library';
import {blankProject} from '../studio/blank-project';
import {studioService} from '../studio/service';
import {Back,ErrorText,LoadingCard,Screen} from '../ui';
import {useFront} from './front';
import {beforeEditor,jumpTo,slideTo,useWayBack} from './pages';
import {editable} from './waiting';
const at=(time:string)=>Date.parse(time)||0;
/** The scissors: straight into editing the last video they worked on. The others are in the library. */
export function Editor(){
 const owner=useSession()!.user.id,{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]),front=useFront();
 // `turn` goes up when the same video has to be opened afresh.
 const [open,setOpen]=useState<{id:string;turn:number}|null>(null),[error,setError]=useState<string|null>(null);
 const alive=useRef(true),now=useRef(open),known=useRef(data),left=useRef<number|null>(null);now.current=open;known.current=data;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const show=(id:string)=>setOpen(o=>({id,turn:(o?.turn??0)+1}));
 useEffect(()=>{
  if(!front){if(now.current)left.current=Date.now();if(now.current||left.current!==null)return;}
  let here=true;setError(null);
  void (async()=>{
   const all=(await api.list()).filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),was=now.current,mine=all.find(p=>p.id===was?.id),newest=all.find(editable),since=left.current;
   // Back where they left it, unless something was filmed or changed somewhere else since.
   if(mine&&(since===null||at(mine.updatedAt)<=since)&&!(newest&&newest.id!==mine.id&&since!==null&&at(newest.updatedAt)>since))return;
   const next=mine&&!(newest&&at(newest.updatedAt)>at(mine.updatedAt))?mine:newest??
    // Nothing filmed yet is still the editor, with nothing in it.
    await blankProject(owner,api,known.current);
   if(here&&alive.current)show(next.id);
  })().catch(e=>{if(here&&alive.current)setError(e instanceof Error?e.message:'Your videos didn’t load. Go back and try again.');});
  return()=>{here=false;};
 },[api,front]);
 // Back to the page they were on. Lynxr sent them here with a slide, so that goes back with one. The bar shows a page at once, and so does the way back from it.
 const way=useWayBack('editor'),back=()=>way?slideTo(way):jumpTo(beforeEditor());
 if(open)return <Studio key={open.id+open.turn} id={open.id} edit="1" away={back} rested={()=>{left.current=Date.now();}}/>;
 return <Screen keeps title="Editor" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" onPress={back}/></View>}>
  {error?<ErrorText message={error}/>:<LoadingCard label="Opening your video"/>}
 </Screen>;
}
