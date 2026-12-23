// Maps live on-device speech to a teleprompter position. The matcher is
// intentionally forgiving: creators skip, repeat, and lightly mispronounce
// words, but the prompter must neither jump backwards nor stall on filler.
export function normalizeWord(word: string) {
  return word.toLowerCase().replace(/[^a-z0-9']/g, '');
}
export function spokenWords(text: string) {
  return text.split(/\s+/).map(normalizeWord).filter(Boolean);
}
function near(a: string, b: string) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
const LOOKAHEAD = 12;
// Words that turn up in any sentence, so hearing one says nothing about place.
const COMMON = new Set(("a about all also am an and are as at be because been but by can could did do does for from get go got had has have he her him his how i i'm if in into is it it's its just know like me my no not of on or our out really she so some than that that's the their them then there these they this those to too up us very was we were what when which who will with would yeah you you're your").split(' '));
// Skipping ahead needs evidence: a distinctive word, or three words in a row.
// The next expected word always counts, however common it is.
function advanceFrom(script: string[], words: string[], from: number) {
  let at = from;
  for (let k = 0; k < words.length; k++) {
    const end = Math.min(script.length, at + LOOKAHEAD);
    for (let j = at; j < end; j++) {
      if (!near(script[j]!, words[k]!)) continue;
      const run = k >= 2 && j - 2 >= at && near(script[j - 1]!, words[k - 1]!) && near(script[j - 2]!, words[k - 2]!);
      if (j === at || !COMMON.has(words[k]!) || run) { at = j + 1; break; }
    }
  }
  return at;
}
export function advanceScript(script: string[], transcript: string) {
  return advanceFrom(script, spokenWords(transcript), 0);
}
// Speech recognition restarts during a take (time limits, pauses), and each new
// session's transcript starts empty. `base` is where the current session began.
export type FollowState = { at: number; base: number; heard: string[] };
export const followStart = (): FollowState => ({ at: 0, base: 0, heard: [] });
export function followSpeech(state: FollowState, script: string[], transcript: string, final = false): FollowState {
  const words = spokenWords(transcript);
  if (!words.length) return { at: state.at, base: state.at, heard: [] };
  // A pause can also clear the transcript with no final result. Ordinary
  // revisions keep the opening word and most of the length.
  const restarted = words.length < state.heard.length &&
    (words.length * 2 < state.heard.length || !near(words[0]!, state.heard[0]!));
  const base = restarted ? state.at : state.base;
  const at = Math.max(state.at, advanceFrom(script, words, base));
  return final ? { at, base: at, heard: [] } : { at, base, heard: words };
}
// Keep the matched word around a third from the top so upcoming lines stay visible.
export function followTarget(matched: number, total: number, contentHeight: number, viewport: number, readingInsets = false) {
  const fraction = total ? matched / total : 0;
  const max = Math.max(0, contentHeight - viewport);
  return Math.max(0, Math.min(max, readingInsets ? fraction * max : fraction * contentHeight - viewport * 0.35));
}
