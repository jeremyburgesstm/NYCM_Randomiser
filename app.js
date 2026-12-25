import { loadPrompts } from './sheet.js';
import { PARTS, countMixes, drawMix, drawReal, matches } from './picker.js';

const $ = (id) => document.getElementById(id);
const RECENT_KEY = 'midnight-prompts:recent';
const RECENT_MAX = 10;
const HINTS = {
  real: 'A prompt exactly as it was assigned.',
  mix: 'Drawn separately. Lock any part to keep it.',
};
const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path class="shut" d="M8 11V8a4 4 0 0 1 8 0v3"/><path class="open" d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>';

let prompts = [];
let mode = 'real';
let current = null;
let timer = 0;
let messageTimer = 0;
const seen = new Set();
const locks = new Set();
const filters = { genre: new Set(), year: new Set(), round: new Set(), word: '' };
let recent = [];
try {
  const saved = JSON.parse(localStorage.getItem(RECENT_KEY));
  if (Array.isArray(saved)) recent = saved.filter((r) => PARTS.every((k) => r?.[k]?.text));
} catch { /* start empty */ }

const LONG_TEXT = 16; // characters that fit on one line at full size on a phone

const partEl = (key) => document.querySelector(`[data-part=${key}]`);
const valueEl = (key) => partEl(key).querySelector('.value');
function setValue(key, text) {
  valueEl(key).textContent = text;
  valueEl(key).classList.toggle('long', text.length > LONG_TEXT);
}
const lockedParts = () => Object.fromEntries([...locks].map((k) => [k, current[k]]));

function say(text) {
  clearTimeout(messageTimer);
  $('message').textContent = text;
  if (text) messageTimer = setTimeout(() => { $('message').textContent = ''; }, 5000);
}

function describeSource(p) {
  if (!p.mixed) return `${p.genre.year}, ${p.genre.round}${p.group ? `, group ${p.group}` : ''}`;
  const from = [...new Set(PARTS.map((k) => `${p[k].year} ${p[k].round}`))];
  return `Mixed from ${from.join(', ')}`;
}

function show(prompt, animate) {
  const previous = current;
  current = prompt;
  clearInterval(timer);
  const box = $('prompt');
  const finish = () => {
    clearInterval(timer);
    box.classList.remove('shuffling');
    for (const key of PARTS) {
      setValue(key, prompt[key].text);
      valueEl(key).classList.remove('rolling');
    }
  };
  $('source').textContent = describeSource(prompt);
  $('copy').disabled = false;
  $('announce').textContent = PARTS.map((k) => `${k}: ${prompt[k].text}`).join('. ');

  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
  // Changed parts flicker through other values, then settle one after another.
  const rolling = PARTS.filter((k) => previous?.[k].text !== prompt[k].text);
  const start = performance.now();
  box.classList.add('shuffling');
  rolling.forEach((k) => valueEl(k).classList.add('rolling'));
  const tick = () => {
    const elapsed = performance.now() - start;
    rolling.forEach((key, i) => {
      const done = elapsed >= 350 + i * 200;
      valueEl(key).classList.toggle('rolling', !done);
      setValue(key, done ? prompt[key].text : prompts[Math.floor(Math.random() * prompts.length)][key]);
    });
    if (elapsed >= 350 + rolling.length * 200) finish();
  };
  tick();
  timer = setInterval(tick, 60);
}

function draw() {
  if (mode === 'mix' && locks.size === PARTS.length) return say('Everything is locked. Unlock a part to draw again.');
  const next = mode === 'real'
    ? drawReal(prompts, filters, seen, current?.id)
    : drawMix(prompts, filters, lockedParts(), current);
  if (!next) return say('Nothing matches. Try removing a filter or a lock.');
  say('');
  show(next, true);
  recent = [next, ...recent].slice(0, RECENT_MAX);
  saveRecent();
}

function saveRecent() {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch { /* storage is optional */ }
  $('recent').hidden = !recent.length;
  $('recent-list').replaceChildren(...recent.map((p) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('span');
    title.textContent = PARTS.map((k) => p[k].text).join(' / ');
    const source = document.createElement('span');
    source.textContent = describeSource(p);
    button.append(title, source);
    button.addEventListener('click', () => {
      locks.clear();
      show(p, false);
      update();
      $('prompt').scrollIntoView({ block: 'center' });
    });
    li.append(button);
    return li;
  }));
}

function update() {
  const active = filters.genre.size + filters.year.size + filters.round.size + (filters.word.trim() ? 1 : 0);
  $('filters-title').textContent = active ? `Filters (${active})` : 'Filters';
  $('clear-filters').hidden = !active;
  document.querySelectorAll('.chips button').forEach((b) =>
    b.setAttribute('aria-pressed', filters[b.parentElement.dataset.filter].has(b.textContent)));

  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('hint').textContent = HINTS[mode];
  document.querySelectorAll('.lock').forEach((b) => {
    b.hidden = mode !== 'mix' || !current;
    b.setAttribute('aria-pressed', locks.has(b.dataset.lock));
  });

  if (!prompts.length) return;
  const n = mode === 'real' ? matches(prompts, filters).length : countMixes(prompts, filters, lockedParts());
  const noun = mode === 'real' ? 'prompt' : 'combination';
  $('count').textContent = `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;
}

function buildChips() {
  const values = (key) => [...new Set(prompts.map((p) => p[key]))];
  const options = {
    genre: values('genre').sort(),
    year: values('year').sort().reverse(),
    round: values('round').sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
  };
  for (const [key, list] of Object.entries(options)) {
    document.querySelector(`[data-filter=${key}]`).replaceChildren(...list.map((value) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = value;
      b.addEventListener('click', () => {
        if (!filters[key].delete(value)) filters[key].add(value);
        update();
      });
      return b;
    }));
  }
}

async function copy() {
  const text = PARTS.map((k) => `${k[0].toUpperCase()}${k.slice(1)}: ${current[k].text}`).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    say('Copied to your clipboard.');
  } catch {
    say('Copying was blocked. Select the text instead.');
  }
}

async function start() {
  $('draw').disabled = true;
  $('draw').textContent = 'Draw a prompt';
  $('source').textContent = 'Opening the archive…';
  try {
    const loaded = await loadPrompts();
    prompts = loaded.prompts;
    buildChips();
    $('draw').onclick = draw;
    draw();
    if (loaded.status === 'saved') say('Sheet unreachable. Showing your last saved copy.');
    if (loaded.status === 'partial') say("Some rounds couldn't be loaded. Reload to try again.");
  } catch {
    $('source').textContent = "Couldn't reach the sheet. Check your connection.";
    $('draw').textContent = 'Try again';
    $('draw').onclick = start;
  }
  $('draw').disabled = false;
  update();
}

for (const key of PARTS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lock';
  b.dataset.lock = key;
  b.setAttribute('aria-label', `Lock ${key}`);
  b.innerHTML = LOCK_ICON;
  b.addEventListener('click', () => {
    if (!locks.delete(key)) locks.add(key);
    update();
  });
  partEl(key).append(b);
}
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  mode = b.dataset.mode;
  locks.clear();
  update();
}));
$('word').addEventListener('input', (e) => { filters.word = e.target.value; update(); });
$('clear-filters').addEventListener('click', () => {
  filters.genre.clear(); filters.year.clear(); filters.round.clear();
  filters.word = $('word').value = '';
  update();
});
$('clear-recent').addEventListener('click', () => { recent = []; saveRecent(); });
$('copy').addEventListener('click', copy);
saveRecent();
update();
start();
