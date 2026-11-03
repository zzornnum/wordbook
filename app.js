'use strict';

const $ = (sel) => document.querySelector(sel);
const DAY = 24 * 60 * 60 * 1000;
// 라이트너 단계별 다음 복습까지의 일수 (1단계 = 방금 틀렸거나 새 단어)
const INTERVALS = [0, 1, 3, 7, 14, 30];
const MAX_BOX = 5;
const SESSION_SIZE = 20;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (w) => w.trim().toLowerCase();
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDate = (t) => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

/* ───────────── 저장소 (IndexedDB) ───────────── */

const DB = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('wordbook', 1);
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
    pos: fields.pos || '',
    meaning: fields.meaning || '',
    exampleEn: fields.exampleEn || '',
    exampleKo: fields.exampleKo || '',
    createdAt: Date.now(),
    box: 1,
    due: 0,          // 새 단어는 바로 퀴즈에 나옴
    correct: 0,
    wrong: 0,
    lastReviewed: null,
  };
}

/* ───────────── Gemini API ───────────── */

const API = 'https://generativelanguage.googleapis.com/v1beta';

const WORD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    words: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING', description: '영어 단어 또는 숙어 (기본형)' },
          pos: { type: 'STRING', description: '품사 약어: n. v. adj. adv. prep. phr. 등' },
          meaning: { type: 'STRING', description: '한국어 뜻. 주요 뜻 1~3개를 쉼표로 구분' },
          exampleEn: { type: 'STRING', description: '단어를 사용한 자연스러운 영어 예문 한 문장' },
          exampleKo: { type: 'STRING', description: '예문의 한국어 번역' },
        },
        required: ['word', 'pos', 'meaning', 'exampleEn', 'exampleKo'],
      },
    },
  },
  required: ['words'],
};

const PROMPT_COMMON =
  '각 단어마다 품사, 한국어 뜻(주로 쓰이는 뜻 1~3개), 단어의 쓰임이 잘 드러나는 영어 예문 1개와 그 한국어 번역을 작성해 주세요. ' +
  '영어 학습자가 외우기 좋은 실용적인 예문으로 써 주세요.';

const PROMPT_PHOTO =
  '이 사진은 사용자가 손으로 쓴 영어 단어장입니다. 사진에 적힌 영어 단어와 숙어를 빠짐없이 모두 찾아 주세요. ' +
  '손글씨가 흐리면 철자를 가장 그럴듯한 실제 영어 단어로 바로잡아 주세요. 사진에 한글 뜻이 함께 적혀 있으면 그 뜻을 우선 반영하세요. ' +
  '영어 단어가 하나도 없으면 빈 배열을 돌려주세요. ' + PROMPT_COMMON;

const promptText = (words) =>
  '다음 영어 단어(또는 숙어)들에 대해 작성해 주세요. 철자가 틀린 것은 올바른 철자로 고쳐 주세요.\n' +
  words.map((w) => '- ' + w).join('\n') + '\n' + PROMPT_COMMON;

function apiKey() {
  const key = localStorage.getItem('apiKey');
  if (!key) throw new Error('설정 탭에서 Gemini API 키를 먼저 입력해 주세요.');
  return key;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODEL_LIST_TTL = 7 * DAY;
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

// 쓸 수 있는 Flash 계열 모델을 좋은 순서대로 고른다.
// 한 모델이 붐비거나 무료 한도에 걸리면 다음 모델로 넘어가기 위한 후보 목록이다.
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
  // 일반 Flash를 Lite보다, 정식 버전을 미리보기(preview)보다 우선 (미리보기는 예고 없이 사라질 수 있음)
  const rank = (n) => version(n) * 10 - (/lite/.test(n) ? 100 : 0) - (/preview/.test(n) ? 6 : 0) - (/\d{3,}$/.test(n) ? 1 : 0);
  candidates.sort((a, b) => rank(b) - rank(a));
  const list = candidates.length ? candidates.slice(0, 6) : FALLBACK_MODELS;
  localStorage.setItem('models', JSON.stringify({ at: Date.now(), list }));
  return list;
}

// 시도할 모델 순서: 직접 지정한 모델 → 마지막으로 성공한 모델 → 나머지 후보
async function modelOrder(key) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem('models')); } catch { /* 없으면 새로 조회 */ }
  let list = cached && Date.now() - cached.at < MODEL_LIST_TTL ? cached.list : null;
  if (!list) list = await detectModels(key).catch(() => FALLBACK_MODELS);
  // 예비 모델로 넘어갔던 기록은 1시간만 유지하고, 그 뒤엔 다시 가장 좋은 모델부터 시도
  const recent = Date.now() - Number(localStorage.getItem('modelAt') || 0) < 60 * 60 * 1000;
  const first = localStorage.getItem('modelManual') || recent ? localStorage.getItem('model') : null;
  return [...new Set([first, ...list].filter(Boolean))];
}

