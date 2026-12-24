import { RecoverWorkspace } from '../studio/RecoverWorkspace';
import { Text,Group} from '../ui';
import { blank, editable, postable } from './waiting';
import { EmptyTile } from './EmptyTab';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSession } from '../auth';
import { studioService } from '../studio/service';
import { Sign, Slab, useBlocks } from '../blocks/blocks';
import { selected } from '../studio/model';
import { TakeCover } from '../studio/TakeCover';
import type { Project } from '../studio/model';
import { useFront, useShown } from './front';
import { unfilmed } from '../studio/own-script';
import { scriptDisplay } from '../script-display';
import { Button, color, ErrorText, Icon, LoadingCard, Progress, styles } from '../ui';
/** Everything filmed on this phone, newest first. `attempt` goes up to look again. */
export function ProjectList({attempt,again,only,empty,pick,among,note,tail}:{/** Only these. */among?:(p:Project)=>boolean;/** Said after how far along it is. */note?:(p:Project)=>string;/** A button at the end of the row, in place of the arrow. */tail?:(p:Project,title:string)=>ReactNode;/** Instead of opening it. A video that needs fixing still opens on its own. */pick?:(id:string)=>void;attempt:number;again:()=>void;/** Only what is ready for this. Picking one opens it there. */only?:'edit'|'post';/** What shows when there is none. */empty?:ReactNode}) {
  const blocks = !!useBlocks(), owner = useSession()!.user.id;
  const focused = useFront();
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [all, setProjects] = useState<(Project & { damaged?: boolean })[]>(
    [],
  );
  const projects = among ? all.filter(among) : all;
  const [loading,setLoading]=useState(true);
  const [error, setError] = useState<string | null>(null);
  useShown(
    useCallback(() => {
      let current = true;
      setLoading(true);setError(null);
      void api
        .list()
        .then((p) => {
          if (current) setProjects(p.filter(x => !only ? x.damaged || !blank(x) && !unfilmed(x) : (only === 'edit' ? x.damaged || editable(x) : !x.damaged && postable(x))).sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??'')));
        })
        .catch((e) => {
          if (current) setError(e.message);
        }).finally(()=>{if(current)setLoading(false);});
      return () => {
        current = false;
      };
    }, [api,attempt,only]),
  );
  return (
    <View style={{gap:18}}>
      {projects.length>0 && <Text style={styles.dim}>Recordings stay on this iPhone.</Text>}
      <RecoverWorkspace onRecovered={()=>again()}/>
      <ErrorText message={error} />
      {loading && !projects.length && <LoadingCard label="Opening your projects…"/>}
      {!!error && <Button secondary label="Try again" onPress={()=>again()}/>}
      {!loading && !error && !projects.length && (
        empty ?? <EmptyTile empty="No projects yet" label="Film a video" hint="Opens the camera" onPress={() => router.push('/record')}/>
      )}
      {projects.length > 0 && <Group>
      {projects.map((p, projectIndex) => {
        const display = scriptDisplay(p.script?.snapshot, p.script.title);
        const complete = p.shots?.filter(s => selected(p, s)).length ?? 0;
        const firstShot = p.shots?.find(s => selected(p, s));
        const firstTake = firstShot && selected(p, firstShot);
        const imported = p.shots?.filter(s => selected(p, s)?.kind === 'imported').length ?? 0;
        const finished = p.exports?.filter(e=>e.status==='done').length ?? 0;
        const all = p.shots?.length ?? 0;
        const detail = p.damaged ? 'Your recordings are safe. Open it to fix it.' : [
          finished ? finished===1 ? 'Finished' : `${finished} finished versions` : complete===all ? 'Ready to edit' : `${complete} of ${all} filmed`,
          imported ? `${imported} imported` : '', display.example ? 'Example script' : '', p.takes.some(t=>t.kind==='synthetic_fixture')?'Example video':''].filter(Boolean).join(' · ');
        const row = <Pressable key={p.id} testID={`project-${p.script.id}`} accessibilityRole="button"
          accessibilityLabel={p.damaged ? 'This project needs fixing. Your recordings are safe.' : `${display.title}. ${detail}`}
          style={({ pressed }) => ({ flexDirection:'row',gap:14,alignItems:'center',flex:tail?1:undefined,paddingVertical:14,borderBottomWidth:blocks||tail?0:1,borderBottomColor:color.edge, opacity: pressed ? 0.55 : 1, ...(blocks?{paddingHorizontal:14,paddingBottom:17,marginBottom:10}:{}) })}
          onPress={() => pick && !p.damaged ? pick(p.id) :
            router.push({
              pathname: '/studio/[project]',
              params: only === 'edit' ? { project: p.id, edit: '1' } : { project: p.id },
            })
          }
        >
          {blocks && <Slab kind="plain"/>}
          {focused && projectIndex<4 && <TakeCover key={owner+p.id} owner={owner} project={p.id} file={firstTake?.file} start={firstShot?.trimStart}/>}
          <View style={{flex:1,gap:4}}>
            <Text own={!p.damaged} numberOfLines={2} style={[styles.body,{fontWeight:'600'}]}>{p.damaged ? 'this project needs fixing' : display.title}</Text>
            <Text own={!!note} style={styles.mono}>{note ? detail.toLowerCase()+note(p) : detail}</Text>
            {!p.damaged && complete<all && complete>0 && <View style={{marginTop:6}}><Progress value={complete} total={all} label="Lines filmed"/></View>}
          </View>
          {tail ? null : blocks ? <Sign name="right"/> : <Icon name="chevron.right" fallback="›" size={13} tint={color.dim}/>}
        </Pressable>;
        return tail ? <View key={p.id} style={{flexDirection:'row',alignItems:'center',gap:6,borderBottomWidth:blocks?0:1,borderBottomColor:color.edge}}>{row}{tail(p, p.damaged ? 'this project' : display.title)}</View> : row;
      })}
      </Group>}
    </View>
  );
}
