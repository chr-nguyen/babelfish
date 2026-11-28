// Remove only unambiguous disfluencies. Keep meaningful replies and Japanese words
// such as あの (that), ええ (yes), and うん (yes).
export function cleanCaption(text, enabled = true) {
  if (!enabled) return text.trim();
  return text.replace(/\b(?:um+|uh+|erm+)\b[ ,]*/gi, '')
    .replace(/(^|[\s、。])(?:えー+と|えー+|えっと|ええと)(?:[\s、]+|$)/g, '$1')
    .replace(/\s{2,}/g, ' ').trim();
}
// Majority script, so an English sentence containing one Japanese name stays English.
export function languageOf(text) {
  const ja = (text.match(/[\u3040-\u30ff\u3400-\u9fff]/gu) || []).length;
  return ja > 0.3 * Math.max(1, text.replace(/\s/g, '').length) ? 'ja' : 'en';
}
// A period after a title or dotted abbreviation ("Dr.", "U.S.", "a.m.") is not a sentence end.
// A lone letter after a capitalized word is treated as an initial ("John F."), but after a
// lowercase word it ends the sentence ("option B.", "vitamin C.").
function abbreviationEnd(clause) {
  if (/\b(?:mr|mrs|ms|dr|prof|sr|jr|st|inc|ltd|co|corp|vs|etc)\.$/i.test(clause)) return true;
  if (/\b[a-z]\.[a-z]\.$/i.test(clause)) return true;
  return /(?:^|\s)[a-z]\.$/i.test(clause) && !/\b[a-z][a-z'-]*\s+[A-Za-z]\.$/.test(clause);
}
// Wait for following speech so punctuation within a number or name is not an endpoint.
export function presentationClause(text) {
  const boundaries = /([.!?;])\s+(?=[A-Za-z])|,?\s+but\s+(?=[A-Za-z])|,\s+and then\s+(?=[A-Za-z])|,\s+so\s+(?=(?:i|you|we|they|he|she|it|the|this)\b)/gi;
  for (const match of text.matchAll(boundaries)) {
    const clause = text.slice(0, match.index + (match[1] ? 1 : 0)).trim();
    if (clause.length < 20 || clause.split(/\s+/).length < 5) continue;
    if (/^(?:(?:only|even)\s+if|if|unless|although|because|when|while|until)\b/i.test(clause)) continue;
    if (match[1] === '.' && abbreviationEnd(clause)) continue;
    if (!match[1]) {
      // Correlative and exceptive "but" clauses can reverse or narrow the first part.
      if (/\b(?:not (?:only|just|merely|simply)|(?:all|any|every|no)(?:one|body|thing)|all|no one)\b/i.test(clause)) continue;
      if (!match[0].startsWith(',') && !/^(?:i|you|we|they|he|she|it|the|a|an|this|that)\b/i.test(text.slice(match.index + match[0].length))) continue;
    }
    return clause;
  }
  return '';
}
export function orderedItems(items) {
  const byId = new Map(items.map(x => [x.id, x]));
  const result = [], visiting = new Set(), visited = new Set();
  function visit(item) {
    if (visited.has(item.id) || visiting.has(item.id)) return;
    visiting.add(item.id);
    if (byId.has(item.previous)) visit(byId.get(item.previous));
    visited.add(item.id); result.push(item);
  }
  items.forEach(visit); return result;
}
// 100 ms PCM frames. Adaptive energy gate is deliberately modest: it rejects
// quiet background, not every cough or laugh. Recognition still decides content.
export class SpeechGate {
  constructor() { this.floor = .003; this.pre = []; this.active = false; this.frames = 0; this.quiet = 0; }
  push(frame, rms) {
    const speech = rms > Math.max(.009, this.floor * 3);
    if (!this.active) {
      if (!speech) this.floor = .97 * this.floor + .03 * Math.min(rms, this.floor * 2);
      this.pre.push(frame); if (this.pre.length > 3) this.pre.shift();
      if (!speech) return { frames: [], commit: false };
      this.active = true; this.frames = this.pre.length; this.quiet = 0;
      const frames = this.pre; this.pre = []; return { frames, commit: false };
    }
    this.frames++; this.quiet = speech ? 0 : this.quiet + 1;
    // Finalize after 600 ms silence, or at a pause after 4 s, or at 8 s.
    const commit = this.quiet >= 6 || (this.frames >= 40 && this.quiet >= 3) || this.frames >= 80;
    if (commit) { this.active = false; this.frames = 0; this.quiet = 0; }
    return { frames: [frame], commit };
  }
  finish() { const active = this.active; this.active = false; this.pre = []; return active; }
}
