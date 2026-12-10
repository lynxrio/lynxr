import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useSession } from "../../src/auth";
import { client } from "../../src/native-client";
import {
  historicalPreparations,
  researchEnabled,
  validatePreparation,
  type HistoricalPreparation,
} from "../../src/historical-preparations";
import { studioService } from "../../src/studio/service";
import { newProject } from "../../src/studio/model";
import {
  Back,
  Button,
  ErrorText,
  Field,
  Screen,
  styles,
  Text,
} from "../../src/ui";
export default function PreparedFormats() {
  const owner = useSession()!.user.id,
    router = useRouter();
  const studio = useMemo(() => studioService(owner), [owner]);
  const [rows, setRows] = useState<HistoricalPreparation[]>([]);
  const [selected, setSelected] = useState<HistoricalPreparation | null>(null);
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const opening = useRef(false);
  const enabled = researchEnabled(
    process.env.EXPO_PUBLIC_LOCAL_TEST,
    process.env.EXPO_PUBLIC_SUPABASE_URL,
  );
  useFocusEffect(
    useCallback(() => {
      let live = true;
      setRows([]);
      setSelected(null);
      setError(null);
      void historicalPreparations(
        owner,
        async () => (await client!.auth.getSession()).data.session,
        fetch,
        enabled,
      )
        .then((r) => {
          if (live) setRows(r);
        })
        .catch((e) => {
          if (live) setError(e.message);
        });
      return () => {
        live = false;
      };
    }, [owner, enabled]),
  );
  async function openStudio() {
    if (!selected || opening.current) return;
    opening.current = true;
    setBusy(true);
    setError(null);
    try {
      const p = validatePreparation(selected, owner);
      if ((await client!.auth.getSession()).data.session?.user.id !== owner)
        throw new Error("Your account changed.");
      const existing = (await studio.list()).find(
        (project) => project.script.id === p.id,
      );
      const adaptation = {
        ...p.adaptation,
        researchPreparation: {
          id: p.id,
          originalSha256: p.sha256,
          scriptAuthoring: "user-authored-and-editable",
        },
      };
      const project =
        existing ??
        (await studio.save(
          newProject(
            owner,
            adaptation,
            p.adaptation.title || "Your research script",
            randomUUID,
            new Date().toISOString(),
          ),
          true,
        ));
      if ((await client!.auth.getSession()).data.session?.user.id !== owner)
        throw new Error("Your account changed.");
      router.push({
        pathname: "/studio/[project]",
        params: { project: project.id },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Back onPress={() => router.replace("/")} />
      <Text style={styles.kicker}>Format Intelligence · research preview</Text>
      <Text testID="historical-preparations" style={styles.h1}>
        Make it yours.
      </Text>
      <Text style={styles.dim}>
        Your authored scripts, informed by permitted historical annotations. No
        model generation or copied source dialogue. Source beats, product timing
        and reveal remain unknown.
      </Text>
      <ErrorText message={error} />
      {!selected &&
        rows.map((p) => (
          <View key={p.id} style={styles.card}>
            <Text style={styles.h2}>{p.adaptation.title}</Text>
            <Text style={styles.body}>{p.adaptation.adaptation?.hook}</Text>
            <Button
              secondary
              label="Review your script"
              onPress={() => setSelected(JSON.parse(JSON.stringify(p)))}
            />
          </View>
        ))}
      {!selected && !rows.length && !error && (
        <Text style={styles.body}>
          Prepare a script in your private Format Intelligence workspace, then
          reopen this screen.
        </Text>
      )}
      {selected && (
        <>
          <Text style={styles.h2}>{selected.adaptation.title}</Text>
          <Text style={styles.dim}>
            Edit before creating your Studio project. If this script already has
            a project, Continue reopens that project with its saved edits and
            recordings.
          </Text>
          <Field
            accessibilityLabel="Authored hook"
            multiline
            value={selected.adaptation.adaptation!.hook}
            onChangeText={(hook) =>
              setSelected(
                (p) =>
                  p && {
                    ...p,
                    adaptation: {
                      ...p.adaptation,
                      adaptation: { ...p.adaptation.adaptation!, hook },
                    },
                  },
              )
            }
          />
          {selected.adaptation.adaptation!.beats!.map((beat, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.kicker}>
                Your beat {i + 1} · proposed {beat.t}
              </Text>
              <Field
                accessibilityLabel={`Authored beat ${i + 1}`}
                multiline
                value={beat.say}
                onChangeText={(say) =>
                  setSelected(
                    (p) =>
                      p && {
                        ...p,
                        adaptation: {
                          ...p.adaptation,
                          adaptation: {
                            ...p.adaptation.adaptation!,
                            beats: p.adaptation.adaptation!.beats!.map(
                              (b, j) => (i === j ? { ...b, say } : b),
                            ),
                          },
                        },
                      },
                  )
                }
              />
              <Text style={styles.dim}>{beat.do}</Text>
            </View>
          ))}
          <Field
            accessibilityLabel="Authored call to action"
            multiline
            value={selected.adaptation.adaptation!.cta}
            onChangeText={(cta) =>
              setSelected(
                (p) =>
                  p && {
                    ...p,
                    adaptation: {
                      ...p.adaptation,
                      adaptation: { ...p.adaptation.adaptation!, cta },
                    },
                  },
              )
            }
          />
          <Button
            label="Continue to Creator Studio"
            disabled={busy}
            onPress={() => void openStudio()}
          />
          <Button
            secondary
            label="Back to preparations"
            disabled={busy}
            onPress={() => setSelected(null)}
          />
        </>
      )}
    </Screen>
  );
}
