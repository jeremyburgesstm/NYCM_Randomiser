// Reads prompts from the public Google Sheet.

const SHEET = 'https://docs.google.com/spreadsheets/d/1eH15KHx395OANBRbxeTy60nr1HnNTjmc_lDYqiy4eHw';
const CACHE_KEY = 'midnight-prompts:sheet';

// Used only if the tab list can't be read and nothing is cached.
const KNOWN_TABS = [
  { name: '[2026] Round 1', gid: '706164309' },
  { name: '[2025] Round 1', gid: '95932166' },
  { name: '[2025] Round 2', gid: '1173565262' },
];

export function parseTabs(html) {
  const tabs = [];
  for (const m of html.matchAll(/items\.push\(\{name:\s*"((?:\\.|[^"\\])*)"[^}]*?gid:\s*"(\d+)"/g)) {
    const name = m[1]
      .replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})/gi, (_, x, u) => String.fromCharCode(parseInt(x || u, 16)))
      .replace(/\\(.)/g, '$1');
    tabs.push({ name, gid: m[2] });
  }
  return tabs;
}

// "[2026] Round 1" -> { year: "2026", round: "Round 1" }; null if there's no year.
export function parseTabName(name) {
  const m = name.match(/\b(20\d{2})\b/);
  if (!m) return null;
  const round = name.replace(m[0], '').replace(/[[\]()]/g, '').replace(/\s+/g, ' ').replace(/^[\s:–-]+|[\s:–-]+$/g, '');
  return { year: m[1], round: round || 'Other' };
}

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function toPrompts(csv, tab) {
  const info = parseTabName(tab.name);
  const [header = [], ...rows] = parseCsv(csv);
  const names = header.map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(['group', 'genre', 'subject', 'character'].map((k) => [k, names.indexOf(k)]));
  if (!info || col.genre < 0 || col.subject < 0 || col.character < 0) return [];
  const read = (row, key) => (row[col[key]] ?? '').replace(/\s+/g, ' ').trim();
  return rows
    .map((row, i) => ({
      id: `${tab.gid}:${i}`,
      ...info,
      group: read(row, 'group'),
      genre: read(row, 'genre'),
      subject: read(row, 'subject'),
      character: read(row, 'character'),
    }))
    .filter((p) => p.genre && p.subject && p.character);
}

async function getText(url) {
  const res = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Sheet returned ${res.status}`);
  return res.text();
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; }
}

// Returns { prompts, status } where status is 'live', 'partial' or 'saved'.
export async function loadPrompts() {
  const cache = readCache();
  let tabs = [];
  try {
    tabs = parseTabs(await getText(`${SHEET}/htmlview`)).filter((t) => parseTabName(t.name));
  } catch { /* fall back below */ }
  if (!tabs.length) tabs = cache?.tabs ?? KNOWN_TABS;

  const results = await Promise.allSettled(tabs.map(async (tab) =>
    toPrompts(await getText(`${SHEET}/gviz/tq?tqx=out:csv&headers=1&gid=${tab.gid}`), tab)));
  const prompts = results.flatMap((r) => r.value ?? []);
  const failed = results.some((r) => r.status === 'rejected');

  if (prompts.length && !failed) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ tabs, prompts })); } catch { /* storage is optional */ }
    return { prompts, status: 'live' };
  }
  if (cache?.prompts?.length) return { prompts: cache.prompts, status: 'saved' };
  if (prompts.length) return { prompts, status: 'partial' };
  throw new Error('No prompts could be loaded');
}
