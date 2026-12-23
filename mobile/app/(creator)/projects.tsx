import { RecoverWorkspace } from '../../src/studio/RecoverWorkspace';
import { Text } from '../../src/ui';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useSession } from '../../src/auth';
import { studioService } from '../../src/studio/service';
import {randomUUID} from 'expo-crypto';
import {newUnscriptedProject} from '../../src/studio/model';
import { selected } from '../../src/studio/model';
import { TakeCover } from '../../src/studio/TakeCover';
import type { Project } from '../../src/studio/model';
import { scriptDisplay } from '../../src/script-display';
import { Back, Button, color, ErrorText, Icon, LoadingCard, Moment, Progress, Screen, styles } from '../../src/ui';
export default function Projects() {
  const owner = useSession()!.user.id;
  const focused = useIsFocused();
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [projects, setProjects] = useState<(Project & { damaged?: boolean })[]>(
    [],
  );
  const [creating,setCreating]=useState(false);
  const [loading,setLoading]=useState(true);
  const [attempt,setAttempt]=useState(0);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      setLoading(true);setError(null);
      void api
        .list()
        .then((p) => {
          if (current) setProjects(p.sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??'')));
        })
        .catch((e) => {
          if (current) setError(e.message);
        }).finally(()=>{if(current)setLoading(false);});
      return () => {
        current = false;
      };
    }, [api,attempt]),
  );
  return (
    <Screen onRefresh={()=>setAttempt(n=>n+1)} refreshing={loading&&projects.length>0} footer={<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:8}}>
      <Button label={creating?'Opening…':'Film without a script'} busy={creating} onPress={()=>{if(creating)return;setCreating(true);setError(null);void api.save(newUnscriptedProject(owner,randomUUID,new Date().toISOString()),true).then(p=>router.push({pathname:'/studio/[project]',params:{project:p.id}})).catch(e=>setError(e.message)).finally(()=>setCreating(false));}}/>
    </View>}>
      <Back onPress={() => router.replace('/')} />
      <View style={{gap:6}}>
        <Text accessibilityRole="header" style={styles.h1}>Your projects</Text>
        <Text style={styles.dim}>Recordings stay on this iPhone.</Text>
      </View>
      <RecoverWorkspace onRecovered={()=>setAttempt(n=>n+1)}/>
      <ErrorText message={error} />
      {loading && !projects.length && <LoadingCard label="Opening your projects…"/>}
      {!!error && <Button secondary label="Try again" onPress={()=>setAttempt(n=>n+1)}/>}
      {!loading && !error && !projects.length && (
        <Moment title="Room for your next idea." detail="Film something, bring in a video, or open a script you saved."/>
      )}
      <View>
      {projects.map((p, projectIndex) => {
        const display = scriptDisplay(p.script?.snapshot, p.script.title);
        const complete = p.shots?.filter(s => selected(p, s)).length ?? 0;
        const firstShot = p.shots?.find(s => selected(p, s));
        const firstTake = firstShot && selected(p, firstShot);
        const imported = p.shots?.filter(s => selected(p, s)?.kind === 'imported').length ?? 0;
        const finished = p.exports?.filter(e=>e.status==='done').length ?? 0;
        const all = p.shots?.length ?? 0;
        const detail = p.damaged ? 'Your recordings are safe. Open it to fix it.' : [
          finished ? `${finished} finished ${finished===1?'video':'videos'}` : complete===all ? 'Ready to edit' : `${complete} of ${all} filmed`,
          imported ? `${imported} imported` : '', display.example ? 'Example script' : '', p.takes.some(t=>t.kind==='synthetic_fixture')?'Example video':''].filter(Boolean).join(' · ');
        return <Pressable key={p.id} testID={`project-${p.script.id}`} accessibilityRole="button"
          accessibilityLabel={p.damaged ? 'This project needs fixing. Your recordings are safe.' : `${display.title}. ${detail}`}
          style={({ pressed }) => ({ flexDirection:'row',gap:14,alignItems:'center',paddingVertical:14,borderBottomWidth:1,borderBottomColor:color.edge, opacity: pressed ? 0.55 : 1 })}
          onPress={() =>
            router.push({
              pathname: '/studio/[project]',
              params: { project: p.id },
            })
          }
        >
          {focused && projectIndex<4 && <TakeCover key={owner+p.id} owner={owner} project={p.id} file={firstTake?.file} start={firstShot?.trimStart}/>}
          <View style={{flex:1,gap:4}}>
            <Text own={!p.damaged} numberOfLines={2} style={[styles.body,{fontWeight:'600'}]}>{p.damaged ? 'this project needs fixing' : display.title}</Text>
            <Text style={styles.mono}>{detail}</Text>
            {!p.damaged && complete<all && complete>0 && <View style={{marginTop:6}}><Progress value={complete} total={all} label="Lines filmed"/></View>}
          </View>
          <Icon name="chevron.right" fallback="›" size={13} tint={color.dim}/>
        </Pressable>;
      })}
      </View>
    </Screen>
  );
}
