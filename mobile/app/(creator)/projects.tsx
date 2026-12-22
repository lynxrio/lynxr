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
import { Back, Button, color, ErrorText, LoadingCard, Progress, Screen, styles } from '../../src/ui';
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
    <Screen>
      <Back onPress={() => router.replace('/')} />
      <Text accessibilityRole="header" style={styles.h1}>Projects</Text>
      <Text style={styles.dim}>
        Pick up where you left off. Recordings stay on this iPhone.
      </Text>
      <Button label={creating?'Creating workspace…':'Film or import without a script'} disabled={creating} onPress={()=>{if(creating)return;setCreating(true);setError(null);void api.save(newUnscriptedProject(owner,randomUUID,new Date().toISOString()),true).then(p=>router.push({pathname:'/studio/[project]',params:{project:p.id}})).catch(e=>setError(e.message)).finally(()=>setCreating(false));}}/>
      <RecoverWorkspace onRecovered={()=>setAttempt(n=>n+1)}/>
      <ErrorText message={error} />
      {loading && <LoadingCard label="Loading local recording projects…"/>}
      {!!error && <Button secondary label="Retry projects" onPress={()=>setAttempt(n=>n+1)}/>}
      {!loading && !error && !projects.length && (
        <View style={styles.card}><Text style={styles.h2}>Room for your next idea.</Text><Text style={styles.dim}>Start filming, import footage, or open a saved script.</Text></View>
      )}
      {projects.map((p, projectIndex) => {
        const display = scriptDisplay(p.script?.snapshot, p.script.title);
        const complete = p.shots?.filter(s => selected(p, s)).length ?? 0;
        const firstShot = p.shots?.find(s => selected(p, s));
        const firstTake = firstShot && selected(p, firstShot);
        const recorded = p.shots?.filter(s => selected(p, s)?.kind === 'camera').length ?? 0;
        const imported = p.shots?.filter(s => selected(p, s)?.kind === 'imported').length ?? 0;
        return <Pressable key={p.id} testID={`project-${p.script.id}`} accessibilityRole="button"
          accessibilityLabel={p.damaged ? 'Project needs recovery — recordings retained' : display.title}
          style={({ pressed }) => [styles.card, { gap: 14, opacity: pressed ? 0.6 : 1 }]}
          onPress={() =>
            router.push({
              pathname: '/studio/[project]',
              params: { project: p.id },
            })
          }
        >
          <View style={{flexDirection:'row',gap:14,alignItems:'center'}}>
            {focused && projectIndex<4 && <TakeCover key={owner+p.id} owner={owner} project={p.id} file={firstTake?.file} start={firstShot?.trimStart}/>}
            <View style={{flex:1,gap:6}}><Text style={styles.kicker}>{p.damaged ? 'Needs recovery' : display.example ? 'Example script' : complete === p.shots.length ? 'Ready to edit' : 'Continue recording'}</Text>
              <Text numberOfLines={2} style={[styles.h2,{fontSize:19,lineHeight:25}]}>{p.damaged ? 'Project needs recovery' : display.title}</Text>
              {!p.damaged && <Text style={styles.dim}>{complete} of {p.shots.length} shots ready · {p.exports.filter(e=>e.status==='done').length} exports</Text>}
            </View><Text style={{color:color.dim,fontSize:24}}>›</Text>
          </View>
          {!p.damaged && <><Progress value={complete} total={p.shots.length} label="Playable shots"/>
            <Text style={styles.pillText}>{[recorded ? `${recorded} recorded` : '', imported ? `${imported} imported` : '', p.shots.length-complete ? `${p.shots.length-complete} pending` : '', p.takes.some(t=>t.kind==='synthetic_fixture')?'Example media':''].filter(Boolean).join(' · ')}</Text></>}

        </Pressable>;
      })}
    </Screen>
  );
}
