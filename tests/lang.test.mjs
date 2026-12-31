// 영어 화면: 사전에 빠진 말이 없고, 값이 들어갈 자리가 맞는지 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { NOTES } from '../web/updates.mjs';

const read = name => readFileSync(new URL('../web/' + name, import.meta.url), 'utf8');
const load = lang => { const g = vm.createContext({ URLSearchParams, URL, location: { search: '?lang=' + lang, href: 'https://t.test/?lang=' + lang } }); g.globalThis = g; g.self = g; vm.runInContext(read('en.js'), g); vm.runInContext(read('lang.js'), g); return g; };
const { EN } = load('en'), slots = s => [...new Set([...s.matchAll(/\{(\d+)/g)].map(m => m[1]))].sort().join();
const FILES = ['app.js', 'map.js', 'coach.mjs', 'recap.mjs', 'login.js', 'allow.js'];

/** _('글')과 _`글 ${값}`에서 사전의 열쇠를 뽑는다 */
function keys(src) {
  const out = [];
  for (const m of src.matchAll(/(?<![\w$.])_\((['"])((?:\\.|(?!\1).)*)\1\)/g)) out.push(vm.runInNewContext(m[1] + m[2] + m[1]));
  for (const m of src.matchAll(/(?<![\w$.])_\(?`/g)) {
    let i = m.index + m[0].length, key = '', n = 0;
    for (; src[i] !== '`'; i++) {
      if (src[i] === '\\') { key += src[i + 1] === 'n' ? '\n' : src[i + 1]; i++; continue; }
      if (src[i] !== '$' || src[i + 1] !== '{') { key += src[i]; continue; }
      key += `{${n++}}`;
      for (let depth = 1, tick = false; depth && ++i + 1 < src.length;) { if (i === src.indexOf('${', i - 1) && !depth) break; const c = src[i + 1]; if (c === '{') depth++; else if (c === '}') depth--; if (!depth) i++; }
    }
    out.push(key);
  }
  return out;
}

test('화면에 나오는 말은 모두 영어 사전에 있다', () => {
  for (const f of FILES) {
    const all = keys(read(f)).filter(k => /[가-힣]/.test(k));
    assert.ok(all.length, f);
    assert.deepEqual(all.filter(k => !(k in EN.words)), [], f);
  }
  const notes = NOTES.flatMap(n => [n.title, ...n.parts.flatMap(([name, list]) => [name, ...list])]);
  assert.deepEqual(notes.filter(k => !(k in EN.words)), [], 'updates.mjs');
  for (const f of ['index.html', 'login.html', 'allow.html']) {
    const text = read(f).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').match(/>[^<]*[가-힣][^<]*</g) ?? [];
    assert.deepEqual(text.flatMap(s => s.slice(1, -1).trim().split(' · ')).filter(k => /[가-힣]/.test(k)).filter(k => !(k in EN.words)), [], f);
  }
});
test('서버가 화면에 보내는 오류도 영어로 나온다', () => {
  const { _ } = load('en'), left = [];
  for (const f of ['allow.mjs', 'auth.mjs', 'collect.mjs', 'edits.mjs', 'grass.mjs', 'home.mjs', 'link.mjs', 'push.mjs', 'recap.mjs', 'report.mjs', 'worker.js']) {
    const src = readFileSync(new URL('../hosted/' + f, import.meta.url), 'utf8');
    for (const [, , text] of src.matchAll(/(?:Bad|ApiError|title:|body:|error:)[ (]*(['`])((?:\\.|(?!\1).)*[가-힣](?:\\.|(?!\1).)*)\1/g)) if (/[가-힣]/.test(_(text.replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, '7')))) left.push(f + ': ' + text);
  }
  assert.deepEqual(left, []);
});
test('영어에 한글이 남지 않고 값이 들어갈 자리가 같다', () => {
  for (const [k, v] of [...Object.entries(EN.words), ...Object.entries(EN.shapes)]) {
    assert.doesNotMatch(v, /[가-힣]/, k);
    if (k !== '글 {0}{1} · 답글 {2}{3}') assert.equal(slots(v), slots(k), k);
  }
});
test('수와 달에 맞는 말을 고르고, 한국어는 원문 그대로다', () => {
  const en = load('en'), ko = load('ko');
  assert.equal(vm.runInContext("_`글 ${1}개` + '/' + _`글 ${'2'}개` + '/' + _`${3}월 ${4}일`", en), '1 post/2 posts/Mar 4');
  assert.equal(vm.runInContext("_('3시간 미만') + '/' + _('내가 쓴 글')", en), 'Under 3 hours/내가 쓴 글');
  assert.equal(vm.runInContext("_('전체 · 12')", en), 'All · 12');
  assert.equal(vm.runInContext("_`글 ${1}개` + LANG", ko), '글 1개ko');
});
