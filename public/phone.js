const $ = id => document.getElementById(id);
const rescue = [
  ['Please speak slowly', 'ゆっくりお願いします。', 'Yukkuri onegai shimasu.'],
  ['Please repeat that', 'もう一度お願いします。', 'Mō ichido onegai shimasu.'],
  ['One moment, please', '少々お待ちください。', 'Shōshō omachi kudasai.'],
  ['Could you email me?', 'メールで送っていただけますか？', 'Mēru de okutte itadakemasu ka?'],
  ['Let me confirm', '確認させてください。', 'Kakunin sasete kudasai.']
];
const appointment = [
  ['That works for me', 'はい、大丈夫です。', 'Hai, daijōbu desu.'],
  ['Could we make it later?', 'もう少し遅くできますか？', 'Mō sukoshi osoku dekimasu ka?'],
  ['That time is difficult', 'その時間は難しいです。', 'Sono jikan wa muzukashii desu.']
];
const confirm = [
  ['Yes, that’s right', 'はい、そうです。', 'Hai, sō desu.'],
  ['No, that’s different', 'いいえ、違います。', 'Iie, chigaimasu.'],
  rescue[1]
];
const opening = [
  ['Hello', 'もしもし。', 'Moshi moshi.'],
  ['Who’s calling?', 'どちらさまですか？', 'Dochira-sama desu ka?'],
  rescue[0]
];
function quickReplies(text) {
  if (/予約|何時|ご都合|午後|午前|日程/.test(text)) return appointment;
  if (/もしもし|申します|お世話に/.test(text)) return opening;
  if (/ですか|よろしい|間違い|でしょうか/.test(text)) return confirm;
  return [rescue[4], rescue[1], rescue[2]];
}
function card({ en, ja, romaji }) {
  const box = document.createElement('div');
  box.className = 'phrase';
  for (const [tag, text] of [['small', en], ['b', ja], ['span', romaji]]) {
    const el = document.createElement(tag);
    el.textContent = text;
    el.lang = tag === 'b' ? 'ja' : tag === 'span' ? 'ja-Latn' : 'en';
    box.append(el);
  }
  return box;
}
const preset = ([en, ja, romaji]) => card({ en, ja, romaji });
$('rescue').replaceChildren(...rescue.map(preset));

let call, assistant, composer, track, timer;
function reset() {
  clearTimeout(timer);
  assistant?.abort(); composer?.abort();
  call = null;
  $('message').value = '';
  $('question').hidden = true;
  $('notes').textContent = 'Details will appear here as the caller speaks.';
  $('assist-state').textContent = 'Reply ideas will appear after a phrase.';
  for (const id of ['spoken','summary','replies']) $(id).replaceChildren();
}
reset();
async function request(data, controller) {
  const response = await fetch('/api/phone', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: controller.signal, body: JSON.stringify({ topic: $('topic').value, ...data })
  });
  if (!response.ok) throw new Error();
  return response.json();
}
$('compose').onsubmit = async e => {
  e.preventDefault();
  const text = $('message').value.trim();
  if (!text) return;
  composer?.abort();
  const controller = composer = new AbortController();
  $('spoken').textContent = 'Translating…';
  try {
    const result = await request({ task: 'compose', text }, controller);
    if (!controller.signal.aborted) $('spoken').replaceChildren(card(result));
  } catch {
    if (!controller.signal.aborted) $('spoken').textContent = 'Could not translate. Try again.';
  }
};

// Combine rapid turns and yield the model to caption requests.
function schedule() {
  clearTimeout(timer);
  assistant?.abort();
  assistant = null;
  if (!call || call.demo || !call.lines.length) return;
  timer = setTimeout(update, 250);
}
async function update() {
  if (call.busy()) { timer = setTimeout(update, 250); return; }
  const controller = assistant = new AbortController();
  const task = call.ended ? 'summary' : 'assist';
  const text = call.lines.slice(Math.max(0, call.processed - 1)).join('\n').slice(-3000);
  try {
    const result = await request({ task, text, notes: call.notes, topic: call.topic }, controller);
    if (controller.signal.aborted) return;
    if (task === 'summary') {
      $('summary').textContent = 'Call summary\n' + result.summary;
      return;
    }
    call.processed = call.lines.length;
    call.notes = result.notes.slice(0, 1500);
    $('notes').textContent = call.notes || 'No details yet.';
    $('replies').replaceChildren(...result.replies.map(card));
    $('assist-state').textContent = 'Choose a reply that matches what you mean.';
  } catch {
    if (!controller.signal.aborted) $(task === 'summary' ? 'summary' : 'assist-state').textContent =
      'Assistant unavailable. Check the transcript below.';
  } finally {
    if (assistant === controller) assistant = null;
  }
}
export function beginCall(id, busy, demo = false) {
  reset();
  call = { id, busy, demo, topic: $('topic').value, lines: [], notes: '', processed: 0 };
}
export function addTurn(id, text) {
  if (!text || call?.id !== id) return;
  call.lines.push(text);
  $('question').hidden = !/[?？]|(?:です|ます|しょう|ません)か[。\s]*$/u.test(text);
  $('replies').replaceChildren(...quickReplies(text).map(preset));
  $('assist-state').textContent = call.demo ? 'Sample replies' : 'Quick phrases · Preparing reply ideas…';
  if (call.demo) {
    $('notes').textContent = ['Tanaka · Sakura Dental Clinic', 'Proposed appointment · Tomorrow, 3 PM', 'To reschedule, call by 5 PM today.'].slice(0,call.lines.length).join('\n');
  } else schedule();
}
export function endCall(id) {
  if (!call || id !== call.id) return;
  call.ended = true;
  $('assist-state').textContent = 'Call ended';
  if (!call.lines.length) return;
  $('summary').textContent = call.demo ? 'Sample summary · ' + $('notes').textContent : 'Summarizing…';
  schedule();
}
export function captionPriority() {
  if (assistant && !assistant.signal.aborted && call && !call.demo) schedule();
}
export { reset as clearCall };

let quiet = 0, loud = 0;
function mute(active) {
  if (!track) return;
  track.enabled = !active;
  $('mute').classList.toggle('active', active);
  $('mute').textContent = active ? 'Muted · Release to listen' : 'Hold to speak · Space';
  $('level').textContent = active ? 'Your turn' : 'Listening';
  quiet = loud = 0;
}
export function setTrack(input) {
  mute(false);
  track = input;
  $('mute').disabled = !track;
  $('level').textContent = track ? 'Listening' : 'Microphone off';
}
export function checkLevel(buffer) {
  if (!track?.enabled) return;
  let peak = 0;
  for (const value of new Int16Array(buffer)) peak = Math.max(peak, Math.abs(value));
  quiet = peak < 300 ? quiet + 1 : 0;
  loud = peak >= 32700 ? 12 : Math.max(0, loud - 1);
  const label = loud ? 'Too loud · Lower volume' : quiet >= 35 ? 'Quiet · Check phone volume' : 'Listening';
  if ($('level').textContent !== label) $('level').textContent = label;
}
$('mute').onpointerdown = e => { $('mute').setPointerCapture(e.pointerId); mute(true); };
$('mute').onlostpointercapture = () => mute(false);
window.addEventListener('keydown', e => {
  if (!track || e.code !== 'Space' || e.altKey || e.metaKey || e.ctrlKey ||
      e.target.closest('input,select,textarea,[contenteditable],button:not(#mute)')) return;
  e.preventDefault();
  if (!e.repeat) mute(true);
});
window.addEventListener('keyup', e => { if (e.code === 'Space') mute(false); });
window.addEventListener('blur', () => mute(false));
