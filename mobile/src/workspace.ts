import {originalScript} from '../../shared/product';
import { entries, hasWork, scriptTitle, type Adaptation, type CreatorData } from './contracts';
import { ownedBrands, type Snapshot } from './jobs';

export type LibraryMode = 'brand' | 'all' | 'original';
export type ScriptGroup = { id: string; title: string; jobs: Adaptation[]; ready: number; writing: number };

/** Read-only projection. Never changes creator JSON, source text or ownership. */
export function workspace(data: CreatorData | undefined, requestedMode: LibraryMode | null, brandId: string | null, query = '') {
  const brands = ownedBrands(data?.brands, data?.mobile as Snapshot | undefined);
  // Same automatic default as creator.js:libMode(). Original-only owners must
  // not land on a false empty brand view.
  const mode = requestedMode ?? (brands.length ? 'brand' : 'all');
  let jobs = [...entries(data)].sort((a, b) =>
    (b.addedAt || '').localeCompare(a.addedAt || '') || a.id.localeCompare(b.id));
  if(mode==='original') {
    const seen=new Set<string>();
    jobs=jobs.flatMap(job=>{
      const value=job.brandId?originalScript(job):job;
      if(!value)return [];
      const key=value.libraryId||value.sourceUrl||value.id;
      if(seen.has(key))return [];seen.add(key);return [value];
    });
  }
  const needle = query.trim().normalize('NFKC').toLowerCase();
  const visible = jobs.filter(job => (!brandId || job.brandId === brandId) &&
    (mode !== 'original' || !job.brandId) && (mode !== 'brand' || !!job.brandId) &&
    (!needle || [scriptTitle(job, data), brands.find(b => b.id === job.brandId)?.name,
      job.brandName, job.sourceUrl, job.adaptation?.hook, job.format?.name]
      .filter(Boolean).join(' ').normalize('NFKC').toLowerCase().includes(needle)));
  const groups: ScriptGroup[] = [];
  function group(id: string, title: string) {
    let value = groups.find(g => g.id === id);
    if (!value) { value = { id, title, jobs: [], ready: 0, writing: 0 }; groups.push(value); }
    return value;
  }
  if (mode === 'brand' && !needle) {
    for (const b of brands.filter(b => !brandId || b.id === brandId)) group(b.id, b.name);
  }
  for (const job of visible) {
    const b = brands.find(b => b.id === job.brandId);
    const g = mode === 'brand' ? group(job.brandId!, b?.name || job.brandName || 'Saved brand')
      : group(job.libraryId || job.sourceUrl || job.id, scriptTitle(job, data));
    g.jobs.push(job);
    if (job.status === 'done') g.ready++;
    if (hasWork(job)) g.writing++;
  }
  return { mode, brands, groups, total: jobs.length, visible: visible.length };
}
