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
export function advanceScript(script: string[], transcript: string) {
  let at = 0;
  for (const word of spokenWords(transcript)) {
    const end = Math.min(script.length, at + LOOKAHEAD);
    for (let j = at; j < end; j++) {
      if (near(script[j]!, word)) { at = j + 1; break; }
    }
  }
  return at;
}
// Keep the matched word around a third from the top so upcoming lines stay visible.
export function followTarget(script: string[], transcript: string, contentHeight: number, viewport: number, readingInsets = false) {
  const fraction = script.length ? advanceScript(script, transcript) / script.length : 0;
  const max = Math.max(0, contentHeight - viewport);
  return Math.max(0, Math.min(max, readingInsets ? fraction * max : fraction * contentHeight - viewport * 0.35));
}
