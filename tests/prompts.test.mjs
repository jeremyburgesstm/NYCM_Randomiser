import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseTabName, parseTabs, toPrompts } from '../sheet.js';
import { countMixes, drawMix, drawReal, matches } from '../picker.js';

const none = () => ({ genre: new Set(), year: new Set(), round: new Set(), word: '' });
const P = (id, year, round, genre, subject, character) => ({ id, year, round, group: id, genre, subject, character });
const data = [
  P('1', '2025', 'Round 1', 'Horror', 'A wedding', 'A baker'),
  P('2', '2025', 'Round 2', 'Horror', 'A storm', 'A spy'),
  P('3', '2026', 'Round 1', 'Comedy', 'A heist', 'A wedding singer'),
  P('4', '2026', 'Round 1', 'Drama', 'A secret', 'A judge'),
];

test('parses escaped tab names and gids', () => {
  const html = String.raw`items.push({name: "\x5b2026\x5d Round 1", pageUrl: "https:\/\/x\/y", gid: "70"});items.push({name: "Notes", pageUrl: "z", gid: "8"});`;
  assert.deepEqual(parseTabs(html), [{ name: '[2026] Round 1', gid: '70' }, { name: 'Notes', gid: '8' }]);
  assert.deepEqual(parseTabName('[2026] Round 1'), { year: '2026', round: 'Round 1' });
  assert.deepEqual(parseTabName('2027 - Final'), { year: '2027', round: 'Final' });
  assert.equal(parseTabName('Notes'), null);
});

test('parses CSV quoting, and finds columns by name', () => {
  assert.deepEqual(parseCsv('"a, ""b""","c\nd"\r\ne,f'), [['a, "b"', 'c\nd'], ['e', 'f']]);
  const out = toPrompts('Character,Genre,Subject\nA cook,Horror,"One,  two"\n,Horror,Gap', { name: '[2025] Round 2', gid: '5' });
  assert.equal(out.length, 1);
  assert.equal(out[0].subject, 'One, two');
});

test('filters combine, with several values allowed in each', () => {
  const f = none(); f.genre = new Set(['Horror', 'Comedy']); f.word = ' WEDDING ';
  assert.deepEqual(matches(data, f).map((p) => p.id), ['1', '3']);
  f.year = new Set(['2026']);
  assert.deepEqual(matches(data, f).map((p) => p.id), ['3']);
});

test('real draws show every match before repeating, and never twice in a row', () => {
  const seen = new Set(); let last;
  for (let round = 0; round < 50; round++) {
    const ids = [];
    for (let i = 0; i < data.length; i++) {
      const id = drawReal(data, none(), seen, last).id;
      assert.notEqual(id, last); ids.push(id); last = id;
    }
    assert.equal(new Set(ids).size, data.length);
  }
});

test('mixes respect filters, the keyword and locks', () => {
  const f = none(); f.genre = new Set(['Drama']); f.word = 'wedding';
  assert.equal(countMixes(data, f), 7);
  for (let i = 0; i < 500; i++) {
    const m = drawMix(data, f);
    assert.equal(m.genre.text, 'Drama');
    assert.match(m.subject.text + m.character.text, /wedding/);
  }
  const subject = { text: 'A storm', year: '2025', round: 'Round 2' };
  const m = drawMix(data, f, { subject });
  assert.equal(m.subject, subject);
  assert.equal(m.character.text, 'A wedding singer');
  assert.equal(drawMix(data, f, { subject, character: { text: 'A spy' } }), null);
});

test('no matches returns null', () => {
  const f = none(); f.word = 'zzz';
  assert.equal(drawReal(data, f, new Set()), null);
  assert.equal(drawMix(data, f), null);
});
