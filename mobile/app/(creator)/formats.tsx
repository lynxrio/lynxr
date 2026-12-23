import {openPage} from '../../src/redesign/pages';
import { Text } from '../../src/ui';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import {
  formats,
  ranking,
  demoScript,
  type FormatDefinition,
} from '../../formats/contract';
import { useLibrary } from '../../src/library';
import { ownedBrands, type Snapshot } from '../../src/jobs';
import { brandDisplay } from '../../src/script-display';
import { useSession } from '../../src/auth';
import { newProject } from '../../src/studio/model';
import { studioService } from '../../src/studio/service';
import { beatColors } from '../../src/theme';
import { Agree, Choice, flowStyles, More } from '../../src/redesign/ui';
import { Back, Button, ErrorText, NavigationRow, Screen, styles } from '../../src/ui';
export default function FormatLibrary() {
  const owner = useSession()!.user.id;
  const router = useRouter();
  const { data } = useLibrary();
  const api = useMemo(() => studioService(owner), [owner]);
  const [chosen, setChosen] = useState<FormatDefinition | null>(null);
  const [brandId, setBrand] = useState('');
  const [consent, setConsent] = useState(false);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const brands = ownedBrands(data?.brands, data?.mobile as Snapshot | undefined);
  const brand = brands.find((b) => b.id === brandId);
  const local = __DEV__ && process.env.EXPO_PUBLIC_LOCAL_TEST === '1';
  async function generate() {
    if (lock.current || !chosen || !brand?.description || !consent || !local) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const job = demoScript(
        {
          version: 1,
          id: randomUUID(),
          ownerId: owner,
          formatId: chosen.id,
          formatVersion: chosen.version,
          brand: { ...brand, description: brand.description },
          consent: true,
          mode: 'synthetic_fixture',
        },
        new Date().toISOString(),
      );
      const project = await api.save(
        newProject(
          owner,
          job,
          job.title!,
          randomUUID,
          new Date().toISOString(),
        ),
        true,
      );
      router.push({
        pathname: '/studio/[project]',
        params: { project: project.id },
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Couldn’t make that example. Try again.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Screen scrollKey={chosen?.id ?? ''}>
      <Back label="Back" disabled={busy} onPress={() => { if (chosen) setChosen(null); else if (router.canGoBack()) router.back(); else openPage(router,'library'); }} />
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={styles.h1}>{chosen ? chosen.name : 'formats'}</Text>
        {!chosen && <Text style={styles.dim}>Shapes for your next video. We wrote these, and they aren’t ranked by views.</Text>}
      </View>
      <ErrorText message={error} />
      {!chosen ? (
        <View>{formats.map((f) => <NavigationRow key={f.id} icon="rectangle.stack" label={f.name} detail={f.hook.description}
          onPress={() => { setChosen(f); setConsent(false); }} />)}</View>
      ) : (
        <>
          <Text style={styles.body}>{chosen.hook.description}</Text>
          <View style={{ gap: 18 }}>
            {chosen.beats.map((b, i) => (
              <View key={i} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 11, height: 11, borderRadius: 4, backgroundColor: beatColors[i % beatColors.length] }} />
                  <Text style={styles.kicker}>{b.role === 'cta' ? 'call to action' : b.role}</Text>
                  <Text style={styles.mono}>about {b.seconds}s</Text>
                </View>
                <Text style={styles.body}>{b.description}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.dim}>{chosen.visualStructure ? chosen.visualStructure + ' ' : ''}{chosen.cta.description}</Text>
          <More label="Where this comes from">
            <View style={styles.spread}>
              <Text style={styles.dim}>{chosen.provenance.reference}</Text>
              <Text style={styles.dim}>{ranking.reason}</Text>
              <Text style={styles.dim}>Pace, audience, niche and payoff timing are unknown. The seconds and where the product comes in ({chosen.productEntry}) are targets, not measurements.</Text>
              {chosen.limitations.map((l) => <Text key={l} style={styles.dim}>{l}</Text>)}
              <Text style={styles.dim}>No cleared research videos are included. No commercial reuse approval is claimed.</Text>
              <Text own style={styles.mono}>{chosen.provenance.taxonomy} · {chosen.provenance.taxonomyReference}</Text>
            </View>
          </More>
          {local ? <>
            <View style={styles.spread}>
              <Text style={styles.kicker}>Which brand?</Text>
              <View style={flowStyles.row}>{brands.map((b) => <Choice key={b.id} own label={brandDisplay(b)} selected={b.id === brandId} disabled={busy} onPress={() => setBrand(b.id)} />)}</View>
              {!brands.length && <Text style={styles.dim}>Add a brand first.</Text>}
              {brand && !brand.description && <Text style={styles.dim}>This brand needs a description first.</Text>}
            </View>
            <Agree label="Acknowledge synthetic format demo" value={consent} disabled={busy} onChange={setConsent}>
              This makes an example script, not an AI one. It doesn’t use your scripts or check facts about the brand.
            </Agree>
            <Button label={busy ? 'Making it' : 'Make an example script'} busy={busy} disabled={busy || !consent || !brand?.description} onPress={() => void generate()} />
          </> : (
            <Text style={styles.dim}>Writing a script from a format isn’t connected yet. For now, film from a script you’ve saved.</Text>
          )}
        </>
      )}
    </Screen>
  );
}
