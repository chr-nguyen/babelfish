import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCaption, presentationClause, SpeechGate, orderedItems } from '../public/core.js';
import { localTranslationRequest, translationRequest, validateInput, parseTranslation } from '../lib/translation.js';
test('cleaning removes fillers but preserves meaningful Japanese responses', () => {
  assert.equal(cleanCaption('Um, I think, uh, we should go.'), 'I think, we should go.');
  assert.equal(cleanCaption('えー、明日です。'), '明日です。');
  for (const text of ['はい', 'うん', 'ええ', 'あの店です。', 'うーん、難しいですね。']) assert.equal(cleanCaption(text), text);
  assert.equal(cleanCaption('Um, yes.', false), 'Um, yes.');
});
test('silence sends no audio and speech keeps pre-roll then commits once', () => {
  const gate = new SpeechGate();
  for (let i = 0; i < 50; i++) assert.deepEqual(gate.push(i, .001), { frames: [], commit: false });
  assert.deepEqual(gate.push(50, .1), { frames: [48,49,50], commit: false });
  for (let i = 0; i < 5; i++) assert.equal(gate.push(i, .001).commit, false);
  assert.equal(gate.push(6, .001).commit, true);
  assert.equal(gate.finish(), false);
});
test('long speech is bounded and stop flushes an active turn', () => {
  const gate = new SpeechGate(); let commits = 0;
  for (let i = 0; i < 160; i++) commits += Number(gate.push(i, .1).commit);
  assert.equal(commits, 2);
  gate.push(1, .1); assert.equal(gate.finish(), true); assert.equal(gate.finish(), false);
});
test('out-of-order completions are reconciled using predecessor IDs', () => {
  const b = { id: 'b', previous: 'a' }, a = { id: 'a' }, c = { id: 'c', previous: 'b' };
  assert.deepEqual(orderedItems([c,b,a]).map(i => i.id), ['a','b','c']);
});
test('translation input limits and structured responses are enforced', () => {
  const input = { text: 'Hello', context: ['こんにちは'], clean: true };
  assert.equal(validateInput(input), true);
  assert.equal(validateInput({ ...input, text: 'x'.repeat(3001) }), false);
  assert.equal(validateInput({ ...input, context: [{}] }), false);
  const request = translationRequest(input, 'test-model');
  assert.equal(request.store, false); assert.equal(request.text.format.strict, true);
  assert.deepEqual(JSON.parse(request.input), { CONTEXT: ['こんにちは'], CURRENT: 'Hello' });
  assert.throws(() => parseTranslation({ output: [] }));
  const result = { en: 'Hello', ja: 'こんにちは', source: 'en' };
  assert.deepEqual(parseTranslation({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(result) }] }] }), result);
});
test('local translation targets the other language and never passes target-language context', async () => {
  const { localTranslationRequest, parseLocalTranslation, sourceLanguage } = await import('../lib/translation.js');
  assert.equal(sourceLanguage('Please ask 田中さん tomorrow.'), 'en');
  const { source, body } = localTranslationRequest({ text: '金曜日に終わる予定です', context: ['Good afternoon.', '試験は来週です'], clean: true });
  assert.equal(source, 'ja');
  const user = body.messages[1].content;
  assert.match(user, /Translate into English/); assert.match(user, /試験は来週です/); assert.doesNotMatch(user, /Good afternoon/);
  assert.equal(body.chat_template_kwargs.enable_thinking, false);
  assert.deepEqual(parseLocalTranslation({ choices: [{ message: { content: ' It ends Friday. ' } }] }, { text: '金曜日' }, 'ja'), { source: 'ja', ja: '金曜日', en: 'It ends Friday.' });
  assert.throws(() => parseLocalTranslation({ choices: [] }, { text: 'x' }, 'en'));
});

test('presentation fixes direction and includes only whole matching glossary terms', () => {
  const { source, body } = localTranslationRequest({
    presentation: true, text: 'We need 東京 BIM by Friday. "Please confirm."', context: ['Previous sentence'], clean: true
  }, { BIM: 'ビム', BI: 'unrelated', friday: '金曜' });
  assert.equal(source, 'en');
  const user = body.messages[1].content;
  assert.match(user, /ビム/);
  assert.match(user, /金曜/);
  assert.doesNotMatch(user, /unrelated|Previous sentence|金曜日|月曜日/);
  assert.equal(JSON.parse(user.split('English speech: ')[1]), 'We need 東京 BIM by Friday. "Please confirm."');
  const defaults = localTranslationRequest({ presentation: true, text: 'Friday and Saturday', clean: false });
  assert.match(defaults.body.messages[1].content, /金曜日.*土曜日/);
});

