import type { ScriptEdit } from '../../shared/product';

export function scriptEditPatch(values: ScriptEdit, changed: ReadonlySet<keyof ScriptEdit>): ScriptEdit {
  const patch: ScriptEdit = {};
  if (changed.has('hook')) patch.hook = values.hook;
  if (changed.has('cta')) patch.cta = values.cta;
  if (changed.has('caption')) patch.caption = values.caption;
  if (changed.has('beats')) patch.beats = values.beats;
  return patch;
}
