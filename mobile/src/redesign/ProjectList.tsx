import { RecoverWorkspace } from '../studio/RecoverWorkspace';
import { Text } from '../ui';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useSession } from '../auth';
import { studioService } from '../studio/service';
import { selected } from '../studio/model';
import { TakeCover } from '../studio/TakeCover';
import type { Project } from '../studio/model';
import { scriptDisplay } from '../script-display';
import { Button, color, ErrorText, Icon, LoadingCard, Moment, Progress, styles } from '../ui';
/** Everything filmed on this phone, newest first. `attempt` goes up to look again. */
export function ProjectList({attempt,again}:{attempt:number;again:()=>void}) {
  const owner = useSession()!.user.id;
  const focused = useIsFocused();
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [projects, setProjects] = useState<(Project & { damaged?: boolean })[]>(
    [],
  );
  const [loading,setLoading]=useState(true);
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
    <View style={{gap:18}}>
      <Text style={styles.dim}>Recordings stay on this iPhone.</Text>
      <RecoverWorkspace onRecovered={()=>again()}/>
      <ErrorText message={error} />
      {loading && !projects.length && <LoadingCard label="Opening your projects…"/>}
      {!!error && <Button secondary label="Try again" onPress={()=>again()}/>}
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
    </View>
  );
}
