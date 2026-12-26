import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CreatorCommand } from '../../shared/product';
import type { CreatorRow } from './contracts';
import { productApi } from './product-api';
import { client } from './native-client';

export function useCloudDocument(owner: string) {
  const api=useMemo(()=>productApi(client!,owner),[owner]);
  const [row,setRow]=useState<CreatorRow|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const active=useRef(false), lock=useRef(false), request=useRef(0);
  const reload=useCallback(async()=>{
    const id=++request.current;
    setLoading(true);setError(null);
    try {const next=await api.read();if(active.current&&id===request.current){setRow(next);return next;}}
    catch {if(active.current&&id===request.current)setError('We couldn’t load your stuff. Check your connection and try again.');}
    finally {if(active.current&&id===request.current)setLoading(false);}
    return null;
  },[api]);
  useEffect(()=>{active.current=true;void reload();return()=>{active.current=false;++request.current;};},[reload]);
  async function save(command: CreatorCommand, expected: string|null) {
    if(lock.current)return false;
    lock.current=true;setBusy(true);setError(null);
    try {
      const next=await api.update(command,expected);
      if(!active.current)return false;
      setRow(next);return true;
    } catch(e) {if(active.current)setError(e instanceof Error?e.message:'Couldn’t save this change.');return false;}
    finally {lock.current=false;if(active.current)setBusy(false);}
  }
  return {row,loading,busy,error,reload,save};
}
