import {useEffect,useRef,useState} from 'react';
import {AppState} from 'react-native';
import type {AccountEvidence} from '../../shared/social-evidence';
import type {socialApi} from './social-api';
type Api=ReturnType<typeof socialApi>;
type State={api:Api;records:AccountEvidence[]|null;loading:boolean;error:string|null};
/** Read cached owner evidence only. External provider sync requires a user action. */
export function useConnectedEvidence(api:Api){
 const [state,setState]=useState<State>({api,records:null,loading:true,error:null});
 const active=useRef(api),alive=useRef(true),version=useRef(0);active.current=api;
 async function refresh(){
  if(process.env.EXPO_PUBLIC_APP_STORE_RELEASE==='1'){setState({api,records:[],loading:false,error:null});return;}
  const n=++version.current;
  setState(s=>({api,records:s.api===api?s.records:null,loading:true,error:null}));
  try{
   const connections=await api.connections();
   const enabled=connections.connected.some(c=>c.status==='active'&&c.provider_api==='tiktok_display_v2');
   const records=enabled?(await api.evidence()).filter(r=>connections.connected.some(c=>c.status==='active'&&c.provider_api==='tiktok_display_v2'&&c.platform===r.platform&&c.handle===r.handle)):[];
   if(alive.current&&active.current===api&&n===version.current)setState({api,records,loading:false,error:null});
  }catch{
   if(alive.current&&active.current===api&&n===version.current)setState(s=>({...s,api,loading:false,error:'Connected account observations are unavailable. Check your connection and retry.'}));
  }
 }
 useEffect(()=>{alive.current=true;void refresh();const listener=AppState.addEventListener('change',s=>{if(s==='active')void refresh();});return()=>{alive.current=false;version.current++;listener.remove();};},[api]);
 const current=state.api===api?state:{records:null,loading:true,error:null};
 return {...current,refresh};
}