function callModel(key, model, parts) {
  return fetch(`${API}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: WORD_SCHEMA,
        temperature: 0.3,
      },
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
        if (!localStorage.getItem('modelManual')) {   // 당분간은 이 모델부터
          localStorage.setItem('model', model);
          localStorage.setItem('modelAt', String(Date.now()));
        }
        const parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
        return (parsed.words || []).filter((w) => w.word && w.word.trim());
      }

      const err = await res.json().catch(() => ({}));
      const msg = err.error?.message || '';
      if (res.status === 400 && /API key/i.test(msg)) throw new Error('API 키가 올바르지 않아요. 설정에서 확인해 주세요.');
      last = { status: res.status, msg };
      // 일시적인 혼잡(503/500)은 잠깐 쉬고 같은 모델로 한 번 더, 나머지(429 한도 초과, 404 등)는 바로 다음 모델로
      if ((res.status === 503 || res.status === 500) && attempt === 0) { await sleep(2500); continue; }
      break;
    }
  }

  if (last?.status === 429) throw new Error('모든 모델이 무료 사용량 한도에 걸렸어요. 1~2분 뒤(하루 한도라면 내일) 다시 시도해 주세요.');
  if (last?.status === 503 || last?.status === 500) throw new Error('지금 구글 서버가 전부 붐벼요. 1~2분 뒤 다시 시도해 주세요.');
  throw new Error(last?.msg || '요청에 실패했어요. 다시 시도해 주세요.');
}

// 사진을 적당한 크기의 JPEG로 줄여서 base64로 변환 (전송 속도·사용량 절약)
async function imageToBase64(file, maxSide = 1600) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

/* ───────────── 화면 전환 ───────────── */

const TITLES = { quiz: '퀴즈', list: '단어장', add: '단어 추가', settings: '설정' };

function show(view) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#title').textContent = TITLES[view];
  window.scrollTo(0, 0);
  if (view === 'quiz' && !quiz.active) renderQuizHome();
  if (view === 'list') renderList();
  if (view === 'settings') renderSettings();
}

document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

/* ───────────── 퀴즈 ───────────── */

const quiz = { active: false, queue: [], index: 0, revealed: false, free: false, right: 0, wrongList: [] };

// 많이 틀린 단어일수록 더 자주 뽑히도록 가중치를 준다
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

async function renderQuizHome() {
  const words = await DB.all();
  const now = Date.now();
  const due = words.filter((w) => w.due <= now);
  const el = $('#view-quiz');

  if (!words.length) {
    el.innerHTML = `
      <div class="quiz-card">
        <p class="big-number">0</p>
        <p>아직 저장된 단어가 없어요.</p>
        <button class="btn primary" id="go-add">단어 추가하러 가기</button>
      </div>`;
    $('#go-add').onclick = () => show('add');
    return;
  }

  if (due.length) {
    el.innerHTML = `
      <div class="quiz-card">
        <p class="muted">오늘 복습할 단어</p>
        <p class="big-number">${due.length}</p>
        <p class="muted">${due.length > SESSION_SIZE ? `한 번에 ${SESSION_SIZE}개씩 나와요` : '&nbsp;'}</p>
        <button class="btn primary" id="start-quiz" style="width:100%">퀴즈 시작</button>
      </div>`;
    $('#start-quiz').onclick = () => startQuiz(pickWeighted(due, SESSION_SIZE), false);
  } else {
    const next = Math.min(...words.map((w) => w.due));
    el.innerHTML = `
      <div class="quiz-card">
        <p style="font-size:2.5rem;margin:0">🎉</p>
        <p><b>오늘 복습 끝!</b></p>
        <p class="muted">다음 복습: ${fmtDate(next)}</p>
        <button class="btn" id="start-free" style="width:100%">자유 연습 (틀린 단어 위주)</button>
      </div>`;
    $('#start-free').onclick = () => startQuiz(pickWeighted(words, SESSION_SIZE), true);
  }
}

function startQuiz(words, free) {
  Object.assign(quiz, {
    active: true, free, index: 0, revealed: false, right: 0, wrongList: [],
    queue: words.map((w) => ({ w, retry: false })),
  });
  renderQuizCard();
}

function renderQuizCard() {
  const el = $('#view-quiz');
  if (quiz.index >= quiz.queue.length) return renderQuizDone();

  const { w, retry } = quiz.queue[quiz.index];
  const pct = Math.round((quiz.index / quiz.queue.length) * 100);
  el.innerHTML = `
    <div class="quiz-progress">
      ${quiz.index + 1} / ${quiz.queue.length}${retry ? ' · 다시 한 번' : ''}${quiz.free ? ' · 자유 연습' : ''}
      <div class="bar"><div style="width:${pct}%"></div></div>
    </div>
    <div class="quiz-card" id="quiz-card">
      <div class="quiz-word">${esc(w.word)} <button class="btn-icon" id="q-speak">🔊</button></div>
      ${w.pos ? `<div class="pos">${esc(w.pos)}</div>` : ''}
      ${quiz.revealed ? `
        <div class="quiz-meaning">${esc(w.meaning)}</div>
        ${w.exampleEn ? `<div class="example"><div>${esc(w.exampleEn)}</div><div class="ko">${esc(w.exampleKo)}</div></div>` : ''}
      ` : `<p class="muted" style="margin-top:24px">뜻을 떠올려 본 뒤 눌러 보세요</p>`}
    </div>
    <div class="quiz-actions">
      ${quiz.revealed ? `
        <button class="btn bad" id="q-wrong">❌ 몰랐어요</button>
        <button class="btn good" id="q-right">⭕ 맞혔어요</button>
      ` : `<button class="btn primary" id="q-reveal">뜻 보기</button>`}
    </div>
    <p class="center"><button class="btn-icon muted" id="q-quit" style="font-size:.9rem">그만하기</button></p>`;

  $('#q-speak').onclick = (e) => { e.stopPropagation(); speak(w.word); };
  $('#q-quit').onclick = () => { quiz.active = false; renderQuizHome(); };
  if (quiz.revealed) {
    $('#q-wrong').onclick = () => answer(false);
    $('#q-right').onclick = () => answer(true);
  } else {
    const reveal = () => { quiz.revealed = true; renderQuizCard(); };
    $('#q-reveal').onclick = reveal;
    $('#quiz-card').onclick = reveal;
  }
}

async function answer(isRight) {
  const item = quiz.queue[quiz.index];
  const w = item.w;

  // 세션 안에서 다시 보는 카드는 기록에 반영하지 않는다
  if (!item.retry) {
    const today = startOfDay(Date.now());
    w.lastReviewed = Date.now();
    if (isRight) {
      w.correct++;
      quiz.right++;
      if (!quiz.free) {
        w.box = Math.min(w.box + 1, MAX_BOX);
        w.due = today + INTERVALS[w.box] * DAY;
      }
    } else {
      w.wrong++;
      w.box = 1;
      w.due = today + INTERVALS[1] * DAY;   // 내일 다시
      quiz.wrongList.push(w);
    }
    await DB.put(w);
  }

  // 틀린 단어는 이번 세션 끝에 한 번 더 보여준다
  if (!isRight && !item.retry) quiz.queue.push({ w, retry: true });

  quiz.index++;
  quiz.revealed = false;
  renderQuizCard();
}

function renderQuizDone() {
  quiz.active = false;
  const total = quiz.queue.filter((q) => !q.retry).length;
  $('#view-quiz').innerHTML = `
    <div class="quiz-card">
      <p class="muted">이번 퀴즈 결과</p>
      <p class="big-number">${quiz.right} / ${total}</p>
      ${quiz.wrongList.length ? `
        <p class="muted">틀린 단어는 내일 다시 나와요</p>
        <p>${quiz.wrongList.map((w) => `<b>${esc(w.word)}</b> ${esc(w.meaning)}`).join('<br>')}</p>
      ` : '<p>모두 맞혔어요! 👏</p>'}
      <button class="btn primary" id="q-home" style="width:100%">확인</button>
    </div>`;
  $('#q-home').onclick = renderQuizHome;
}

/* ───────────── 단어장 ───────────── */

let openId = null;

async function renderList() {
  const words = await DB.all();
  const q = norm($('#search').value);
  const sort = $('#sort').value;

  let list = q ? words.filter((w) => norm(w.word).includes(q) || w.meaning.includes(q)) : words;
  const sorters = {
    new: (a, b) => b.createdAt - a.createdAt,
    alpha: (a, b) => norm(a.word).localeCompare(norm(b.word)),
    wrong: (a, b) => b.wrong - a.wrong || a.box - b.box,
    weak: (a, b) => a.box - b.box || b.wrong - a.wrong,
  };
  list = [...list].sort(sorters[sort]);

  $('#list-count').textContent = q ? `${list.length}개 찾음 (전체 ${words.length}개)` : `전체 ${words.length}개`;
  $('#word-list').innerHTML = list.map((w) => `
    <li data-id="${w.id}">
      <div class="word-head">
        <span class="w">${esc(w.word)}</span>
        <span class="m">${esc(w.meaning)}</span>
        ${w.wrong ? `<span class="badge bad">✗${w.wrong}</span>` : ''}
        <span class="badge">${w.box}단계</span>
      </div>
      ${openId === w.id ? `
        <div class="word-detail">
          ${w.pos ? `<span class="pos">${esc(w.pos)}</span> ` : ''}<b>${esc(w.meaning)}</b>
          <button class="btn-icon" data-act="speak">🔊</button>
          ${w.exampleEn ? `<div class="example"><div>${esc(w.exampleEn)}</div><div class="ko">${esc(w.exampleKo)}</div></div>` : ''}
          <div class="meta">
            ${fmtDate(w.createdAt)} 등록 · 맞힘 ${w.correct} · 틀림 ${w.wrong} · 다음 복습 ${w.due <= Date.now() ? '지금' : fmtDate(w.due)}
          </div>
          <div class="row">
            <button class="btn" data-act="edit">수정</button>
            <button class="btn" data-act="delete" style="color:var(--bad)">삭제</button>
          </div>
        </div>` : ''}
    </li>`).join('') || '<p class="muted center">단어가 없어요.</p>';
}

$('#search').addEventListener('input', renderList);
$('#sort').addEventListener('change', renderList);

$('#word-list').addEventListener('click', async (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const id = Number(li.dataset.id);
  const act = e.target.dataset.act;
  const words = await DB.all();
  const w = words.find((x) => x.id === id);

  if (act === 'speak') return speak(w.word);
  if (act === 'delete') {
    if (confirm(`'${w.word}'을(를) 삭제할까요?`)) { await DB.remove(id); openId = null; renderList(); }
    return;
  }
  if (act === 'edit') {
    show('add');
    openReview([w], { editing: true });
    return;
  }
  if (e.target.closest('.word-head')) {
    openId = openId === id ? null : id;
    renderList();
  }
});

/* ───────────── 단어 추가 ───────────── */

let reviewItems = [];
let reviewEditing = false;

function setStatus(msg, isError = false) {
  const el = $('#add-status');
  el.hidden = !msg;
  el.textContent = msg || '';
  el.classList.toggle('error', isError);
}

async function handlePhoto(file) {
  if (!file) return;
  const preview = $('#photo-preview');
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  closeReview();
  setStatus('사진에서 단어를 찾는 중… (10~30초)');
  try {
    const data = await imageToBase64(file);
    const words = await askGemini([
      { inlineData: { mimeType: 'image/jpeg', data } },
      { text: PROMPT_PHOTO },
    ], (msg) => setStatus(msg));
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
  setStatus('뜻과 예문을 만드는 중…');
  $('#btn-ai').disabled = true;
  try {
    const result = await askGemini([{ text: promptText(words) }], (msg) => setStatus(msg));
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
  openReview(words.map((word) => ({ word, pos: '', meaning: '', exampleEn: '', exampleKo: '' })));
});

async function openReview(items, { editing = false } = {}) {
  reviewEditing = editing;
  const existing = new Map((await DB.all()).map((w) => [norm(w.word), w]));
  reviewItems = items.map((it) => {
    const dup = editing ? null : existing.get(norm(it.word));
    return { ...it, id: editing ? it.id : dup?.id, dup: !!dup, checked: !dup };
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

const FIELDS = [
  ['meaning', '한국어 뜻'],
  ['exampleEn', '영어 예문'],
  ['exampleKo', '예문 해석'],
];

function renderReview() {
  $('#review-list').innerHTML = reviewItems.map((it, i) => `
    <div class="card review-card ${it.checked ? '' : 'off'}" data-i="${i}">
      <div class="top">
        ${reviewEditing ? '' : `<input type="checkbox" data-f="checked" ${it.checked ? 'checked' : ''}>`}
        <input type="text" data-f="word" value="${esc(it.word)}" placeholder="단어">
        <input type="text" class="pos-input" data-f="pos" value="${esc(it.pos)}" placeholder="품사">
      </div>
      ${it.dup ? '<span class="badge bad">이미 단어장에 있어요 · 체크하면 내용을 덮어써요</span>' : ''}
      ${FIELDS.map(([f, label]) => `<textarea rows="${f === 'meaning' ? 1 : 2}" data-f="${f}" placeholder="${label}">${esc(it[f])}</textarea>`).join('')}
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
  if (wasEditing) show('list');
});

