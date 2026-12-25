import type {Project} from '../studio/model';
/** The camera was opened and nothing came of it: no words, nothing filmed. Kept for next time, and never listed. */
export const blank=(p:Project)=>p.script?.title==='Unscripted video'&&!p.takes?.length&&!p.recording&&!p.exports?.length&&!p.shots?.some(s=>s.spoken?.trim()||s.visual?.trim()||s.onScreen?.trim());
/** Something filmed, so there is something to edit. */
export const editable=(p:Project)=>!!p.takes?.some(t=>t.state==='ready');
/** A finished video made from it, so there is something to post. */
export const postable=(p:Project)=>!!p.exports?.some(e=>e.status==='done');
