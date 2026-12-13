'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const DAY = 24 * 60 * 60 * 1000;
// 라이트너 단계별 다음 복습까지의 일수. 아이용이라 어른용(1·3·7·14·30)보다 촘촘하게.
const INTERVALS = [0, 1, 2, 4, 7, 14];
const MAX_BOX = 5;
const SESSION_SIZE = 8;          // 한 번 퀴즈에 나오는 문제 수 (아이 집중 시간에 맞춤)
const STARS_PER_STICKER = 100;
const STICKERS = [
  '🦁', '🐯', '🐼', '🐨', '🐸', '🐵', '🦊', '🐰', '🐻', '🐷', '🐮', '🐔',
  '🐧', '🦄', '🐳', '🐬', '🦖', '🦕', '🐢', '🐙', '🦋', '🐞', '🚀', '🚂',
  '🚒', '🚓', '🚜', '🚁', '⛵', '🍦', '🍩', '🍉', '🍓', '🌈', '🌻', '🎈',
  '⚽', '🎸', '🐶', '🐱', '🦒', '🦓', '🐘', '🦉', '🦜', '🐠',
  '🦀', '🍭', '👑', '🏆',
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (w) => String(w ?? '').trim().toLowerCase();
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// 이모지 칸에는 그림 하나만 (여러 글자를 넣어도 첫 그림만 쓴다)
function firstEmoji(s) {
  s = String(s ?? '').trim();
  if (!s) return '';
  if (window.Intl?.Segmenter) {
    for (const { segment } of new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)) return segment;
  }
  return [...s][0];
}

// 어른용 앱과 같은 주소(zzornnum.github.io)에 올라가므로, 저장 이름에 kids.를 붙여 섞이지 않게 한다
const LS = {
  get: (k) => localStorage.getItem('kids.' + k),
  set: (k, v) => localStorage.setItem('kids.' + k, String(v)),
  del: (k) => localStorage.removeItem('kids.' + k),
};
const getStars = () => Number(LS.get('stars') || 0);
// 별 100개 = 스티커 1장. 스티커 50장(한 판)을 다 모으면 레벨이 1 오르고 스티커북은 0장부터 다시.
const MAX_LEVEL = 100;
const totalStickers = (stars = getStars()) => Math.floor(stars / STARS_PER_STICKER);
const levelOf = (total = totalStickers()) => Math.min(MAX_LEVEL, 1 + Math.floor(total / STICKERS.length));
// 지금 레벨에서 모은 스티커 수 (마지막 레벨에서는 50장에서 멈춤)
const stickerCount = (stars = getStars()) => {
  const total = totalStickers(stars);
  return levelOf(total) === MAX_LEVEL ? Math.min(STICKERS.length, total - (MAX_LEVEL - 1) * STICKERS.length) : total % STICKERS.length;
};

// 레벨별 모습: 단세포 → … → 사람 → 로봇. 단계마다 5레벨씩, 같은 단계 안에서는 점점 커지고 반짝임이 늘어난다.
const EVOLUTION = [
  { e: '🦠', name: '단세포', bg: '#E6F7F1' },
  { e: '🪼', name: '해파리', bg: '#E7F1FF' },
  { e: '🪱', name: '꿈틀 벌레', bg: '#FBEDE6' },
  { e: '🐚', name: '조개', bg: '#FFF1E3' },
  { e: '🦐', name: '새우', bg: '#FFE9E4' },
  { e: '🐟', name: '물고기', bg: '#E2F2FF' },
  { e: '🐸', name: '개구리', bg: '#E6F8E2' },
  { e: '🦎', name: '도마뱀', bg: '#EEF8DF' },
  { e: '🦖', name: '공룡', bg: '#E3F5E5' },
  { e: '🐿️', name: '다람쥐', bg: '#F7ECE0' },
  { e: '🐒', name: '원숭이', bg: '#F5EBDD' },
  { e: '🦍', name: '고릴라', bg: '#ECE8F2' },
  { e: '👶', name: '아기', bg: '#FFEFF4' },
  { e: '🧒', name: '어린이', bg: '#FFF4D9' },
  { e: '🧑', name: '어른', bg: '#FFF0E0' },
  { e: '🧑‍🔬', name: '과학자', bg: '#E8F1FF' },
  { e: '🦾', name: '사이보그', bg: '#E9EEF3' },
  { e: '🤖', name: '로봇', bg: '#E4EEF6' },
  { e: '🤖', name: '우주 로봇', bg: '#E5E3FA', acc: '🚀' },
  { e: '🤖', name: '전설의 로봇', bg: '#FFF3C4', acc: '👑' },
];
const LEVELS_PER_STAGE = MAX_LEVEL / EVOLUTION.length;   // 5
const stageOf = (level) => Math.min(EVOLUTION.length - 1, Math.floor((level - 1) / LEVELS_PER_STAGE));

// kids/evolution/1.png ~ 100.png 를 넣으면 그 그림을 쓰고, 없으면 이모지로 보여 준다.
const missingArt = new Set();
function creatureHTML(level, cls = '') {
  const st = EVOLUTION[stageOf(level)];
  const step = (level - 1) % LEVELS_PER_STAGE;           // 0~4: 같은 단계 안에서 자라는 정도
  const sparkles = ['', '✨', '✨⭐', '✨⭐✨', '🌟✨⭐✨'][step];
  const emoji = `<span class="cr-emoji" style="--s:${0.7 + step * 0.07}">${st.e}</span>`;
  const art = missingArt.has(level) ? emoji
    : `<img class="cr-img" src="evolution/${level}.png" alt="" onerror="missingArt.add(${level});this.replaceWith(document.createRange().createContextualFragment(this.dataset.fb))" data-fb='${emoji.replace(/'/g, '&#39;')}'>`;
  return `<div class="creature ${cls}" style="--bg:${st.bg}">
    ${art}${st.acc ? `<span class="cr-acc">${st.acc}</span>` : ''}
    ${sparkles ? `<span class="cr-spark">${sparkles}</span>` : ''}
  </div>`;
}
const creatureName = (level) => EVOLUTION[stageOf(level)].name;
// 받침 유무에 맞는 조사 (단세포가 / 공룡이, 단세포로 / 공룡으로 / 로봇으로)
const lastJong = (w) => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c < 11172 ? c % 28 : 0; };
const iGa = (w) => w + (lastJong(w) ? '이' : '가');
const euro = (w) => { const j = lastJong(w); return w + (j && j !== 8 ? '으로' : '로'); };

/* ───────────── 저장소 (IndexedDB) ───────────── */

const DB = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('wordbook-kids', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('words', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => { this._db = req.result; resolve(this._db); };
      req.onerror = () => reject(req.error);
    });
  },
  async _run(mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('words', mode);
      const result = fn(tx.objectStore('words'));
      tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  },
  all() { return this._run('readonly', (s) => s.getAll()); },
  put(word) { return this._run('readwrite', (s) => s.put(word)); },
  putMany(words) { return this._run('readwrite', (s) => { words.forEach((w) => s.put(w)); }); },
  remove(id) { return this._run('readwrite', (s) => s.delete(id)); },
  clear() { return this._run('readwrite', (s) => s.clear()); },
};

function newWord(fields) {
  return {
    word: fields.word.trim(),
    emoji: firstEmoji(fields.emoji),
    meaning: fields.meaning || '',
    exampleEn: fields.exampleEn || '',
    exampleKo: fields.exampleKo || '',
    createdAt: Date.now(),
    box: 1,
    due: 0,
    correct: 0,
    wrong: 0,
    lastReviewed: null,
  };
}

/* ───────────── 소리 ───────────── */

let enVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices();
  const us = voices.filter((v) => /^en[-_]US/i.test(v.lang));
  enVoice = us.find((v) => /Samantha|Google US English|Aria|Jenny|Ava/i.test(v.name))
    || us.find((v) => v.localService) || us[0]
    || voices.find((v) => /^en/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

function speak(text, rate = 0.8) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    if (enVoice) u.voice = enVoice;
    u.rate = rate;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
    setTimeout(resolve, 5000);
  });
}

// 효과음은 파일 없이 직접 합성 (오프라인에서도 동작)
let actx = null;
function tone(freqs, dur = 0.15, type = 'sine', gap = 0.1, vol = 0.22) {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime + 0.02;
    freqs.forEach((f, i) => {
      const o = actx.createOscillator();
      const g = actx.createGain();
      const t = t0 + i * gap;
      o.type = type;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  } catch { /* 소리가 안 나도 앱은 계속 */ }
}
const sfx = {
  tap: () => tone([660], 0.07, 'sine', 0, 0.12),
  right: () => tone([659, 784, 1047], 0.2, 'triangle', 0.1),
  wrong: () => tone([311, 247], 0.22, 'sine', 0.16, 0.18),
  fanfare: () => tone([523, 659, 784, 1047, 784, 1047], 0.22, 'triangle', 0.13),
};

/* ───────────── 아이 화면 ───────────── */

const kid = $('#kid');

let screenId = 0;   // 화면이 바뀌면 이전 화면의 예약된 소리·전환을 무시하기 위한 번호
const later = (ms, fn) => { const id = screenId; setTimeout(() => { if (id === screenId) fn(); }, ms); };

function setScreen(html, cls) {
  screenId++;
  window.speechSynthesis?.cancel();
  kid.className = 'screen ' + cls;
  kid.innerHTML = html;
  window.scrollTo(0, 0);
}

// "지호" → "지호야", "민준" → "민준아"
function greeting(name) {
  if (!name) return '안녕!';
  const c = name.charCodeAt(name.length - 1);
  const batchim = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  return `${name}${batchim ? '아' : '야'}, 안녕!`;
}

const wordPic = (w) => (w.emoji ? esc(w.emoji) : '<span class="pic-text">' + esc(w.meaning || '?') + '</span>');

async function renderHome() {
  const words = await DB.all();
  const now = Date.now();
  const due = words.filter((w) => w.due <= now).length;
  const stars = getStars();
  const got = stickerCount(stars);
  const level = levelOf();
  const toNext = STARS_PER_STICKER - (stars % STARS_PER_STICKER);

  let sub;
  if (!words.length) sub = '아직 단어가 없어요.<br>엄마 아빠한테 단어를 넣어 달라고 해요!';
  else if (words.length < 2) sub = '단어가 2개 넘게 있어야 퀴즈를 할 수 있어요.';
  else if (due) sub = `오늘 공부할 단어가 <b>${due}개</b> 있어요!`;
  else sub = '오늘 공부 끝! 🎉 더 놀아도 돼요.';

  setScreen(`
    <header class="topbar">
      <div class="star-pill" aria-label="별 ${stars}개">⭐ <b>${stars}</b></div>
      <button class="parent-btn" id="go-parent">🔒 부모</button>
    </header>
    <section class="hello">
      <button class="level-box" id="go-level" aria-label="레벨 ${level}">
        ${creatureHTML(level, 'mascot')}
        <span class="lv-tag">Lv.${level} <small>${creatureName(level)}</small></span>
      </button>
      <h1>${esc(greeting(LS.get('name') || ''))}</h1>
      <p>${sub}</p>
    </section>
    <div class="big-buttons">
      <button class="big b-quiz" id="go-quiz" ${words.length < 2 ? 'disabled' : ''}>
        <span class="ico">🎮</span><span class="lbl">퀴즈 놀이</span>
        ${due && words.length >= 2 ? `<span class="count">${due}</span>` : ''}
      </button>
      <button class="big b-cards" id="go-cards" ${!words.length ? 'disabled' : ''}>
        <span class="ico">📖</span><span class="lbl">단어 카드</span>
      </button>
      <button class="big b-stickers" id="go-stickers">
        <span class="ico">${got ? STICKERS[got - 1] : '🎁'}</span><span class="lbl">스티커북</span>
      </button>
    </div>
    <div class="next-sticker">
      ${level < MAX_LEVEL ? `
      <span>다음 스티커까지 ⭐ ${toNext}개 · 레벨 업까지 스티커 ${STICKERS.length - got}장</span>
      <div class="meter"><div style="width:${((STARS_PER_STICKER - toNext) / STARS_PER_STICKER) * 100}%"></div></div>
      <div class="meter lv"><div style="width:${(got / STICKERS.length) * 100}%"></div></div>` : '<span>👑 최고 레벨이에요! 정말 대단해요!</span>'}
    </div>
  `, 'home');

  $('#go-parent').onclick = () => { sfx.tap(); renderGate(); };
  $('#go-quiz').onclick = () => { sfx.tap(); startQuiz(); };
  $('#go-cards').onclick = () => { sfx.tap(); renderCards(); };
  $('#go-stickers').onclick = () => { sfx.tap(); renderStickers(); };
  $('#go-level').onclick = () => {
    sfx.right();
    const m = $('.mascot');
    m.classList.remove('wiggle'); void m.offsetWidth; m.classList.add('wiggle');
  };
}

const backBtn = '<button class="back-btn" id="back" aria-label="처음으로">🏠</button>';

/* ───── 단어 카드 ───── */

let cardWords = [];

async function renderCards() {
  cardWords = (await DB.all()).sort((a, b) => b.createdAt - a.createdAt);
  setScreen(`
    <header class="topbar">${backBtn}<h2>📖 단어 카드</h2><span></span></header>
    <p class="hint">카드를 누르면 소리가 나와요</p>
    <div class="card-grid">
      ${cardWords.map((w, i) => `
        <button class="mini-card" data-i="${i}">
          <span class="pic">${wordPic(w)}</span>
          <span class="en">${esc(w.word)}</span>
        </button>`).join('')}
    </div>
  `, 'cards');
  $('#back').onclick = renderHome;
  $('.card-grid').onclick = (e) => {
    const b = e.target.closest('[data-i]');
    if (b) openCard(Number(b.dataset.i));
  };
}

function openCard(i) {
  const w = cardWords[i];
  const old = $('.overlay');
  if (old) old.remove();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `
    <div class="word-card pop">
      <button class="close" aria-label="닫기">✕</button>
      <div class="pic-xl">${wordPic(w)}</div>
      <button class="en-xl" data-say="word">${esc(w.word)} <span class="spk">🔊</span></button>
      <div class="ko-xl">${esc(w.meaning)}</div>
      ${w.exampleEn ? `
        <button class="sentence" data-say="sentence">
          <span class="s-en">${esc(w.exampleEn)} <span class="spk">🔊</span></span>
          <span class="s-ko">${esc(w.exampleKo)}</span>
        </button>` : ''}
      <div class="card-nav">
        <button class="nav-btn" data-go="${i - 1}" ${i === 0 ? 'disabled' : ''} aria-label="이전">◀</button>
        <span>${i + 1} / ${cardWords.length}</span>
        <button class="nav-btn" data-go="${i + 1}" ${i === cardWords.length - 1 ? 'disabled' : ''} aria-label="다음">▶</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = (e) => {
    if (e.target === ov || e.target.closest('.close')) { ov.remove(); window.speechSynthesis?.cancel(); return; }
    const go = e.target.closest('[data-go]');
    if (go && !go.disabled) { sfx.tap(); openCard(Number(go.dataset.go)); return; }
    const say = e.target.closest('[data-say]');
    if (say) speak(say.dataset.say === 'word' ? w.word : w.exampleEn, say.dataset.say === 'word' ? 0.75 : 0.85);
  };
  // 옆으로 밀어서 넘기기
  let x0 = null;
  ov.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  ov.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) < 60) return;
    const j = dx < 0 ? i + 1 : i - 1;
    if (j >= 0 && j < cardWords.length) { sfx.tap(); openCard(j); }
  });
  setTimeout(() => speak(w.word, 0.75), 250);
}

/* ───── 스티커북 ───── */

function renderStickers() {
  const stars = getStars();
  const got = stickerCount(stars);
  setScreen(`
    <header class="topbar">${backBtn}<h2>🎁 Lv.${levelOf()} 스티커북</h2><div class="star-pill">⭐ <b>${stars}</b></div></header>
    <p class="hint">⭐ ${STARS_PER_STICKER}개마다 스티커 1장! ${STICKERS.length}장을 다 모으면 레벨 업! (${got} / ${STICKERS.length})</p>
    <div class="sticker-grid">
      ${STICKERS.map((s, i) => i < got
        ? `<div class="sticker got" style="--r:${(i * 37) % 17 - 8}deg">${s}</div>`
        : '<div class="sticker locked">?</div>').join('')}
    </div>
  `, 'stickers');
  $('#back').onclick = renderHome;
  $('.sticker-grid').onclick = (e) => {
    const s = e.target.closest('.sticker.got');
    if (!s) return;
    sfx.right();
    s.classList.remove('wiggle');
    void s.offsetWidth;
    s.classList.add('wiggle');
  };
}

/* ───── 퀴즈 ───── */

const quiz = { items: [], i: 0, pool: [], stars: 0, totalBefore: 0, locked: false };

// 많이 틀린 단어일수록 더 자주 뽑히도록 가중치
const weight = (w) => 1 + (4 * w.wrong) / (w.correct + w.wrong + 1) + (w.box === 1 ? 1 : 0);

function pickWeighted(words, n) {
  const pool = [...words];
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, w) => s + weight(w), 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) {
      r -= weight(pool[i]);
      if (r <= 0) break;
    }
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

async function startQuiz() {
  const words = await DB.all();
  if (words.length < 2) return renderHome();
  const now = Date.now();
  const due = words.filter((w) => w.due <= now);
  const rest = words.filter((w) => w.due > now);
  // 오늘 복습할 단어 먼저. 모자라면 다른 단어로 채워서 언제든 놀 수 있게 (채운 단어는 단계가 올라가지 않음)
  const main = pickWeighted(due, SESSION_SIZE);
  const extra = pickWeighted(rest, Math.min(SESSION_SIZE, words.length) - main.length);
  Object.assign(quiz, {
    items: [
      ...main.map((w) => ({ w, practice: false, retry: false, tries: 0 })),
      ...extra.map((w) => ({ w, practice: true, retry: false, tries: 0 })),
    ],
    i: 0, pool: words, stars: 0, totalBefore: totalStickers(), locked: false,
  });
  renderQuestion();
}

function quizHeader() {
  const pct = (quiz.i / quiz.items.length) * 100;
  return `
    <header class="topbar">
      ${backBtn}
      <div class="track"><div class="fill" style="width:${pct}%"></div><span class="runner" style="left:${pct}%">🐢</span></div>
      <div class="star-pill">⭐ <b id="q-stars">${quiz.stars}</b></div>
    </header>`;
}

function renderQuestion() {
  if (quiz.i >= quiz.items.length) return renderDone();
  const item = quiz.items[quiz.i];
  const w = item.w;

  // 처음 보는 단어는 문제 전에 먼저 소개
  if (!w.lastReviewed && !item.retry && !item.introduced) return renderIntro(item);

  // 영어 단어를 보여 주고 읽어 준 뒤 → 한글 뜻 고르기. 그림은 정답을 고른 뒤에만 보여 준다.
  if (!item.opts) {
    const n = Math.min(4, quiz.pool.length);
    const same = (a, b) => norm(a.word) === norm(b.word) || norm(a.meaning) === norm(b.meaning);
    const others = shuffle(quiz.pool.filter((x) => x.id !== w.id && x.meaning && !same(x, w)));
    const distract = [];
    for (const x of others) {
      if (distract.length >= n - 1) break;
      if (!distract.some((d) => same(d, x))) distract.push(x);
    }
    item.opts = shuffle([w, ...distract]);
  }

  setScreen(`
    ${quizHeader()}
    <div class="ask read">
      <div class="reveal" id="q-pic" aria-hidden="true"><span class="q-mark">?</span></div>
      <button class="en-q" id="q-say">${esc(w.word)} <span class="spk">🔊</span></button>
      ${wordStat(w)}
      <p>무슨 뜻일까요?</p>
    </div>
    <div class="options n${item.opts.length}">
      ${item.opts.map((o, k) => `
        <button class="opt c${k}" data-k="${k}"><span class="ko">${esc(o.meaning || '?')}</span></button>`).join('')}
    </div>
    <p class="feedback" id="feedback">&nbsp;</p>
  `, 'quiz');

  $('#back').onclick = () => { renderHome(); };
  $('#q-say').onclick = () => speak(w.word, 0.75);
  later(350, () => speak(w.word, 0.75));
  $('.options').onclick = (e) => {
    const b = e.target.closest('.opt');
    if (b && !b.disabled) choose(b, item.opts[Number(b.dataset.k)]);
  };
}

// 문제를 푸는 동안 보여 주는 이 단어의 단계(1~5)와 틀린 횟수
function wordStat(w) {
  const dots = Array.from({ length: MAX_BOX }, (_, i) => `<i class="${i < w.box ? 'on' : ''}"></i>`).join('');
  return `<div class="q-stat">
    <span class="q-box" aria-label="${w.box}단계"><span class="dots">${dots}</span> ${w.box}단계</span>
    <span class="q-wrong ${w.wrong ? '' : 'zero'}">✗ 틀린 횟수 ${w.wrong}</span>
  </div>`;
}

function renderIntro(item) {
  const w = item.w;
  setScreen(`
    ${quizHeader()}
    <div class="word-card intro pop">
      <div class="badge-new">✨ 새 단어예요!</div>
      <div class="pic-xl">${wordPic(w)}</div>
      <button class="en-xl" id="i-say">${esc(w.word)} <span class="spk">🔊</span></button>
      <div class="ko-xl">${esc(w.meaning)}</div>
      ${w.exampleEn ? `
        <button class="sentence" id="i-sent">
          <span class="s-en">${esc(w.exampleEn)} <span class="spk">🔊</span></span>
          <span class="s-ko">${esc(w.exampleKo)}</span>
        </button>` : ''}
    </div>
    <div class="center"><button class="go-btn" id="i-ok">알았어요! 👍</button></div>
  `, 'quiz');
  $('#back').onclick = renderHome;
  $('#i-say').onclick = () => speak(w.word, 0.75);
  if ($('#i-sent')) $('#i-sent').onclick = () => speak(w.exampleEn, 0.85);
  $('#i-ok').onclick = () => { sfx.tap(); item.introduced = true; renderQuestion(); };
  later(350, () => speak(w.word, 0.75));
}

async function record(item, firstTry) {
  if (item.retry) return;
  const w = item.w;
  const today = startOfDay(Date.now());
  w.lastReviewed = Date.now();
  if (firstTry) {
    w.correct++;
    if (!item.practice) {
      w.box = Math.min(w.box + 1, MAX_BOX);
      w.due = today + INTERVALS[w.box] * DAY;
    }
  } else {
    w.wrong++;
    w.box = 1;
    w.due = today + INTERVALS[1] * DAY;   // 내일 다시
  }
  await DB.put(w);
}

const PRAISE = ['Great!', 'Good job!', 'Awesome!', 'Super!', 'Wonderful!', 'Yay!'];

async function choose(btn, opt) {
  if (quiz.locked) return;
  const item = quiz.items[quiz.i];
  const w = item.w;
  const fb = $('#feedback');

  if (opt.id === w.id) {
    quiz.locked = true;
    btn.classList.add('right');
    $$('.opt').forEach((b) => { if (b !== btn) b.classList.add('dim'); });
    sfx.right();
    // 정답을 맞히면 그림이 짠 하고 나타난다
    const pic = $('#q-pic');
    pic.innerHTML = wordPic(w);
    pic.classList.add('shown');
    const first = item.tries === 0;
    if (first) {
      quiz.stars++;
      LS.set('stars', getStars() + 1);
      $('#q-stars').textContent = quiz.stars;
      flyStar(btn);
    }
    const praise = first ? pick(PRAISE) : '맞았어요!';
    fb.innerHTML = `<span class="praise">${praise}</span> ${esc(w.word)} = ${esc(w.meaning)}`;
    record(item, first);
    const id = screenId;
    await sleep(500);
    if (id !== screenId) return;
    await speak(w.word, 0.8);
    await sleep(1300);   // 나타난 그림을 볼 시간
    if (id !== screenId) return;
    quiz.i++;
    quiz.locked = false;
    renderQuestion();
  } else {
    item.tries++;
    btn.classList.add('wrong');
    btn.disabled = true;
    sfx.wrong();
    fb.textContent = '다시 읽고 골라 볼까요? 🔊';
    // 틀린 단어는 이번 퀴즈 끝에 한 번 더
    if (item.tries === 1 && !item.retry) quiz.items.push({ w, practice: true, retry: true, tries: 0 });
    later(600, () => speak(w.word, 0.7));
  }
}

function flyStar(fromEl) {
  const r = fromEl.getBoundingClientRect();
  const to = $('#q-stars').getBoundingClientRect();
  const s = document.createElement('div');
  s.className = 'fly-star';
  s.textContent = '⭐';
  s.style.left = r.left + r.width / 2 + 'px';
  s.style.top = r.top + r.height / 2 + 'px';
  document.body.appendChild(s);
  requestAnimationFrame(() => {
    s.style.transform = `translate(${to.left - r.left - r.width / 2}px, ${to.top - r.top - r.height / 2}px) scale(.6)`;
    s.style.opacity = '0.3';
  });
  setTimeout(() => s.remove(), 900);
}

function renderDone() {
  const total = quiz.items.filter((q) => !q.retry).length;
  const totalAfter = totalStickers();
  const newStickers = [];
  for (let t = quiz.totalBefore; t < totalAfter && newStickers.length < 6; t++) newStickers.push(STICKERS[t % STICKERS.length]);
  const lvBefore = levelOf(quiz.totalBefore);
  const lvAfter = levelOf(totalAfter);
  const evolved = stageOf(lvAfter) !== stageOf(lvBefore);
  const toNext = STARS_PER_STICKER - (getStars() % STARS_PER_STICKER);
  const title = quiz.stars >= total ? '전부 맞혔어요! 최고! 🏆' : quiz.stars >= total / 2 ? '참 잘했어요! 👏' : '끝까지 했어요! 멋져요! 💪';

  setScreen(`
    <div class="done pop">
      <div class="done-emoji">🎉</div>
      <h1>${title}</h1>
      <div class="earned">${'⭐'.repeat(quiz.stars) || '🌱'}</div>
      <p>별 <b>${quiz.stars}개</b>를 모았어요!</p>
      ${lvAfter > lvBefore ? `
        <div class="level-up">
          <p class="lu-title">🎊 레벨 업! Lv.${lvAfter} 🎊</p>
          ${creatureHTML(lvAfter, 'lu-creature')}
          <p>${evolved ? `<b>${euro(creatureName(lvAfter))}</b> 진화했어요!` : `<b>${iGa(creatureName(lvAfter))}</b> 더 자랐어요!`}<br>스티커북은 새로 시작해요.</p>
        </div>` : newStickers.length ? `
        <div class="new-sticker">
          <p>새 스티커를 받았어요!</p>
          <div class="big-sticker">${newStickers.join(' ')}</div>
        </div>` : lvAfter < MAX_LEVEL ? `<p class="hint">다음 스티커까지 ⭐ ${toNext}개!</p>` : ''}
      <div class="done-buttons">
        <button class="go-btn" id="again">한 번 더! 🔁</button>
        <button class="go-btn alt" id="home">처음으로 🏠</button>
      </div>
    </div>
  `, 'done');
  confetti();
  sfx.fanfare();
  $('#again').onclick = () => { sfx.tap(); startQuiz(); };
  $('#home').onclick = () => { sfx.tap(); renderHome(); };
}

function confetti() {
  const colors = ['#FF7A6B', '#FFC93C', '#4CCB98', '#4FB3F0', '#A98BEA'];
  const box = document.createElement('div');
  box.className = 'confetti';
  box.innerHTML = Array.from({ length: 60 }, () =>
    `<i style="left:${Math.random() * 100}%;background:${pick(colors)};animation-delay:${Math.random() * 0.8}s;animation-duration:${2 + Math.random() * 1.5}s;transform:rotate(${Math.random() * 360}deg)"></i>`).join('');
  kid.appendChild(box);
  setTimeout(() => box.remove(), 4500);
}

/* ───── 부모 잠금 (비밀번호 4자리) ───── */

const PIN_LEN = 4;

// mode: enter(비밀번호 입력) · create(새로 만들기) · confirm(한 번 더) · forgot(잊었을 때 어려운 곱셈으로 다시 만들기)
function renderGate(mode = LS.get('pin') ? 'enter' : 'create', firstPin = '', msg = '') {
  const forgot = mode === 'forgot';
  const a = 12 + Math.floor(Math.random() * 17);
  const b = 6 + Math.floor(Math.random() * 4);
  const TEXT = {
    enter: ['🔒 부모님 확인', '부모 비밀번호 4자리를 눌러 주세요.'],
    create: ['🔑 비밀번호 만들기', '아이가 모르는 숫자 4자리를 정해 주세요.<br>부모 메뉴에 들어갈 때 써요.'],
    confirm: ['🔑 한 번 더', '확인을 위해 같은 번호를 한 번 더 눌러 주세요.'],
    forgot: ['🔑 비밀번호 다시 만들기', '곱셈의 답을 맞히면 비밀번호를 새로 만들 수 있어요.'],
  };
  let typed = '';
  let misses = 0;

  setScreen(`
    <header class="topbar">${backBtn}<h2>${TEXT[mode][0]}</h2><span></span></header>
    <div class="gate">
      <p>${TEXT[mode][1]}</p>
      ${forgot
        ? `<div class="gate-q" id="g-box">${a} × ${b} = <span id="g-ans" class="g-ans">?</span></div>`
        : `<div class="pin-dots" id="g-box">${'<i></i>'.repeat(PIN_LEN)}</div>`}
      <div class="keypad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
        <button data-n="del" aria-label="지우기">⌫</button>
        <button data-n="0">0</button>
        ${forgot ? '<button data-n="ok" class="ok">확인</button>' : '<span></span>'}
      </div>
      <p id="g-msg" class="g-msg">${msg || '&nbsp;'}</p>
      ${mode === 'enter' ? '<button class="forgot" id="g-forgot">비밀번호를 잊었어요</button>' : ''}
    </div>
  `, 'gate');

  $('#back').onclick = renderHome;
  if ($('#g-forgot')) $('#g-forgot').onclick = () => renderGate('forgot');

  const draw = () => {
    if (forgot) $('#g-ans').textContent = typed || '?';
    else $$('#g-box i').forEach((d, i) => d.classList.toggle('on', i < typed.length));
  };
  const fail = (text) => {
    typed = '';
    draw();
    $('#g-msg').textContent = text;
    const box = $('#g-box');
    box.classList.remove('shake');
    void box.offsetWidth;
    box.classList.add('shake');
    sfx.wrong();
  };

  const submit = () => {
    if (forgot) {
      if (Number(typed) === a * b) return renderGate('create', '', '이제 새 비밀번호를 정해 주세요.');
      if (++misses >= 3) return renderHome();
      return fail('답이 틀렸어요.');
    }
    if (mode === 'enter') {
      if (typed === LS.get('pin')) return openParent();
      if (++misses >= 5) return renderHome();
      return fail('비밀번호가 틀렸어요.');
    }
    if (mode === 'create') return renderGate('confirm', typed);
    if (typed === firstPin) {   // confirm
      LS.set('pin', typed);
      return openParent();
    }
    return renderGate('create', '', '두 번 누른 번호가 달라요. 다시 정해 주세요.');
  };

  let busy = false;
  $('.keypad').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.n;
    if (!k || busy) return;
    sfx.tap();
    if (k === 'ok') return submit();
    if (k === 'del') typed = typed.slice(0, -1);
    else if (typed.length < (forgot ? 3 : PIN_LEN)) typed += k;
    draw();
    if (!forgot && typed.length === PIN_LEN) {
      busy = true;   // 마지막 점이 찍힌 걸 잠깐 보여 준 뒤 확인
      setTimeout(() => { busy = false; submit(); }, 180);
    }
  };
}

// 부모 메뉴 설정 탭에서 비밀번호 바꾸기
function changePin() {
  $('#parent').hidden = true;
  kid.hidden = false;
  renderGate('create');
}

/* ───────────── 부모 화면 ───────────── */

function openParent() {
  kid.hidden = true;
  kid.innerHTML = '';
  $('#parent').hidden = false;
  showTab('add');
}

$('#p-exit').onclick = () => {
  $('#parent').hidden = true;
  kid.hidden = false;
  closeReview();
  setStatus('');
  renderHome();
};

function showTab(tab) {
  $$('.p-tab').forEach((t) => { t.hidden = t.id !== 'tab-' + tab; });
  $$('.p-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo(0, 0);
  if (tab === 'list') renderList();
  if (tab === 'settings') renderSettings();
}
$$('.p-tabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

/* ───── Gemini ───── */

const API = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_LIST_TTL = 7 * DAY;
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

const WORD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    words: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING', description: '영어 단어 (기본형, 소문자. 고유명사만 대문자)' },
          emoji: { type: 'STRING', description: '단어를 가장 잘 보여 주는 이모지 정확히 1개' },
          meaning: { type: 'STRING', description: '6살 아이가 알아듣는 쉬운 한국어 뜻. 1개, 많아야 2개' },
          exampleEn: { type: 'STRING', description: '아이가 쓰는 아주 쉽고 짧은 영어 문장 (3~7단어)' },
          exampleKo: { type: 'STRING', description: '예문의 쉬운 한국어 번역' },
        },
        required: ['word', 'emoji', 'meaning', 'exampleEn', 'exampleKo'],
      },
    },
  },
  required: ['words'],
};

const PROMPT_COMMON =
  '6살 아이가 처음 배우는 영어 단어장입니다. 각 단어마다 단어를 가장 잘 보여 주는 이모지 1개(추상적인 단어도 가장 가까운 느낌의 이모지), ' +
  '아이가 바로 알아듣는 쉬운 한국어 뜻(짧게 1개, 꼭 필요하면 2개), 아이가 실제로 말할 만한 아주 쉽고 짧은 영어 예문 1개(3~7단어), ' +
  '그 예문의 쉬운 한국어 번역을 작성해 주세요. 어려운 단어나 어른 말투는 쓰지 마세요.';

const PROMPT_PHOTO =
  '이 사진은 아이의 영어 교재, 그림 단어 카드, 또는 손으로 쓴 단어 목록입니다. 사진에 있는 영어 단어를 빠짐없이 모두 찾아 주세요. ' +
  '손글씨가 흐리면 가장 그럴듯한 실제 영어 단어로 바로잡고, 사진에 한글 뜻이 있으면 그 뜻을 우선 반영하세요. ' +
  '영어 단어가 하나도 없으면 빈 배열을 돌려주세요. ' + PROMPT_COMMON;

const promptText = (words) =>
  '다음 영어 단어들에 대해 작성해 주세요. 철자가 틀린 것은 올바른 철자로 고쳐 주세요.\n' +
  words.map((w) => '- ' + w).join('\n') + '\n' + PROMPT_COMMON;

function apiKey() {
  const key = LS.get('apiKey');
  if (!key) throw new Error('설정 탭에서 Gemini API 키를 먼저 넣어 주세요. (기본 단어 세트는 키 없이도 돼요)');
  return key;
}

async function detectModels(key) {
  const res = await fetch(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `연결 실패 (${res.status})`);
  }
  const { models = [] } = await res.json();
  const candidates = models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/tts|image|audio|live|thinking|exp/.test(n));
  const version = (n) => parseFloat(n.match(/^gemini-([\d.]+)/)[1]);
  const rank = (n) => version(n) * 10 - (/lite/.test(n) ? 100 : 0) - (/preview/.test(n) ? 6 : 0) - (/\d{3,}$/.test(n) ? 1 : 0);
  candidates.sort((a, b) => rank(b) - rank(a));
  const list = candidates.length ? candidates.slice(0, 6) : FALLBACK_MODELS;
  LS.set('models', JSON.stringify({ at: Date.now(), list }));
  return list;
}

async function modelOrder(key) {
  let cached = null;
  try { cached = JSON.parse(LS.get('models')); } catch { /* 새로 조회 */ }
  let list = cached && Date.now() - cached.at < MODEL_LIST_TTL ? cached.list : null;
  if (!list) list = await detectModels(key).catch(() => FALLBACK_MODELS);
  const recent = Date.now() - Number(LS.get('modelAt') || 0) < 60 * 60 * 1000;
  const first = recent ? LS.get('model') : null;
  return [...new Set([first, ...list].filter(Boolean))];
}

function callModel(key, model, parts) {
  return fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: WORD_SCHEMA, temperature: 0.3 },
    }),
  });
}

async function askGemini(parts, onRetry = () => {}) {
  const key = apiKey();
  const models = await modelOrder(key);
  let last = null;
  for (const [i, model] of models.entries()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (i || attempt) onRetry(`서버가 붐벼서 다시 시도하는 중… (${i + 1}/${models.length})`);
      let res;
      try {
        res = await callModel(key, model, parts);
      } catch {
        throw new Error('인터넷 연결을 확인해 주세요.');
      }
      if (res.ok) {
        const data = await res.json();
        const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
        if (!text) { last = { status: 0, msg: 'AI 응답이 비어 있어요.' }; break; }
        LS.set('model', model);
        LS.set('modelAt', Date.now());
        const parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
        return (parsed.words || []).filter((w) => w.word && w.word.trim());
      }
      const err = await res.json().catch(() => ({}));
      const msg = err.error?.message || '';
      if (res.status === 400 && /API key/i.test(msg)) throw new Error('API 키가 올바르지 않아요. 설정에서 확인해 주세요.');
      last = { status: res.status, msg };
      if ((res.status === 503 || res.status === 500) && attempt === 0) { await sleep(2500); continue; }
      break;
    }
  }
  if (last?.status === 429) throw new Error('무료 사용량 한도에 걸렸어요. 1~2분 뒤(하루 한도라면 내일) 다시 시도해 주세요.');
  if (last?.status === 503 || last?.status === 500) throw new Error('지금 구글 서버가 붐벼요. 1~2분 뒤 다시 시도해 주세요.');
  throw new Error(last?.msg || '요청에 실패했어요. 다시 시도해 주세요.');
}

async function imageToBase64(file, maxSide = 1600) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

/* ───── 단어 넣기 ───── */

let reviewItems = [];
let reviewEditing = false;

function setStatus(msg, isError = false) {
  const el = $('#add-status');
  el.hidden = !msg;
  el.textContent = msg || '';
  el.classList.toggle('error', isError);
}

$('#packs').innerHTML = PACKS.map((p, i) =>
  `<button class="pack" data-p="${i}"><span>${p.icon}</span>${p.name}<small>${p.words.length}개</small></button>`).join('');
$('#packs').onclick = (e) => {
  const b = e.target.closest('[data-p]');
  if (!b) return;
  const pack = PACKS[Number(b.dataset.p)];
  setStatus('');
  openReview(pack.words.map(([word, emoji, meaning, exampleEn, exampleKo]) => ({ word, emoji, meaning, exampleEn, exampleKo })));
};

async function handlePhoto(file) {
  if (!file) return;
  const preview = $('#photo-preview');
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  closeReview();
  setStatus('사진에서 단어를 찾는 중… (10~30초)');
  try {
    const data = await imageToBase64(file);
    const words = await askGemini([{ inlineData: { mimeType: 'image/jpeg', data } }, { text: PROMPT_PHOTO }], (m) => setStatus(m));
    if (!words.length) return setStatus('사진에서 영어 단어를 찾지 못했어요. 더 밝고 가까이 찍어 보세요.', true);
    setStatus('');
    openReview(words);
  } catch (err) {
    setStatus(err.message, true);
  }
}
$('#photo-camera').addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });
$('#photo-gallery').addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });

const typedWords = () => [...new Set($('#word-input').value.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean))];

$('#btn-ai').addEventListener('click', async () => {
  const words = typedWords();
  if (!words.length) return setStatus('단어를 입력해 주세요.', true);
  closeReview();
  setStatus('그림·뜻·예문을 만드는 중…');
  $('#btn-ai').disabled = true;
  try {
    const result = await askGemini([{ text: promptText(words) }], (m) => setStatus(m));
    setStatus('');
    openReview(result);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    $('#btn-ai').disabled = false;
  }
});

$('#btn-manual').addEventListener('click', () => {
  const words = typedWords();
  if (!words.length) return setStatus('단어를 입력해 주세요.', true);
  setStatus('');
  openReview(words.map((word) => ({ word, emoji: '', meaning: '', exampleEn: '', exampleKo: '' })));
});

async function openReview(items, { editing = false } = {}) {
  reviewEditing = editing;
  const existing = new Map((await DB.all()).map((w) => [norm(w.word), w]));
  reviewItems = items.map((it) => {
    const dup = editing ? null : existing.get(norm(it.word));
    return {
      word: it.word || '', emoji: firstEmoji(it.emoji), meaning: it.meaning || '',
      exampleEn: it.exampleEn || '', exampleKo: it.exampleKo || '',
      id: editing ? it.id : dup?.id, dup: !!dup, checked: !dup,
    };
  });
  renderReview();
  $('#review').hidden = false;
  $('#review').scrollIntoView({ behavior: 'smooth' });
}

function closeReview() {
  reviewItems = [];
  $('#review').hidden = true;
  $('#review-list').innerHTML = '';
}

function renderReview() {
  $('#review-list').innerHTML = reviewItems.map((it, i) => `
    <div class="panel review-card ${it.checked ? '' : 'off'}" data-i="${i}">
      <div class="top">
        ${reviewEditing ? '' : `<input type="checkbox" data-f="checked" ${it.checked ? 'checked' : ''} aria-label="저장">`}
        <input type="text" class="emoji-input" data-f="emoji" value="${esc(it.emoji)}" placeholder="🙂" aria-label="그림">
        <input type="text" data-f="word" value="${esc(it.word)}" placeholder="영어 단어" autocapitalize="off">
        <input type="text" data-f="meaning" value="${esc(it.meaning)}" placeholder="뜻">
      </div>
      ${it.dup ? '<span class="badge bad">이미 있는 단어 · 체크하면 내용을 덮어써요 (학습 기록은 유지)</span>' : ''}
      <input type="text" data-f="exampleEn" value="${esc(it.exampleEn)}" placeholder="쉬운 영어 예문" autocapitalize="off">
      <input type="text" data-f="exampleKo" value="${esc(it.exampleKo)}" placeholder="예문 해석">
    </div>`).join('');
  $('#btn-review-save').textContent = reviewEditing ? '수정 저장' : '선택한 단어 저장';
}

$('#review-list').addEventListener('input', (e) => {
  const card = e.target.closest('[data-i]');
  const f = e.target.dataset.f;
  if (!card || !f) return;
  const it = reviewItems[Number(card.dataset.i)];
  if (f === 'checked') {
    it.checked = e.target.checked;
    card.classList.toggle('off', !it.checked);
  } else {
    it[f] = e.target.value;
  }
});

$('#btn-review-cancel').addEventListener('click', () => {
  const wasEditing = reviewEditing;
  closeReview();
  if (wasEditing) showTab('list');
});

$('#btn-review-save').addEventListener('click', async () => {
  const chosen = reviewItems.filter((it) => (reviewEditing || it.checked) && it.word.trim());
  if (!chosen.length) return setStatus('저장할 단어가 없어요.', true);
  const existing = new Map((await DB.all()).map((w) => [w.id, w]));
  const records = chosen.map((it) => {
    const content = {
      word: it.word.trim(), emoji: firstEmoji(it.emoji), meaning: it.meaning.trim(),
      exampleEn: it.exampleEn.trim(), exampleKo: it.exampleKo.trim(),
    };
    const old = it.id != null && existing.get(it.id);
    return old ? { ...old, ...content } : newWord(content);
  });
  await DB.putMany(records);
  const wasEditing = reviewEditing;
  closeReview();
  if (wasEditing) return showTab('list');
  $('#word-input').value = '';
  $('#photo-preview').hidden = true;
  setStatus(`✅ ${records.length}개 저장했어요.`);
  window.scrollTo(0, 0);
});

/* ───── 단어 목록 ───── */

const fmtDate = (t) => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
const LIST_SORTS = {
  new: (a, b) => b.createdAt - a.createdAt,
  alpha: (a, b) => norm(a.word).localeCompare(norm(b.word)),
  wrong: (a, b) => b.wrong - a.wrong || a.box - b.box,
  weak: (a, b) => a.box - b.box || b.wrong - a.wrong,
};

async function renderList() {
  const words = await DB.all();
  const q = norm($('#search').value);
  const list = (q ? words.filter((w) => norm(w.word).includes(q) || w.meaning.includes(q)) : words)
    .sort(LIST_SORTS[$('#sort').value] || LIST_SORTS.new);
  $('#list-count').textContent = q ? `${list.length}개 찾음 (전체 ${words.length}개)` : `전체 ${words.length}개`;
  $('#word-list').innerHTML = list.map((w) => `
    <li data-id="${w.id}">
      <span class="l-pic">${esc(w.emoji || '·')}</span>
      <span class="l-word">
        <span class="l-head"><b>${esc(w.word)}</b> <span class="muted">${esc(w.meaning)}</span>
          ${w.wrong ? `<span class="badge bad">✗${w.wrong}</span>` : ''}<span class="badge">${w.box}단계</span></span>
        <small>맞힘 ${w.correct} · 틀림 ${w.wrong} · ${w.lastReviewed ? '다음 복습 ' + (w.due <= Date.now() ? '지금' : fmtDate(w.due)) : '아직 안 배움'}</small>
      </span>
      <button class="btn-icon" data-act="speak" aria-label="듣기">🔊</button>
      <button class="btn-icon" data-act="edit" aria-label="수정">✏️</button>
      <button class="btn-icon" data-act="delete" aria-label="삭제">🗑️</button>
    </li>`).join('') || '<p class="muted center">단어가 없어요.</p>';
}

$('#search').addEventListener('input', renderList);
$('#sort').addEventListener('change', renderList);

$('#word-list').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const li = e.target.closest('li');
  if (!act || !li) return;
  const id = Number(li.dataset.id);
  const w = (await DB.all()).find((x) => x.id === id);
  if (!w) return;
  if (act === 'speak') return speak(w.word);
  if (act === 'delete') {
    if (confirm(`'${w.word}'을(를) 삭제할까요?`)) { await DB.remove(id); renderList(); }
    return;
  }
  if (act === 'edit') {
    showTab('add');
    openReview([w], { editing: true });
  }
});

/* ───── 설정 ───── */

async function renderSettings() {
  $('#kid-name').value = LS.get('name') || '';
  $('#api-key').value = LS.get('apiKey') || '';
  $('#sheet-url').value = sheetLink();
  if (!syncing) $('#sheet-status').textContent = sheetStatusText();
  const words = await DB.all();
  const mastered = words.filter((w) => w.box === MAX_BOX).length;
  const weak = words.filter((w) => w.box === 1 && w.wrong > 0).length;
  const due = words.filter((w) => w.due <= Date.now()).length;
  $('#stats').innerHTML =
    `단어 <b>${words.length}</b>개 · 오늘 복습 <b>${due}</b>개 · 다 외운 단어 <b>${mastered}</b>개 · 요즘 틀린 단어 <b>${weak}</b>개<br>` +
    `레벨 <b>${levelOf()}</b> (${creatureName(levelOf())}) · 모은 별 <b>${getStars()}</b>개 · 이번 레벨 스티커 <b>${stickerCount()}</b> / ${STICKERS.length}장`;
}

$('#btn-name-save').addEventListener('click', () => {
  const name = $('#kid-name').value.trim();
  if (name) LS.set('name', name); else LS.del('name');
  $('#btn-name-save').textContent = '저장됨 ✓';
  setTimeout(() => { $('#btn-name-save').textContent = '저장'; }, 1500);
});

$('#btn-pin').addEventListener('click', changePin);

$('#btn-key-toggle').addEventListener('click', () => {
  const input = $('#api-key');
  input.type = input.type === 'password' ? 'text' : 'password';
  $('#btn-key-toggle').textContent = input.type === 'password' ? '보기' : '숨기기';
});

$('#btn-key-save').addEventListener('click', async () => {
  const key = $('#api-key').value.trim();
  const status = $('#key-status');
  if (!key) { status.textContent = '키를 입력해 주세요.'; return; }
  status.textContent = '연결 확인 중…';
  try {
    const list = await detectModels(key);
    LS.set('apiKey', key);
    LS.set('model', list[0]);
    status.textContent = `✅ 연결됐어요. 사용 모델: ${list[0]}`;
  } catch (err) {
    status.textContent = '❌ ' + err.message;
  }
});

/* ───── 구글 시트 동기화 (시트 → 앱, 한 방향) ───── */

const SHEET_AUTO_GAP = 30 * 60 * 1000; // 앱을 열 때 자동 동기화는 30분에 한 번까지
// 기본으로 연결되는 시트 (부모 구글 드라이브의 '아이 영어 단어장'). 설정에서 다른 링크로 바꾸거나 비워서 끌 수 있다.
const DEFAULT_SHEET = 'https://docs.google.com/spreadsheets/d/1hpjAaLwdWS05XTxIkjDftSPM0VjA7AoC_j6GBGe3fKY/edit';
const sheetLink = () => LS.get('sheetUrl') ?? DEFAULT_SHEET;

// 시트 링크 → CSV 주소. 일반 편집 링크(/d/ID/edit#gid=..)와 '웹에 게시' CSV 링크 둘 다 받는다.
function sheetCsvUrl(link) {
  link = String(link || '').trim();
  if (/\/spreadsheets\/d\/e\//.test(link)) {
    const u = new URL(link);
    u.pathname = u.pathname.replace(/\/pubhtml$/, '/pub');
    u.searchParams.set('output', 'csv');
    return u.toString();
  }
  const id = link.match(/\/spreadsheets\/d\/([\w-]{20,})/)?.[1] || (/^[\w-]{30,}$/.test(link) ? link : null);
  if (!id) return null;
  const gid = link.match(/[#&?]gid=(\d+)/)?.[1] || '0';
  return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0&gid=${gid}`;
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function fetchSheetWords(link) {
  const url = sheetCsvUrl(link);
  if (!url) throw new Error('구글 시트 링크가 아닌 것 같아요. 시트 주소창의 링크를 그대로 붙여넣어 주세요.');
  let res;
  try { res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout?.(20000) }); } catch { throw new Error('시트를 열 수 없어요. 인터넷 연결과 시트 공유 설정(링크가 있는 모든 사용자)을 확인해 주세요.'); }
  const text = res.ok ? await res.text() : '';
  if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error('시트를 열 수 없어요. 공유 → "링크가 있는 모든 사용자(뷰어)"로 바꿔 주세요.');
  const seen = new Set();
  return parseCsv(text)
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => /^[a-z][a-z' -]*$/i.test(r[0] || '')) // 제목 줄(영어 단어/word…)·빈 줄은 건너뜀
    .filter((r) => !/^(word|words|english|영어)$/i.test(r[0]))
    .filter((r) => !seen.has(norm(r[0])) && seen.add(norm(r[0])))
    .map(([word, meaning = '', emoji = '', exampleEn = '', exampleKo = '']) => ({ word, meaning, emoji, exampleEn, exampleKo }));
}

let syncJob = null;
let syncing = false;

const syncProgress = (msg) => { $('#sheet-status').textContent = msg; };

// 이미 가져오는 중이면 새로 시작하지 않고 진행 중인 작업을 같이 기다린다.
function syncSheet() {
  if (!syncJob) {
    syncing = true;
    syncJob = runSync().finally(() => { syncJob = null; syncing = false; });
  }
  return syncJob;
}

async function runSync() {
  const link = sheetLink();
  if (!link) return null;
  try {
    syncProgress('시트에서 단어를 가져오는 중…');
    const rows = await fetchSheetWords(link);
    const existing = new Map((await DB.all()).map((w) => [norm(w.word), w]));
    const fields = ['meaning', 'emoji', 'exampleEn', 'exampleKo'];
    let added = 0, updated = 0, skipped = 0, aiNote = '';

    // 1) 이미 있는 단어: 시트에 적힌 칸만 덮어쓴다. 학습 기록(단계·맞힘·틀림)은 그대로.
    const changed = [];
    for (const r of rows) {
      const old = existing.get(norm(r.word));
      if (!old) continue;
      const change = {};
      fields.forEach((f) => {
        const v = f === 'emoji' ? firstEmoji(r[f]) : r[f];
        if (v && v !== old[f]) change[f] = v;
      });
      if (Object.keys(change).length) changed.push({ ...old, ...change });
    }
    if (changed.length) await DB.putMany(changed);
    updated = changed.length;

    // 2) 새 단어: 칸이 다 차 있으면 바로 저장
    const fresh = rows.filter((r) => !existing.has(norm(r.word)));
    const ready = fresh.filter((r) => fields.every((f) => r[f]));
    if (ready.length) await DB.putMany(ready.map(newWord));
    added += ready.length;

    // 3) 빈 칸이 있는 새 단어: Gemini로 채우면서 10개씩 바로 저장 (중간에 멈춰도 그때까지는 남음)
    const needAi = fresh.filter((r) => !fields.every((f) => r[f]));
    const hasKey = !!LS.get('apiKey');
    const BATCH = 10;
    for (let i = 0; i < needAi.length; i += BATCH) {
      const part = needAi.slice(i, i + BATCH);
      if (hasKey && !aiNote) {
        syncProgress(`AI가 뜻·그림·예문을 만드는 중… ${Math.min(i + BATCH, needAi.length)} / ${needAi.length}`);
        try {
          const got = new Map((await askGemini([{ text: promptText(part.map((r) => r.word)) }],
            (m) => syncProgress(m))).map((g) => [norm(g.word), g]));
          part.forEach((r) => {
            const g = got.get(norm(r.word));
            if (g) fields.forEach((f) => { if (!r[f]) r[f] = g[f] || ''; });
          });
        } catch (err) {
          aiNote = `
⚠️ AI 채우기가 중간에 멈췄어요: ${err.message} 나머지는 다음에 가져올 때 이어서 해요.`;
        }
      }
      const ok = part.filter((r) => r.meaning); // 뜻이 없으면 퀴즈를 못 내니 다음 번에
      if (ok.length) await DB.putMany(ok.map(newWord));
      added += ok.length;
      skipped += part.length - ok.length;
    }

    LS.set('sheetAt', Date.now());
    let msg = `✅ 시트 ${rows.length}개 확인 · 새 단어 ${added}개 · 고친 단어 ${updated}개`;
    if (!added && !updated) msg = `✅ 시트 ${rows.length}개 확인 · 새로 바뀐 것이 없어요`;
    if (skipped) msg += ` · 뜻이 비어 못 넣은 단어 ${skipped}개${hasKey ? '' : ' (B칸에 뜻을 적거나 Gemini 키를 넣어 주세요)'}`;
    LS.set('sheetMsg', msg + aiNote);
    return { added, updated, skipped };
  } catch (err) {
    LS.set('sheetMsg', '❌ ' + err.message);
    return null;
  }
}

function sheetStatusText() {
  const at = Number(LS.get('sheetAt') || 0);
  const when = at ? new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return [LS.get('sheetMsg'), when && `마지막 가져오기: ${when}`].filter(Boolean).join('\n');
}

$('#btn-sheet-save').addEventListener('click', () => {
  const link = $('#sheet-url').value.trim();
  if (!link) { LS.set('sheetUrl', ''); LS.del('sheetMsg'); $('#sheet-status').textContent = '연동을 껐어요.'; return; }
  if (!sheetCsvUrl(link)) { $('#sheet-status').textContent = '❌ 구글 시트 링크가 아닌 것 같아요.'; return; }
  LS.set('sheetUrl', link);
  $('#sheet-status').textContent = '저장했어요. "지금 가져오기"를 눌러 보세요.';
});

$('#btn-sheet-sync').addEventListener('click', async () => {
  const link = $('#sheet-url').value.trim();
  if (link && link !== sheetLink()) {
    if (!sheetCsvUrl(link)) { $('#sheet-status').textContent = '❌ 구글 시트 링크가 아닌 것 같아요.'; return; }
    LS.set('sheetUrl', link);
  }
  if (!sheetLink()) { $('#sheet-status').textContent = '시트 링크를 먼저 넣어 주세요.'; return; }
  const btn = $('#btn-sheet-sync');
  btn.disabled = true;
  btn.textContent = '가져오는 중…';
  if (syncing) syncProgress('이미 가져오는 중이에요. 잠시만 기다려 주세요…');
  try {
    await syncSheet();
  } finally {
    btn.disabled = false;
    btn.textContent = '지금 가져오기';
  }
  renderSettings();
});

// 시트에서 지운 단어를 앱에서도 정리. 기본 단어 세트(packs.js)에 있는 단어는 남긴다.
$('#btn-sheet-prune').addEventListener('click', async () => {
  if (!sheetLink()) { $('#sheet-status').textContent = '시트 링크를 먼저 넣어 주세요.'; return; }
  const btn = $('#btn-sheet-prune');
  btn.disabled = true;
  syncProgress('시트와 비교하는 중…');
  try {
    const inSheet = new Set((await fetchSheetWords(sheetLink())).map((r) => norm(r.word)));
    if (!inSheet.size) { syncProgress('❌ 시트가 비어 있어서 지우지 않았어요.'); return; }
    const inPacks = new Set(PACKS.flatMap((p) => p.words.map((w) => norm(w[0]))));
    const extra = (await DB.all()).filter((w) => !inSheet.has(norm(w.word)) && !inPacks.has(norm(w.word)));
    if (!extra.length) { syncProgress('✅ 시트에 없는 단어가 없어요.'); return; }
    const sample = extra.slice(0, 8).map((w) => w.word).join(', ') + (extra.length > 8 ? ' …' : '');
    if (!confirm(`시트에 없는 단어 ${extra.length}개를 지울까요?
(${sample})

기본 단어 세트 단어는 남아요. 지운 단어의 학습 기록도 함께 지워져요.`)) {
      syncProgress('지우지 않았어요.');
      return;
    }
    for (const w of extra) await DB.remove(w.id);
    LS.set('sheetMsg', `🗑️ 시트에 없는 단어 ${extra.length}개를 지웠어요.`);
    renderSettings();
  } catch (err) {
    syncProgress('❌ ' + err.message);
  } finally {
    btn.disabled = false;
  }
});

async function autoSyncSheet() {
  if (!sheetLink() || !navigator.onLine) return;
  if (Date.now() - Number(LS.get('sheetAt') || 0) < SHEET_AUTO_GAP) return;
  const r = await syncSheet();
  if (r?.added && !kid.hidden && $('.hello')) renderHome(); // 첫 화면이면 새 단어 반영
}

$('#btn-export').addEventListener('click', async () => {
  const words = await DB.all();
  const data = { app: 'wordbook-kids', version: 1, exportedAt: new Date().toISOString(), name: LS.get('name') || '', stars: getStars(), words };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `아이단어장백업_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.words;
    if (!Array.isArray(incoming)) throw new Error('형식이 맞지 않아요');
    const have = new Set((await DB.all()).map((w) => norm(w.word)));
    const fresh = incoming
      .filter((w) => w.word && !have.has(norm(w.word)))
      .map(({ id, pos, ...w }) => ({ ...newWord(w), ...w, emoji: firstEmoji(w.emoji) }));
    await DB.putMany(fresh);
    if (data.app === 'wordbook-kids' && Number(data.stars) > getStars()) LS.set('stars', Number(data.stars));
    if (data.name && !LS.get('name')) LS.set('name', data.name);
    alert(`${fresh.length}개를 불러왔어요. (이미 있는 단어 ${incoming.length - fresh.length}개는 건너뜀)`);
    renderSettings();
  } catch (err) {
    alert('백업 파일을 읽지 못했어요: ' + err.message);
  }
});

$('#btn-wipe').addEventListener('click', async () => {
  if (!confirm('정말 모든 단어를 삭제할까요? 되돌릴 수 없어요. (별·스티커는 남아요)')) return;
  if (!confirm('마지막 확인: 백업은 해 두셨나요? 삭제합니다.')) return;
  await DB.clear();
  renderSettings();
});

/* ───────────── 시작 ───────────── */

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
navigator.storage?.persist?.();
renderHome();
autoSyncSheet();
document.addEventListener('visibilitychange', () => { if (!document.hidden) autoSyncSheet(); });
