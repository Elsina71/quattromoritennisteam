// Prove del punteggio del tennis: node tests/tennis.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
// tennis.js è uno script per il browser (crea "Tennis"): si carica in un contesto a parte
const ctx = {};
vm.runInNewContext(readFileSync(new URL('../js/tennis.js', import.meta.url), 'utf8') + '\nthis.Tennis = Tennis;', ctx);
const T = ctx.Tennis;

let n = 0;
const test = (name, fn) => { fn(); n++; };
const pts = (w, k) => Array(k).fill(w);          // k punti di fila a 'A' o 'B'
const game = w => pts(w, 4);                      // un game a zero
const games = (w, k) => Array(k).fill(0).flatMap(() => game(w));

test('punti del game: 15, 30, 40, parità, vantaggio', () => {
  const r = ev => T.replay({}, ['S0', ...ev]).label.join('-');
  assert.equal(r([]), '0-0');
  assert.equal(r(['A']), '15-0');
  assert.equal(r(['A', 'A', 'B']), '30-15');
  assert.equal(r(['A', 'A', 'A', 'B', 'B', 'B']), '40-40');
  assert.equal(r(['A', 'A', 'A', 'B', 'B', 'B', 'B']), '40-AD');
  assert.equal(T.gameCall(T.replay({}, ['S0', 'A', 'A', 'A', 'B', 'B', 'B'])), 'deuce');
  const st = T.replay({}, ['S0', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B']);
  assert.equal(st.g.join('-'), '0-1'); assert.equal(st.label.join('-'), '0-0');
});
test('punto decisivo (senza vantaggi)', () => {
  const st = T.replay({ noAd: true }, ['S0', 'A', 'A', 'A', 'B', 'B', 'B']);
  assert.equal(T.gameCall(st), 'decisive');
  assert.equal(T.replay({ noAd: true }, ['S0', 'A', 'A', 'A', 'B', 'B', 'B', 'B']).g.join('-'), '0-1');
});
test('il servizio cambia a ogni game; cambio campo dopo i game dispari', () => {
  let st = T.replay({}, ['S1']);
  assert.equal(st.server, 1);
  st = T.replay({}, ['S1', ...game('A')]);
  assert.equal(st.server, 0); assert.equal(st.change, true);   // dopo il 1° game si cambia campo
  st = T.replay({}, ['S1', ...game('A'), ...game('A')]);
  assert.equal(st.server, 1); assert.equal(st.change, false);
});
test('set a 6 con 2 game di scarto, poi set successivo', () => {
  let st = T.replay({}, ['S0', ...games('A', 6)]);
  assert.equal(T.scoreLine(st), '6-0'); assert.equal(JSON.stringify(st.won), JSON.stringify([1, 0])); assert.equal(st.g.join('-'), '0-0');
  // 6-5 non chiude il set, 7-5 sì
  const g65 = [...games('A', 5), ...games('B', 5), ...game('A')];
  st = T.replay({}, ['S0', ...g65]);
  assert.equal(st.sets.length, 0); assert.equal(st.g.join('-'), '6-5');
  st = T.replay({}, ['S0', ...g65, ...game('A')]);
  assert.equal(T.scoreLine(st), '7-5');
});
test('tie-break sul 6-6: ai 7 con 2 punti di scarto, servizio a 1 poi 2 punti', () => {
  const g66 = [...games('A', 5), ...games('B', 5), ...game('A'), ...game('B')];
  let st = T.replay({}, ['S0', ...g66]);
  assert.equal(st.tb, true); assert.equal(st.g.join('-'), '6-6');
  const first = st.server;
  assert.equal(T.replay({}, ['S0', ...g66, 'A']).server, 1 - first);      // dopo il 1° punto serve l'altro
  assert.equal(T.replay({}, ['S0', ...g66, 'A', 'B']).server, 1 - first); // ... per 2 punti
  assert.equal(T.replay({}, ['S0', ...g66, 'A', 'B', 'A']).server, first);
  st = T.replay({}, ['S0', ...g66, ...pts('A', 6), ...pts('B', 6)]);
  assert.equal(st.tb, true); assert.equal(st.label.join('-'), '6-6'); assert.equal(st.change, true);   // cambio ogni 6 punti
  st = T.replay({}, ['S0', ...g66, ...pts('A', 6), ...pts('B', 6), 'A', 'A']);
  assert.equal(T.scoreLine(st), '7-6(6)');
  assert.equal(st.server, 1 - first);   // il set dopo lo apre chi ha ricevuto per primo nel tie-break
});
test('partita al meglio dei 3 set e super tie-break ai 10 nel terzo', () => {
  const cfg = { sets: 3, last: 'super' };
  let st = T.replay(cfg, ['S0', ...games('A', 6), ...games('B', 6)]);
  assert.equal(st.superTb, true); assert.equal(st.tb, true);
  st = T.replay(cfg, ['S0', ...games('A', 6), ...games('B', 6), ...pts('A', 9), ...pts('B', 9)]);
  assert.equal(st.phase, 'play'); assert.equal(st.label.join('-'), '9-9');
  st = T.replay(cfg, ['S0', ...games('A', 6), ...games('B', 6), ...pts('A', 9), ...pts('B', 9), 'A', 'A']);
  assert.equal(st.phase, 'end'); assert.equal(st.winner, 0); assert.equal(T.scoreLine(st), '6-0 0-6 11-9');
});
test('ultimo set ai vantaggi: niente tie-break sul 6-6', () => {
  const cfg = { sets: 1, last: 'adv' };
  const g66 = [...games('A', 5), ...games('B', 5), ...game('A'), ...game('B')];
  const st = T.replay(cfg, ['S0', ...g66, ...game('A')]);
  assert.equal(st.tb, false); assert.equal(st.g.join('-'), '7-6'); assert.equal(st.phase, 'play');
  assert.equal(T.replay(cfg, ['S0', ...g66, ...game('A'), ...game('A')]).phase, 'end');
});
test('set brevi a 4 con tie-break sul 4-4; fine partita e ritiro', () => {
  const cfg = { sets: 3, games: 4 };
  let st = T.replay(cfg, ['S0', ...games('A', 4), ...games('A', 4)]);
  assert.equal(st.phase, 'end'); assert.equal(st.winner, 0); assert.equal(T.scoreLine(st), '4-0 4-0');
  st = T.replay(cfg, ['S0', ...games('A', 3), ...games('B', 3), ...game('A'), ...game('B')]);
  assert.equal(st.tb, true);
  st = T.replay(cfg, ['S0', ...game('A'), 'R0']);
  assert.equal(st.phase, 'end'); assert.equal(st.winner, 1); assert.equal(st.retired, 0);
  // dopo la fine le azioni in più non contano
  assert.equal(T.replay(cfg, ['S0', ...games('A', 8), 'B', 'B']).sets.length, 2);
});
test('cambi di campo contati (per girare il tabellone)', () => {
  assert.equal(T.replay({}, ['S0', ...game('A')]).ends, 1);
  assert.equal(T.replay({}, ['S0', ...games('A', 3)]).ends, 2);
  assert.equal(T.replay({}, ['S0', ...games('A', 2)]).ends, 1);
});
test('sintesi per la diretta', () => {
  const s = T.summary(T.replay({}, ['S0', ...games('A', 6), 'A', 'A', 'B']));
  assert.equal(JSON.stringify(s.sets), JSON.stringify(['6-0'])); assert.equal(JSON.stringify(s.p), JSON.stringify(['30', '15'])); assert.equal(s.phase, 'play');
});

console.log(`prove del punteggio del tennis: ${n} superate`);
