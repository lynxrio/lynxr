import {useLibrary} from '../library';
import {creatorContext} from './intelligence';
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { randomUUID } from "expo-crypto";
import type { Adaptation } from "../contracts";
import { canRecordScript } from "../../../shared/product";
import { useSession } from "../auth";
import { Button, ErrorText } from "../ui";
import { studioService } from "./service";
import { openRecordingProject } from "./open-project";

/** Reuse an existing local project; opening a cloud script never rewrites its takes or snapshot. */
export function RecordScriptButton({
  job,
  title,
  compact = false,
  disabled = false,
}: {
  job: Adaptation;
  title: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const owner = useSession()!.user.id;
  const router = useRouter();
  const {data}=useLibrary();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const lock = useRef(false),
    active = useRef(true),
    currentOwner = useRef(owner);
  currentOwner.current = owner;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, [owner]);
  if (!canRecordScript(job)) return null;
  return (
    <View style={{ gap: 8 }}>
      <Button
        label={
          busy
            ? "Opening your recording project…"
            : compact
              ? "Record"
              : "Record with teleprompter"
        }
        accessibilityLabel={compact ? "Record " + title : undefined}
        secondary={compact}
        compact={compact}
        busy={busy}
        disabled={disabled}
        onPress={() => {
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError(null);
          const api = studioService(owner);
          void openRecordingProject({
            owner,
            context:data?creatorContext(data,job.brandId,new Date().toISOString()):undefined,
            job,
            title,
            api,
            isCurrent: () => active.current && currentOwner.current === owner,
            id: randomUUID,
            now: new Date().toISOString(),
          })
            .then((project) => {
              if (active.current && currentOwner.current === owner)
                router.push({
                  pathname: "/studio/[project]",
                  params: { project: project.id },
                });
            })
            .catch((e) => {
              if (active.current)
                setError(
                  e instanceof Error
                    ? e.message
                    : "Couldn’t open the recording project. Your recordings were retained.",
                );
            })
            .finally(() => {
              lock.current = false;
              if (active.current) setBusy(false);
            });
        }}
      />
      <ErrorText message={error} />
    </View>
  );
}