$('#btn-review-save').addEventListener('click', async () => {
  const chosen = reviewItems.filter((it) => (reviewEditing || it.checked) && it.word.trim());
  if (!chosen.length) return setStatus('저장할 단어가 없어요.', true);

  const existing = new Map((await DB.all()).map((w) => [w.id, w]));
  const records = chosen.map((it) => {
    const content = {
      word: it.word.trim(), pos: it.pos.trim(), meaning: it.meaning.trim(),
      exampleEn: it.exampleEn.trim(), exampleKo: it.exampleKo.trim(),
    };
    const old = it.id != null && existing.get(it.id);
    return old ? { ...old, ...content } : newWord(content);   // 기존 단어는 학습 기록을 유지
  });
  await DB.putMany(records);

  const wasEditing = reviewEditing;
  closeReview();
  if (wasEditing) return show('list');
  $('#word-input').value = '';
  $('#photo-preview').hidden = true;
  setStatus(`✅ ${records.length}개 저장했어요.`);
});

/* ───────────── 설정 ───────────── */

async function renderSettings() {
  $('#api-key').value = localStorage.getItem('apiKey') || '';
  $('#model').value = localStorage.getItem('modelManual') ? localStorage.getItem('model') : '';
  const model = localStorage.getItem('model');
  if (!$('#key-status').textContent) {
    $('#key-status').textContent = model ? `사용 중인 모델: ${model}` : '';
  }

  const words = await DB.all();
  const mastered = words.filter((w) => w.box === MAX_BOX).length;
  const weak = words.filter((w) => w.box === 1 && w.wrong > 0).length;
  $('#stats').innerHTML = `전체 <b>${words.length}</b>개 · 다 외운 단어(5단계) <b>${mastered}</b>개 · 요즘 틀린 단어 <b>${weak}</b>개`;
}

