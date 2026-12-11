import { entries, type CreatorData } from './contracts';
import type { Snapshot } from './jobs';

// Construct once per authenticated route tree; never share this cache across owners.
export function libraryReader(readLegacy: () => Promise<CreatorData>, readMobile: () => Promise<Snapshot>) {
  let cached: Snapshot | undefined;
  return async (): Promise<CreatorData> => {
    const [legacy, mobile] = await Promise.allSettled([readLegacy(), readMobile()]);
    if (legacy.status === 'rejected') throw legacy.reason;
    const usable = mobile.status === 'fulfilled' && mobile.value && Array.isArray(mobile.value.jobs)
      && Array.isArray(mobile.value.brands) && typeof mobile.value.enabled === 'boolean';
    if (usable && mobile.status === 'fulfilled') cached = mobile.value;
    const snapshot = cached && (usable ? cached : { ...cached, enabled: false });
    return { ...legacy.value, mobile: snapshot, mobileUnavailable: !usable,
      adaptations: [...entries(legacy.value), ...(snapshot?.jobs ?? [])] };
  };
}
