import kuromoji from 'kuromoji';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
// Convert the dictionary’s pronunciation, including particle readings, to romaji.
const kana = new Map();
for (const row of [
  'あいうえお a i u e o', 'かきくけこ ka ki ku ke ko', 'さしすせそ sa shi su se so',
  'たちつてと ta chi tsu te to', 'なにぬねの na ni nu ne no', 'はひふへほ ha hi fu he ho',
  'まみむめも ma mi mu me mo', 'やゆよ ya yu yo', 'らりるれろ ra ri ru re ro', 'わをん wa o n',
  'がぎぐげご ga gi gu ge go', 'ざじずぜぞ za ji zu ze zo', 'だぢづでど da ji zu de do',
  'ばびぶべぼ ba bi bu be bo', 'ぱぴぷぺぽ pa pi pu pe po', 'ぁぃぅぇぉゔ a i u e o vu'
]) {
  const [letters, ...sounds] = row.split(' ');
  [...letters].forEach((c,i) => kana.set(c, sounds[i]));
}
for (const c of 'きぎしじちぢにひびぴみり') {
  const base = kana.get(c).slice(0,-1);
  for (const [small,v] of Object.entries({ゃ:'a',ゅ:'u',ょ:'o'}))
    kana.set(c + small, base + (/^(sh|j|ch)$/.test(base) ? '' : 'y') + v);
}
for (const [k,v] of Object.entries({
  ふぁ:'fa',ふぃ:'fi',ふぇ:'fe',ふぉ:'fo',てぃ:'ti',でぃ:'di',とぅ:'tu',どぅ:'du',
  しぇ:'she',ちぇ:'che',じぇ:'je',うぃ:'wi',うぇ:'we',うぉ:'wo',つぁ:'tsa',つぃ:'tsi',つぇ:'tse',つぉ:'tso',
  ゔぁ:'va',ゔぃ:'vi',ゔぇ:'ve',ゔぉ:'vo',でゅ:'dyu',てゅ:'tyu'
})) kana.set(k,v);

export function romanize(text) {
  const input = text.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0)-96))
    .replace(/こんにちは/g,'こんにちわ').replace(/こんばんは/g,'こんばんわ');
  let result = '', double = false;
  for (let i=0; i<input.length; i++) {
    const c = input[i], pair = input.slice(i,i+2);
    if (c === 'っ') { double = true; continue; }
    if (c === 'ー') { result += result.slice(-1); continue; }
    let sound = kana.get(c);
    if (kana.has(pair) && pair.length === 2) { sound = kana.get(pair); i++; }
    if (!sound && c !== '・' && /[ぁ-鿿]/u.test(c)) throw new Error('Expected kana');
    if (sound && double) { result += sound.startsWith('ch') ? 't' : sound[0]; double = false; }
    if (sound && result.endsWith('n') && /^[aiueoy]/.test(sound)) result += "'";
    result += sound || ({'、':', ', '。':'. ', '・':' '})[c] || c;
  }
  return result.trim().replace(/\s+/g,' ').replace(/ +([,.?!])/g, '$1').replace(/^./, c => c.toUpperCase());
}

const dicPath = join(dirname(createRequire(import.meta.url).resolve('kuromoji/package.json')), 'dict');
let dictionary;
export async function pronunciation(text) {
  dictionary ??= new Promise((resolve, reject) => {
    kuromoji.builder({ dicPath }).build((err, tokenizer) => err ? reject(err) : resolve(tokenizer));
  });
  // IPADIC can read 四時 as yonji. Handle common clock expressions as units.
  const hours = ['れい','いち','に','さん','よ','ご','ろく','しち','はち','く','じゅう','じゅういち','じゅうに'];
  const tokenizer = await dictionary;
  const words = text.normalize('NFKC').split(/((?<![0-9一二三四五六七八九十])(?:[0-9]{1,2}|[一二三四五六七八九])時(?!間))/gu).flatMap((match, index) => {
    if (index % 2 === 0) return tokenizer.tokenize(match);
    const digits = match.slice(0,-1);
    const hour = /^\d/.test(digits) ? Number(digits) : '〇一二三四五六七八九'.indexOf(digits);
    return hours[hour] ? [{ pronunciation: hours[hour] + 'じ' }] : tokenizer.tokenize(match);
  });
  let kanaText = '';
  for (const word of words) {
    const attach = word.pos === '記号' || word.pos_detail_1 === '接尾' ||
      word.pos_detail_1 === '接続助詞' || (word.pos === '助動詞' && !['です','だ'].includes(word.basic_form));
    if (!attach) kanaText += ' ';
    kanaText += word.pronunciation || word.surface_form;
  }
  return romanize(kanaText.trim());
}
