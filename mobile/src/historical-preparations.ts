import type { Adaptation } from "./contracts";
export type HistoricalPreparation = {
  version: "historical-format-preparation-v1";
  id: string;
  owner_id: string;
  sha256: string;
  adaptation: Adaptation;
  production_job: false;
  provider_calls: 0;
  provenance: {
    source_beats: null;
    source_transcript: null;
    generation_authorized: false;
    media_processing_allowed: false;
  };
};
export function researchEnabled(local?: string, authURL?: string) {
  return local === "1" && authURL === "http://127.0.0.1:54421";
}
export function validatePreparation(
  raw: unknown,
  owner: string,
): HistoricalPreparation {
  const p = raw as HistoricalPreparation;
  const script = p?.adaptation?.adaptation;
  const text = (v: unknown) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= 3000;
  if (
    !p ||
    p.version !== "historical-format-preparation-v1" ||
    p.owner_id !== owner ||
    p.production_job !== false ||
    p.provider_calls !== 0 ||
    p.provenance?.generation_authorized !== false ||
    p.provenance?.media_processing_allowed !== false ||
    p.provenance?.source_beats !== null ||
    p.provenance?.source_transcript !== null ||
    !/^[0-9a-f]{64}$/i.test(p.sha256) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      p.id,
    ) ||
    p.adaptation?.id !== p.id ||
    p.adaptation.noteKind !== "manual_research_preparation" ||
    p.adaptation.status !== "done" ||
    !p.adaptation.brandId ||
    !text(script?.hook) ||
    !text(script?.cta) ||
    !Array.isArray(script?.beats) ||
    !script.beats.length ||
    script.beats.length > 12 ||
    script.beats.some(
      (b) =>
        !b ||
        !text(b.say) ||
        !text(b.do) ||
        typeof b.t !== "string" ||
        !/^\d+(?:\.\d+)?-\d+(?:\.\d+)?s$/.test(b.t),
    )
  )
    throw new Error(
      "This preparation is unavailable for this account or research build.",
    );
  return p;
}
type Session = { user: { id: string }; access_token: string };
export async function historicalPreparations(
  owner: string,
  getSession: () => Promise<Session | null>,
  fetcher: typeof fetch,
  enabled: boolean,
) {
  if (!enabled)
    throw new Error("Historical research is not connected in this build.");
  const session = await getSession();
  if (!session || session.user.id !== owner)
    throw new Error("Your account changed.");
  const r = await fetcher("http://127.0.0.1:8768/api/preparations", {
    headers: { Authorization: `Bearer ${session.access_token}` },
    redirect: "error",
    credentials: "omit",
  });
  if ((await getSession())?.user.id !== owner)
    throw new Error("Your account changed.");
  if (!r.ok)
    throw new Error(
      "Open your private research workspace on this Mac and sign in again if needed.",
    );
  const body = await r.json();
  if (
    (await getSession())?.user.id !== owner ||
    body.owner_id !== owner ||
    !Array.isArray(body.preparations)
  )
    throw new Error("Your account changed.");
  return body.preparations.map((p: unknown) => validatePreparation(p, owner));
}
