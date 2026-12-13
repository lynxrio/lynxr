import { RecoverWorkspace } from '../../src/studio/RecoverWorkspace';
import { Text } from '../../src/ui';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSession } from '../../src/auth';
import { studioService } from '../../src/studio/service';
import type { Project } from '../../src/studio/model';
import { scriptDisplay } from '../../src/script-display';
import { Back, Button, color, ErrorText, LoadingCard, Screen, styles } from '../../src/ui';
export default function Projects() {
  const owner = useSession()!.user.id;
  const api = useMemo(() => studioService(owner), [owner]);
  const router = useRouter();
  const [projects, setProjects] = useState<(Project & { damaged?: boolean })[]>(
    [],
  );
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
          if (current) setProjects(p);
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
      <Text style={styles.kicker}>Creator Studio</Text>
      <Text style={styles.h1}>Your projects.</Text>
      <Text style={styles.dim}>
        From first take to final cut. Your recordings stay on this iPhone.
      </Text>
      <RecoverWorkspace onRecovered={()=>setAttempt(n=>n+1)}/>
      <ErrorText message={error} />
      {loading && <LoadingCard label="Loading local recording projects…"/>}
      {!!error && <Button secondary label="Retry projects" onPress={()=>setAttempt(n=>n+1)}/>}
      {!loading && !error && !projects.length && (
        <View style={styles.card}><Text style={styles.h2}>Room for your next idea.</Text><Text style={styles.dim}>Open a script to start recording.</Text></View>
      )}
      {projects.map((p) => {
        const display = scriptDisplay(p.script?.snapshot, p.script.title);
        const complete = p.shots?.filter(s => s.selectedTakeId).length ?? 0;
        return <Pressable key={p.id} testID={`project-${p.script.id}`} accessibilityRole="button"
          accessibilityLabel={p.damaged ? 'Project needs recovery — recordings retained' : display.title}
          style={({ pressed }) => [styles.card, { gap: 20, opacity: pressed ? 0.6 : 1 }]}
          onPress={() =>
            router.push({
              pathname: '/studio/[project]',
              params: { project: p.id },
            })
          }
        >
          <View style={styles.bar}><Text style={styles.kicker}>{p.damaged ? 'Needs recovery' : display.example ? 'Example script' : 'In your studio'}</Text><Text style={{ color: color.dim, fontSize: 22 }}>›</Text></View>
          <Text style={styles.h2}>{p.damaged ? 'Project needs recovery' : display.title}</Text>
          {!p.damaged && <View style={styles.bar}><Text style={styles.dim}>{complete} of {p.shots.length} shots recorded</Text><Text style={styles.pillText}>{p.exports.filter(e => e.status === 'done').length} exports</Text></View>}
        </Pressable>;
      })}
    </Screen>
  );
}
