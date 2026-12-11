import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { workspace } from '../src/workspace';
import { desktop } from '../src/theme';

const data = {
  brands: [{ id: 'a', name: 'Alpha' }, { id: 'empty', name: 'New brand' }],
  adaptations: [
    { id: '1', libraryId: 'source', brandId: 'a', status: 'done', title: 'Keep My CASE', adaptation: { hook: 'A saved edit' }, addedAt: '2026-01-01' },
    { id: '2', libraryId: 'source', brandId: 'removed', brandName: 'Archived brand', status: 'running', format: { name: 'Reveal' }, addedAt: '2026-01-02' },
    { id: '3', status: 'error', title: 'Original', sourceUrl: 'https://www.instagram.com/reel/Example/' },
  ],
};
test('workspace preserves empty/archived brands, groups repeated sources and separates originals', () => {
  const original = JSON.stringify(data);
  const brands = workspace(data, 'brand', null);
  assert.deepEqual(brands.groups.map(g => [g.id, g.ready, g.writing]), [['a', 1, 0], ['empty', 0, 0], ['removed', 0, 1]]);
  assert.equal(brands.groups[2].title, 'Archived brand');
  assert.equal(workspace(data, 'all', null).groups.find(g => g.id === 'source')?.jobs.length, 2);
  assert.deepEqual(workspace(data, 'original', null).groups.flatMap(g => g.jobs.map(j => j.id)), ['3']);
  assert.equal(JSON.stringify(data), original);
});
test('brand scope/search do not invent or leak rows and preserve saved text', () => {
  assert.deepEqual(workspace(data, 'brand', 'a', 'SAVED EDIT').groups[0].jobs.map(j => j.id), ['1']);
  assert.equal(workspace(data, 'brand', 'a').groups[0].jobs[0].title, 'Keep My CASE');
  assert.equal(workspace(data, 'all', null, 'Reveal').visible, 1);
  assert.equal(workspace(data, 'all', 'foreign').visible, 0);
  assert.equal(workspace(undefined, 'all', null).total, 0);
  assert.equal(workspace({ brands: [{ id: 'b', name: 'Other account' }] }, 'all', null).visible, 0);
});
test('automatic library default matches desktop and does not hide original-only accounts', () => {
  const originals = { adaptations: [{ id: 'original', status: 'done' }] };
  assert.equal(workspace(originals, null, null).mode, 'all');
  assert.equal(workspace(originals, null, null).visible, 1);
  assert.equal(workspace(data, null, null).mode, 'brand');
  assert.equal(workspace(data, 'original', null).mode, 'original');
});
test('native theme preserves the approved rendered November reference while the website evolves', () => {
  const reference = JSON.parse(readFileSync(new URL('../launch/mission014/rendered-desktop-tokens.json', import.meta.url), 'utf8'));
  // The owner explicitly retained November light for native. December main now
  // uses a night web theme; its full stylesheet hash is not a native parity gate.
  // Keep the original rendered receipt unchanged rather than claim a new capture.
  assert.match(reference.context, /November signed-in creator preview/);
  const map = { bg: 'bg', surface: 'surface', surface2: 'surface-2', flat: 'surface-flat', text: 'text', text2: 'text-2', muted: 'text-3', line: 'line', line2: 'line-2', fieldEdge: 'field-edge', accent: 'accent', fill: 'fill', onFill: 'on-fill', action: 'act', disabled: 'off-bg', onDisabled: 'off-t', glass: 'glass', glassSolid: 'glass-solid', glassEdge: 'glass-edge', cardRadius: 'r-card', innerRadius: 'r-inner' } as const;
  for (const [name, token] of Object.entries(map)) {
    const value = desktop[name as keyof typeof map];
    assert.equal(reference.tokens[token], typeof value === 'number' ? `${value}px` : value, token);
  }
  assert.equal(reference.tokens.bg, '#d9dbe7');
  assert.equal(reference.components['.lib-item'].borderRadius, `${desktop.scriptRadius}px`);
  assert.match(reference.components['.pane-bar'].fontFamily, /Albert Sans/);
});

function rgb(hex: string) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); }
function luminance(c: number[]) { return c.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((v, n, i) => v + n * [.2126, .7152, .0722][i], 0); }
function contrast(a: number[], b: number[]) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
test('native November text and accessible orange action meet 4.5:1', () => {
  for (const base of [desktop.bg, desktop.surface, desktop.flat]) {
    for (const ink of [desktop.text, desktop.text2, desktop.muted, desktop.bad]) {
      assert.ok(contrast(rgb(ink), rgb(base)) >= 4.5, `${ink} on ${base}`);
    }
  }
  assert.ok(contrast(rgb(desktop.fill), rgb(desktop.onFill)) >= 4.5, 'composer and selected pills');
  const action = contrast(rgb(desktop.action), rgb(desktop.onAction));
  assert.ok(action >= 4.5, 'Native action uses existing dark ink on orange; desktop CSS is unchanged');
  assert.equal(desktop.onAction, desktop.text);
});

test('bundled fonts retain documented source/output hashes and OFL notices', () => {
  const manifest = JSON.parse(readFileSync(new URL('../assets/fonts/provenance.json', import.meta.url), 'utf8'));
  for (const font of manifest.fonts) {
    const source = readFileSync(new URL('../../' + font.source, import.meta.url));
    const output = readFileSync(new URL('../assets/fonts/' + font.output, import.meta.url));
    assert.equal(createHash('sha256').update(source).digest('hex'), font.source_sha256);
    assert.equal(createHash('sha256').update(output).digest('hex'), font.sha256);
  }
  for (const name of ['OFL-albert-sans.txt', 'OFL-ibm-plex-mono.txt']) {
    assert.match(readFileSync(new URL('../assets/fonts/' + name, import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE Version 1.1/);
  }
});