$('#btn-key-toggle').addEventListener('click', () => {
  const input = $('#api-key');
  input.type = input.type === 'password' ? 'text' : 'password';
  $('#btn-key-toggle').textContent = input.type === 'password' ? '보기' : '숨기기';
});

$('#btn-key-save').addEventListener('click', async () => {
  const key = $('#api-key').value.trim();
  const manual = $('#model').value.trim();
  const status = $('#key-status');
  if (!key) { status.textContent = '키를 입력해 주세요.'; return; }
  status.textContent = '연결 확인 중…';
  try {
    const list = await detectModels(key);   // 키 확인 + 예비 모델 목록 갱신
    const model = manual || list[0];
    localStorage.setItem('apiKey', key);
    localStorage.setItem('model', model);
    if (manual) localStorage.setItem('modelManual', '1'); else localStorage.removeItem('modelManual');
    status.textContent = `✅ 연결됐어요. 사용 모델: ${model} (붐빌 때 예비 모델 ${[...new Set([model, ...list])].length - 1}개로 자동 전환)`;
  } catch (err) {
    status.textContent = '❌ ' + err.message;
  }
});

$('#btn-export').addEventListener('click', async () => {
  const words = await DB.all();
  const blob = new Blob([JSON.stringify({ app: 'wordbook', version: 1, exportedAt: new Date().toISOString(), words }, null, 1)],
    { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `단어장백업_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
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
      .map(({ id, ...w }) => ({ ...newWord(w), ...w }));
    await DB.putMany(fresh);
    alert(`${fresh.length}개를 불러왔어요. (이미 있는 단어 ${incoming.length - fresh.length}개는 건너뜀)`);
    renderSettings();
  } catch (err) {
    alert('백업 파일을 읽지 못했어요: ' + err.message);
  }
});

$('#btn-wipe').addEventListener('click', async () => {
  if (!confirm('정말 모든 단어를 삭제할까요? 되돌릴 수 없어요.')) return;
  if (!confirm('마지막 확인: 백업은 해 두셨나요? 삭제합니다.')) return;
  await DB.clear();
  renderSettings();
});

/* ───────────── 시작 ───────────── */

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
// 브라우저가 저장 공간 부족 시 데이터를 임의로 지우지 않도록 요청
navigator.storage?.persist?.();

// 앱을 열면 퀴즈 화면부터 (복습할 단어가 있으면 바로 보임). API 키가 없으면 설정부터.
show(localStorage.getItem('apiKey') ? 'quiz' : 'settings');