test('presentation waits for more speech at abbreviations and meaning-changing connectors', () => {
  assert.equal(presentationClause('Please send the plans to Dr. Tanaka'), '');
  assert.equal(presentationClause('The work is at our U.S. headquarters'), '');
  assert.equal(presentationClause('We have made steady progress so far this week'), '');
  assert.equal(presentationClause('This is not only the cheapest choice, but also the fastest'), '');
  assert.equal(presentationClause('Please leave the door open, so that the team can get in'), '');
  assert.equal(presentationClause('Please leave the door open, so th'), ''); // ASR may send a partial word.
  assert.equal(presentationClause('Only if the client approves, but the team'), '');
  assert.equal(presentationClause('Please send the plans to Dr. Tanaka. She will check them'), 'Please send the plans to Dr. Tanaka.');
  assert.equal(presentationClause('The meeting starts at 9 a.m. Please arrive early'), '');
  assert.equal(presentationClause('The letter was signed by John F. Kennedy himself'), '');
  assert.equal(presentationClause('Then the team will use option B. After that we wait'), 'Then the team will use option B.');
  assert.equal(presentationClause('Most people do not get enough vitamin C. That matters'), 'Most people do not get enough vitamin C.');
  assert.equal(presentationClause('We finished the first inspection, but the contractor'), 'We finished the first inspection');
});

test('Japanese output drops spaces around digits and Latin words, any 9B quantization gets the interpreter prompt', async () => {
  const { parseLocalTranslation, tidyJapanese, usesInterpreterPrompt } = await import('../lib/translation.js');
  const reply = content => ({ choices: [{ message: { content } }] });
  assert.equal(parseLocalTranslation(reply('予算は前年比 5.5% 増の 1 万 5,000 ドルです。'), { text: 'x' }, 'en').ja, '予算は前年比5.5%増の1万5,000ドルです。');
  assert.equal(tidyJapanese('会議は 11 月 28 日、 Dr. Smith と 「BIM モデル」 を確認'), '会議は11月28日、Dr. Smithと「BIMモデル」を確認');
  // English output from Japanese speech is left alone.
  assert.equal(parseLocalTranslation(reply('Meet at 3 PM.'), { text: '三時に' }, 'ja').en, 'Meet at 3 PM.');
  assert.ok(usesInterpreterPrompt('/m/Qwen3.5-9B-Q5_K_M.gguf'));
  assert.ok(!usesInterpreterPrompt('Qwen3.5-4B-Q4_K_M.gguf'));
  assert.ok(!usesInterpreterPrompt(undefined));
});

test('9B presentation uses Japanese interpreter instructions and respects caption cleaning', () => {
  const model = '/models/Qwen3.5-9B-Q4_K_M.gguf';
  const input = { text: 'We can wait.', context: [], clean: false, presentation: true };
  const system = (request, selected) => localTranslationRequest(request, {}, selected).body.messages[0].content;
  assert.match(system(input, model), /英日会議通訳者/);
  assert.doesNotMatch(system(input, model), /言いよどみ/);
  assert.match(system({ ...input, clean: true }, model), /言いよどみ/);
  assert.doesNotMatch(system(input, 'Qwen3.5-4B-Q4_K_M.gguf'), /英日会議通訳者/);
  assert.doesNotMatch(system({ ...input, presentation: false }, model), /英日会議通訳者/);
});
test('phone calls keep Japanese direction for numeric replies and mixed names', () => {
  for (const text of ['0', '03-1234-5678です', 'ABC Bank']) {
    const { source, body } = localTranslationRequest({ phone: true, text, clean: true, context: ['古い発言', '番号は', '03'] });
    assert.equal(source, 'ja');
    assert.match(body.messages[0].content, /leading zeros/);
    assert.equal(body.messages[1].content, 'CONTEXT:\n番号は\n03\n\nTranslate into English.\nCURRENT: ' + text);
  }
});

import { phoneRequest, phoneResult } from '../lib/phone.js';
import { pronunciation } from '../lib/romaji.js';
test('phone romaji follows the displayed kana, including long vowels, particles and consonants', async () => {
  assert.equal(await pronunciation('クレジットカードで支払えますか？'), 'Kurejittokaado de shiharaemasu ka?');
  assert.equal(await pronunciation('私は病院へ行きます。'), 'Watashi wa byooin e ikimasu.');
  assert.equal(await pronunciation('ちょっと待ってください。'), 'Chotto matte kudasai.');
  assert.match(await pronunciation('午後四時です。'), /yoji/);
  const body = { choices: [{ message: { content: JSON.stringify({ en: 'Yes', ja: 'はい', romaji: 'No' }) } }] };
  assert.equal((await phoneResult('compose', body)).romaji, 'Hai');
  assert.equal(phoneRequest({task:'compose', topic:'General', text:' '.repeat(10)}), null);
});
