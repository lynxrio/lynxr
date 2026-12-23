// Maps live on-device speech to a teleprompter position. The matcher is
// intentionally forgiving: creators skip, repeat, and lightly mispronounce
// words, but the prompter must neither jump around nor stall on filler. It only
// moves back when a line is clearly being said again.
export function normalizeWord(word: string) {
  return word.toLowerCase().replace(/[^a-z0-9']/g, '');
}
export function spokenWords(text: string) {
  return text.split(/\s+/).map(normalizeWord).filter(Boolean);
}
export function near(a: string, b: string) {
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
export const COMMON = new Set(("a about all also am an and are as at be because been but by can could did do does for from get go got had has have he her him his how i i'm if in into is it it's its just know like me my no not of on or our out really she so some than that that's the their them then there these they this those to too up us very was we were what when which who will with would yeah you you're your").split(' '));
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
// `skip` counts transcript words already used up by a repeated line.
export type FollowState = { at: number; base: number; heard: string[]; skip?: number };
export const followStart = (): FollowState => ({ at: 0, base: 0, heard: [] });
/** Word index where each line begins, for lines joined into one script. */
export function lineStartsOf(lines: string[]) {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) { const count = spokenWords(line).length; if (count) starts.push(at); at += count; }
  return starts;
}
const matchesAt = (script: string[], words: string[], from: number, p: number, count: number) => {
  for (let i = 0; i < count; i++) if (p + i >= script.length || !near(script[p + i]!, words[from + i]!)) return false;
  return true;
};
// Where the creator is after starting an earlier line again, or null. It takes a
// run of words from the top of a line, with a distinctive word or four in a row,
// that were already read once: ad-libs and revised transcripts don't qualify.
function repeatedLine(script: string[], words: string[], base: number, at: number, lineStarts: number[]) {
  for (let l = lineStarts.length - 1; l >= 0; l--) {
    const start = lineStarts[l]!, end = lineStarts[l + 1] ?? script.length;
    if (start >= at) continue;
    const least = Math.min(3, end - start);
    if (least < 2) continue;
    for (let p = start; p < Math.min(end, start + (least < 3 ? 1 : 3)); p++) {
      for (let count = Math.min(words.length, end - p, at - 1 - p); count >= least; count--) {
        const from = words.length - count;
        if (!matchesAt(script, words, from, p, count)) continue;
        if (count < 4 && words.slice(from).every(w => COMMON.has(w))) continue;
        if (advanceFrom(script, words.slice(0, from), base) < p + count) continue;
        // The same words coming up next means they moved on, not back.
        let ahead = false;
        for (let q = at; q < Math.min(script.length, at + LOOKAHEAD) && !ahead; q++) ahead = matchesAt(script, words, from, q, count);
        if (!ahead) return p + count;
      }
    }
  }
  return null;
}
/** With `lineStarts`, saying an earlier line again moves the prompt back to it. */
export function followSpeech(state: FollowState, script: string[], transcript: string, final = false, lineStarts?: number[]): FollowState {
  const words = spokenWords(transcript);
  if (!words.length) return { at: state.at, base: state.at, heard: [] };
  // A pause can also clear the transcript with no final result. Ordinary
  // revisions keep the opening word and most of the length.
  const restarted = words.length < state.heard.length &&
    (words.length * 2 < state.heard.length || !near(words[0]!, state.heard[0]!));
  const base = restarted ? state.at : state.base;
  const skip = restarted ? 0 : state.skip ?? 0;
  const fresh = skip ? words.slice(skip) : words;
  const at = Math.max(state.at, advanceFrom(script, fresh, base));
  const back = lineStarts && fresh.length ? repeatedLine(script, fresh, base, at, lineStarts) : null;
  if (back !== null) return final ? { at: back, base: back, heard: [] } : { at: back, base: back, heard: words, skip: words.length };
  if (final) return { at, base: at, heard: [] };
  return skip ? { at, base, heard: words, skip } : { at, base, heard: words };
}
// Keep the matched word around a third from the top so upcoming lines stay visible.
export function followTarget(matched: number, total: number, contentHeight: number, viewport: number, readingInsets = false) {
  const fraction = total ? matched / total : 0;
  const max = Math.max(0, contentHeight - viewport);
  return Math.max(0, Math.min(max, readingInsets ? fraction * max : fraction * contentHeight - viewport * 0.35));
}
