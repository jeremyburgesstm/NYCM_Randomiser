// Filtering and drawing. No DOM access, so it can be tested on its own.

export const PARTS = ['genre', 'subject', 'character'];

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
const has = (value, word) => value.toLowerCase().includes(word);
const wordOf = (filters) => filters.word.trim().toLowerCase();
const inRound = (p, f) => (!f.year.size || f.year.has(p.year)) && (!f.round.size || f.round.has(p.round));

export function matches(prompts, f) {
  const word = wordOf(f);
  return prompts.filter((p) => inRound(p, f)
    && (!f.genre.size || f.genre.has(p.genre))
    && (!word || has(p.subject, word) || has(p.character, word)));
}

const part = (p, key) => ({ text: p[key], year: p.year, round: p.round });

// Draws an unseen match. `seen` is a Set of ids, and restarts once every match has been shown.
export function drawReal(prompts, filters, seen, currentId, rnd = Math.random) {
  const pool = matches(prompts, filters);
  if (!pool.length) return null;
  let fresh = pool.filter((p) => !seen.has(p.id));
  if (!fresh.length) {
    pool.forEach((p) => seen.delete(p.id));
    fresh = pool.length > 1 ? pool.filter((p) => p.id !== currentId) : pool;
  }
  const p = pick(fresh, rnd);
  seen.add(p.id);
  return { id: p.id, mixed: false, group: p.group, genre: part(p, 'genre'), subject: part(p, 'subject'), character: part(p, 'character') };
}

// In a mix, the genre filter limits only the genre: subjects and characters may come from any genre.
function mixPools(prompts, f) {
  const rows = prompts.filter((p) => inRound(p, f));
  const genres = new Map();
  for (const p of rows) {
    if (f.genre.size && !f.genre.has(p.genre)) continue;
    if (!genres.has(p.genre)) genres.set(p.genre, []);
    genres.get(p.genre).push(p);
  }
  return { rows, genres };
}

export function countMixes(prompts, f, locked = {}) {
  const word = wordOf(f);
  const { rows, genres } = mixPools(prompts, f);
  const values = (key) => (locked[key] ? [locked[key].text] : rows.map((p) => p[key]));
  const subjects = values('subject'), characters = values('character');
  const misses = (list) => list.filter((v) => !has(v, word)).length;
  const pairs = subjects.length * characters.length - (word ? misses(subjects) * misses(characters) : 0);
  return (locked.genre ? 1 : genres.size) * pairs;
}

// `locked` holds the parts to keep. `current` is avoided where there's an alternative.
export function drawMix(prompts, f, locked = {}, current = null, rnd = Math.random) {
  if (!countMixes(prompts, f, locked)) return null;
  const word = wordOf(f);
  const { rows, genres } = mixPools(prompts, f);
  const choose = (key, list) => {
    const others = list.filter((p) => p[key] !== current?.[key]?.text);
    return part(pick(others.length ? others : list, rnd), key);
  };
  const result = { mixed: true, ...locked };
  if (!result.genre) {
    const names = [...genres.keys()];
    const others = names.filter((g) => g !== current?.genre?.text);
    result.genre = part(pick(genres.get(pick(others.length ? others : names, rnd)), rnd), 'genre');
  }
  // With a keyword, one part must contain it. Fill that part first; the other is free.
  const open = ['subject', 'character'].filter((k) => !result[k]);
  const satisfied = !word || ['subject', 'character'].some((k) => result[k] && has(result[k].text, word));
  if (!satisfied) {
    const options = open.flatMap((k) => rows.filter((p) => has(p[k], word)).map((p) => [k, p]));
    const others = options.filter(([k, p]) => p[k] !== current?.[k]?.text);
    const [key, p] = pick(others.length ? others : options, rnd);
    result[key] = part(p, key);
  }
  for (const key of open) result[key] ??= choose(key, rows);
  return result;
}
