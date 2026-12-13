/* 언어사전 배틀 - 클라이언트 */
import { createMusic, parseYouTubeId } from './music.js';

const L = window.LexShared;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const socket = io();

// 3D 무대는 따로 불러와서, 불러오기에 실패해도 게임 자체는 돌아가게 함
let stage = null;
const QKEY = 'lexbattle.quality';
const savedQuality = localStorage.getItem(QKEY) || (/Mobi|Android/i.test(navigator.userAgent) ? 'low' : 'high');
$('#sel-quality').value = savedQuality;
$('#sel-quality').onchange = (e) => { localStorage.setItem(QKEY, e.target.value); stage?.setQuality(e.target.value); };
import('./scene.js')
  .then((m) => {
    stage = m.createScene($('#scene'), { quality: savedQuality });
    if (S.room) stage.setPlayers(S.room.players, S.myId);
  })
  .catch((e) => console.error('3D 초기화 실패', e));

const S = {
  myId: null,
  hostKey: null,
  room: null,
  items: [],
  screen: 'home',
  game: null
};

// ================= 효과음 =================
let actx = null;
function ac() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; } }
  return actx;
}
// ================= 소리 설정 & 배경음악 =================
const VOL_MUSIC = 'lexbattle.vol.music';
const VOL_SFX = 'lexbattle.vol.sfx';
const readVol = (k, d) => { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && localStorage.getItem(k) !== null ? v : d; };
let sfxVol = readVol(VOL_SFX, 80) / 100;
const music = createMusic({ onError: (msg) => toast('🎵 ' + msg, 4000) });
music.setPersonalVolume(readVol(VOL_MUSIC, 50) / 100);
let previewing = false;

function unlockAudio() {
  const a = ac();
  if (a && a.state === 'suspended') a.resume();
  music.unlock();
}
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);

function musicLabel(m) {
  if (!m || m.kind === 'default') return '🎧 기본 BGM';
  if (m.kind === 'file') return `📁 ${m.name}`;
  return `▶️ 유튜브 · ${m.name}`;
}

/** 지금 상황에 맞는 곡 틀기: 게임 중엔 방장이 고른 음악, 그 밖엔 기본 BGM */
function syncMusic() {
  const r = S.room;
  const inGame = r && (r.state === 'playing' || r.state === 'ended');
  if (!inGame && previewing && r) return; // 대기실 미리 듣기 중
  previewing = false;
  updatePreviewBtn();
  const m = inGame ? r.music : null;
  if (r) music.setHostVolume((r.options.musicVolume ?? 70) / 100);
  playRoomMusic(m);
  $('#now-playing').textContent = `지금 나오는 곡: ${musicLabel(m)}`;
}
function playRoomMusic(m) {
  if (!m || m.kind === 'default') music.playDefault();
  else if (m.kind === 'file') music.playFile(m.url);
  else if (m.kind === 'youtube') music.playYouTube(m.videoId);
}
function updatePreviewBtn() {
  const b = $('#btn-music-preview');
  if (b) b.textContent = previewing ? '■ 미리 듣기 멈추기' : '▶ 미리 듣기';
}

// 내 소리 패널
$('#btn-sound').onclick = (e) => { e.stopPropagation(); $('#sound-panel').classList.toggle('hidden'); };
document.addEventListener('pointerdown', (e) => {
  const panel = $('#sound-panel');
  if (!panel.classList.contains('hidden') && !panel.contains(e.target) && e.target !== $('#btn-sound')) panel.classList.add('hidden');
});
function bindVol(id, key, def, apply) {
  const el = $(id);
  const val = $(id + '-val');
  el.value = readVol(key, def);
  val.textContent = el.value + '%';
  el.oninput = () => { val.textContent = el.value + '%'; localStorage.setItem(key, el.value); apply(Number(el.value) / 100); };
}
bindVol('#vol-music', VOL_MUSIC, 50, (v) => music.setPersonalVolume(v));
bindVol('#vol-sfx', VOL_SFX, 80, (v) => { sfxVol = v; });
$('#now-playing').textContent = `지금 나오는 곡: ${musicLabel(null)}`;
function beep(freq, dur, type = 'sine', vol = 0.08, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (sfxVol <= 0) return;
  g.gain.setValueAtTime(vol * sfxVol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
const sfx = {
  tick: () => beep(900 + Math.random() * 200, 0.05, 'square', 0.03),
  correct: () => [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.18, 'triangle', 0.09, i * 0.09)),
  wrong: () => beep(180, 0.25, 'sawtooth', 0.06),
  timeout: () => [400, 300, 200].forEach((f, i) => beep(f, 0.15, 'square', 0.05, i * 0.12)),
  myturn: () => [660, 880].forEach((f, i) => beep(f, 0.12, 'triangle', 0.08, i * 0.1)),
  count: () => beep(1200, 0.06, 'square', 0.04),
  item: () => beep(700, 0.12, 'triangle', 0.07),
  end: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => beep(f, 0.2, 'triangle', 0.08, i * 0.13))
};

// ================= 공통 UI =================
function showScreen(name) {
  S.screen = name;
  $('#screen-home').classList.toggle('hidden', name !== 'home');
  $('#screen-dicts').classList.toggle('hidden', name !== 'dicts');
  $('#screen-lobby').classList.toggle('hidden', name !== 'lobby');
  $('#hud').classList.toggle('hidden', name !== 'game');
}
function toast(text, ms = 2600, html = false) {
  const d = document.createElement('div');
  d.className = 'toast';
  if (html) d.innerHTML = text; else d.textContent = text;
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function addLog(text, kind = 'info') {
  const box = $('#log');
  const d = document.createElement('div');
  d.className = kind;
  d.textContent = text;
  box.appendChild(d);
  while (box.children.length > 120) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}
const playerById = (id) => (S.room ? S.room.players.find((p) => p.id === id) : null);
const nameOf = (id) => (playerById(id) || {}).name || '???';

// ================= 언어사전 저장소 =================
const KEY = 'lexbattle.dicts.v1';
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

// ----- 그림 문자 -----
// 그린 모양 하나 = 사용자 정의 영역(U+E000~)의 글자 하나 + 그 글자의 PNG 이미지 (사전마다 glyphs에 저장)
function glyphHtml(str, glyphs) {
  return Array.from(String(str)).map((ch) => (
    glyphs && typeof glyphs[ch] === 'string' && L.PNG_RE.test(glyphs[ch])
      ? `<img class="gl" src="${glyphs[ch]}" alt="그림 문자" draggable="false">`
      : esc(ch)
  )).join('');
}
function sanitizeGlyphs(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) if (L.isGlyph(k) && typeof v === 'string' && L.PNG_RE.test(v)) out[k] = v;
  return out;
}
function nextGlyphChar(d) {
  const used = new Set([...Object.keys(d.glyphs || {}), ...Array.from((d.grammar || []).map((g) => g.s).join(''))]);
  for (let c = L.GLYPH_START; c <= L.GLYPH_END; c++) {
    const ch = String.fromCodePoint(c);
    if (!used.has(ch)) return ch;
  }
  return null;
}
// 예전 버전에서 점자(⠿) 16글자로 저장된 그림을 진짜 그림 문자로 바꿔 줌
function brailleToPng(str) {
  const bits = [[1, 4], [2, 5], [3, 6], [7, 8]];
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  const cell = 5.6, ox = (96 - 8 * cell) / 2, oy = (96 - 16 * cell) / 2;
  Array.from(str).forEach((ch, i) => {
    const mask = ch.codePointAt(0) - 0x2800;
    const by = Math.floor(i / 4), bx = i % 4;
    for (let ry = 0; ry < 4; ry++) for (let cx = 0; cx < 2; cx++) {
      if (mask & (1 << (bits[ry][cx] - 1))) {
        g.beginPath();
        g.arc(ox + (bx * 2 + cx + 0.5) * cell, oy + (by * 4 + ry + 0.5) * cell, cell * 0.68, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
  return c.toDataURL('image/png');
}
function migrateDict(d) {
  d.grammar = Array.isArray(d.grammar) ? d.grammar : [];
  d.words = Array.isArray(d.words) ? d.words : [];
  d.glyphs = sanitizeGlyphs(d.glyphs);
  for (const g of d.grammar) {
    if (!/^[\u2800-\u28FF]{16}$/.test(g.s || '')) continue;
    const ch = nextGlyphChar(d);
    if (!ch) break;
    const old = g.s;
    d.glyphs[ch] = brailleToPng(old);
    g.s = ch;
    for (const w of d.words) w.w = String(w.w || '').split(old).join(ch);
  }
  return d;
}

function loadDicts() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v.map(migrateDict); } catch { /* 무시 */ }
  return null;
}
function saveDicts() {
  try { localStorage.setItem(KEY, JSON.stringify(dicts)); return true; } catch { toast('브라우저에 저장하지 못했어요.'); return false; }
}
function sampleDict() {
  return {
    id: uid(),
    name: '별말 (예시 사전)',
    grammar: [
      { s: '라', m: '빛' }, { s: '나', m: '하늘' }, { s: '무', m: '물' }, { s: '키', m: '작은' },
      { s: '토', m: '땅' }, { s: '벤', m: '사람' }, { s: '오', m: '크다' }, { s: '시', m: '움직이다' }
    ],
    words: [
      { w: '라나', m: '밤하늘에 반짝이는 별' },
      { w: '무시', m: '흐르는 강물' },
      { w: '키무', m: '작은 물방울' },
      { w: '오토', m: '아주 넓은 대륙' },
      { w: '토벤', m: '땅을 일구는 농부' },
      { w: '라벤', m: '빛나는 천사' },
      { w: '키라', m: '반딧불이' },
      { w: '오무', m: '넓은 바다' },
      { w: '나시벤', m: '하늘을 나는 비행사' },
      { w: '무라', m: '비 온 뒤의 무지개' },
      { w: '키벤', m: '어린 아이' }
    ]
  };
}
let dicts = loadDicts();
if (dicts) saveDicts();
if (!dicts) { dicts = [sampleDict()]; saveDicts(); }

// ================= 사전 숙련도 =================
const MKEY = 'lexbattle.mastery.v1';
function loadMastery() { try { return JSON.parse(localStorage.getItem(MKEY)) || {}; } catch { return {}; } }
let mastery = loadMastery();
function saveMastery() { try { localStorage.setItem(MKEY, JSON.stringify(mastery)); } catch { /* 무시 */ } }
/** 가장 많이 맞힌 사전 기준 대표 칭호 */
function myTitle() {
  let best = null;
  for (const [, m] of Object.entries(mastery)) if (!best || m.count > best.count) best = m;
  const t = best && L.masteryTitle(best.count);
  return t ? `${best.name} ${t}` : null;
}
function addMastery(key, name) {
  const m = mastery[key] || { name, count: 0 };
  const before = L.masteryTitle(m.count);
  m.count++;
  m.name = name;
  mastery[key] = m;
  saveMastery();
  const after = L.masteryTitle(m.count);
  if (after && after !== before) {
    toast(`🎓 "${name}" ${after}(이)가 됐어요! (${m.count}번 맞힘)`, 4500);
    socket.emit('setTitle', myTitle());
  }
  renderMyTitles();
}
function renderMyTitles() {
  const box = $('#my-titles');
  const list = Object.values(mastery).filter((m) => L.masteryTitle(m.count)).sort((a, b) => b.count - a.count).slice(0, 3);
  box.innerHTML = list.length ? '🎓 ' + list.map((m) => `<span class="title-chip">${esc(m.name)} ${esc(L.masteryTitle(m.count))}</span>`).join(' ') : '';
}
renderMyTitles();

// ================= 메인 화면 =================
$('#in-name').value = localStorage.getItem('lexbattle.name') || '';
function getName() {
  const n = $('#in-name').value.trim();
  if (!n) { $('#home-status').textContent = '닉네임을 입력해 주세요.'; $('#in-name').focus(); return null; }
  localStorage.setItem('lexbattle.name', n);
  return n;
}
$('#btn-create').onclick = () => {
  const name = getName();
  if (!name) return;
  socket.emit('createRoom', { name, title: myTitle() }, (res) => {
    if (!res.ok) { $('#home-status').textContent = res.error; return; }
    S.myId = res.you;
    S.hostKey = res.hostKey || null;
    showScreen('lobby');
  });
};
function join() {
  const name = getName();
  if (!name) return;
  const code = $('#in-code').value.trim().toUpperCase();
  if (code.length < 5) { $('#home-status').textContent = '방 코드 5자리를 입력해 주세요.'; return; }
  socket.emit('joinRoom', { name, code, title: myTitle() }, (res) => {
    if (!res.ok) { $('#home-status').textContent = res.error; return; }
    S.myId = res.you;
    showScreen('lobby');
  });
}
$('#btn-join').onclick = join;
$('#in-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('#btn-dicts').onclick = () => { showScreen('dicts'); renderDictList(); };

// ================= 사전 관리 =================
let editId = null;
let draft = null;
let lastWordInput = null;

$('#btn-dict-back').onclick = () => showScreen(S.room ? 'lobby' : 'home');
$('#btn-dict-new').onclick = () => {
  const d = { id: uid(), name: '새 언어사전', grammar: [{ s: '', m: '' }], words: [{ w: '', m: '' }] };
  dicts.push(d);
  saveDicts();
  renderDictList();
  openDict(d.id);
};
$('#in-import').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : [data];
    let n = 0;
    for (const x of list) {
      if (!x || typeof x !== 'object') continue;
      dicts.push({
        id: uid(),
        name: String(x.name || '불러온 사전').slice(0, 30),
        grammar: (Array.isArray(x.grammar) ? x.grammar : []).map((g) => ({ s: String(g.s || ''), m: String(g.m || '') })),
        words: (Array.isArray(x.words) ? x.words : []).map((w) => ({ w: String(w.w || ''), m: String(w.m || ''), answers: Array.isArray(w.answers) ? w.answers.map(v => String(v)) : [] })),
        glyphs: x.glyphs
      });
      migrateDict(dicts[dicts.length - 1]);
      n++;
    }
    saveDicts();
    renderDictList();
    toast(`사전 ${n}개를 불러왔어요.`);
  } catch {
    toast('JSON 파일을 읽지 못했어요.');
  }
};

function dictSummary(d) {
  const gc = d.grammar.filter((g) => g.s.trim()).length;
  const wc = d.words.filter((w) => w.w.trim()).length;
  let tag = '';
  if (gc > L.LIMIT_EXTENDED) tag = ' · ⚠ 사용 불가(60개 초과)';
  else if (gc > L.LIMIT_NORMAL) tag = ' · 확장 문법 전용';
  return `문법 ${gc} · 단어 ${wc}${tag}`;
}

function renderDictList() {
  const box = $('#dict-list');
  box.innerHTML = '';
  for (const d of dicts) {
    const it = document.createElement('div');
    it.className = 'dict-item' + (d.id === editId ? ' active' : '');
    it.innerHTML = `<b>${esc(d.name)}${d.trophies ? ` <span class="trophy">🏆×${d.trophies}</span>` : ''}</b><small>${esc(dictSummary(d))}</small>`;
    it.onclick = () => openDict(d.id);
    box.appendChild(it);
  }
  if (!dicts.length) box.innerHTML = '<p class="muted">아직 사전이 없어요.</p>';
}

function openDict(id) {
  const d = dicts.find((x) => x.id === id);
  if (!d) return;
  editId = id;
  draft = JSON.parse(JSON.stringify(d));
  lastWordInput = null;
  renderDictList();
  renderEditor();
}

function grammarStrs() { return draft.grammar.map((g) => g.s.trim()).filter(Boolean); }

function renderEditor() {
  const ed = $('#dict-editor');
  ed.innerHTML = `
    <div class="ed-section"><label class="field">사전 이름<input id="ed-name" maxlength="30"></label></div>
    <div class="ed-section">
      <h3>기본문법 <span id="g-count" class="count"></span></h3>
      <p class="hint">아주 간단한 뜻을 가진 문자열이에요. 단어는 이 문자열들만 조합해서(중복 가능, 띄어쓰기 허용, 최대 40자) 만들어요. 일반 판은 30개까지, 확장 문법 옵션을 켜면 60개까지 쓸 수 있어요.</p>
      <div id="g-rows" class="grid-rows"></div>
      <button id="btn-g-add" class="btn small" style="margin-top:8px">+ 기본문법 추가</button>
      <div class="draw-grammar">
        <h4>✏️ 직접 그려서 기본문법 만들기</h4>
        <p class="hint">그린 모양이 그대로 하나의 "그림 문자"가 돼요. 단어에 넣을 땐 아래 단어 칸 위의 조각을 누르면 돼요.</p>
        <div class="draw-wrap">
          <canvas id="grammar-canvas" width="256" height="256" aria-label="기본문법 그리기"></canvas>
          <div class="draw-tools">
            <label class="draw-size">펜 굵기 <input id="draw-size" type="range" min="4" max="32" value="14"></label>
            <div class="row">
              <button id="btn-draw-pen" class="btn small on" type="button">✏️ 펜</button>
              <button id="btn-draw-eraser" class="btn small" type="button">🧽 지우개</button>
            </div>
            <div class="row">
              <button id="btn-draw-undo" class="btn small" type="button">↶ 되돌리기</button>
              <button id="btn-draw-clear" class="btn small" type="button">전체 지우기</button>
            </div>
            <input id="draw-grammar-meaning" placeholder="그림 문자의 뜻 (예: 불)" maxlength="40">
            <button id="btn-draw-add" class="btn small primary" type="button">그림을 기본문법으로 추가</button>
            <small id="draw-status" class="muted">네모 안에 원하는 문자를 그려 주세요.</small>
          </div>
        </div>
      </div>
    </div>
    <div class="ed-section">
      <h3>단어 <span id="w-count" class="count"></span></h3>
      <p class="hint">아래 조각을 누르면 마지막으로 누른 단어 칸 뒤에 붙어요. 뜻 외에 쉼표로 구분한 중복 정답도 등록할 수 있어요.</p>
      <div id="chips" class="chips"></div>
      <div id="w-rows" class="grid-rows"></div>
      <button id="btn-w-add" class="btn small" style="margin-top:8px">+ 단어 추가</button>
    </div>
    <div class="ed-actions">
      <button id="btn-save" class="btn primary">저장</button>
      <button id="btn-export" class="btn">내보내기 (JSON)</button>
      <button id="btn-del" class="btn danger">사전 삭제</button>
      <span id="ed-status" class="muted"></span>
    </div>`;
  const nameIn = $('#ed-name');
  nameIn.value = draft.name;
  nameIn.oninput = () => { draft.name = nameIn.value; };
  $('#btn-g-add').onclick = () => { draft.grammar.push({ s: '', m: '' }); renderGrammarRows(); const ins = $('#g-rows').querySelectorAll('input'); ins[ins.length - 2]?.focus(); };
  $('#btn-w-add').onclick = () => { draft.words.push({ w: '', m: '' }); renderWordRows(); const ins = $('#w-rows').querySelectorAll('.w-word'); ins[ins.length - 1]?.focus(); };
  setupDrawing();

  $('#btn-save').onclick = saveDraft;
  $('#btn-export').onclick = exportDraft;
  $('#btn-del').onclick = () => {
    if (!confirm(`"${draft.name}" 사전을 삭제할까요? 되돌릴 수 없어요.`)) return;
    dicts = dicts.filter((x) => x.id !== editId);
    saveDicts();
    editId = null;
    draft = null;
    renderDictList();
    $('#dict-editor').innerHTML = '<p class="empty">사전을 삭제했어요.</p>';
  };
  renderGrammarRows();
  renderWordRows();
}

// ----- 그림 문자 그리기 -----
function setupDrawing() {
  const cv = $('#grammar-canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const status = (t) => { $('#draw-status').textContent = t; };
  let mode = 'pen';
  let drawing = false;
  let last = null;
  const undo = [];
  const pt = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
  };
  const setStyle = () => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Number($('#draw-size').value);
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
    ctx.globalCompositeOperation = mode === 'eraser' ? 'destination-out' : 'source-over';
  };
  cv.onpointerdown = (e) => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    undo.push(ctx.getImageData(0, 0, cv.width, cv.height));
    if (undo.length > 30) undo.shift();
    drawing = true;
    setStyle();
    last = pt(e);
    ctx.beginPath();
    ctx.arc(last.x, last.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  };
  cv.onpointermove = (e) => {
    if (!drawing) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) {
      const p = pt(ev);
      const mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
      ctx.beginPath();
      ctx.moveTo(last.mx ?? last.x, last.my ?? last.y);
      ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y);
      ctx.stroke();
      last = { x: p.x, y: p.y, mx: mid.x, my: mid.y };
    }
  };
  cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
  $('#btn-draw-pen').onclick = () => { mode = 'pen'; $('#btn-draw-pen').classList.add('on'); $('#btn-draw-eraser').classList.remove('on'); };
  $('#btn-draw-eraser').onclick = () => { mode = 'eraser'; $('#btn-draw-eraser').classList.add('on'); $('#btn-draw-pen').classList.remove('on'); };
  $('#btn-draw-undo').onclick = () => { const img = undo.pop(); if (img) ctx.putImageData(img, 0, 0); };
  $('#btn-draw-clear').onclick = () => { undo.push(ctx.getImageData(0, 0, cv.width, cv.height)); ctx.clearRect(0, 0, cv.width, cv.height); status('그림을 지웠어요.'); };
  $('#btn-draw-add').onclick = () => {
    const { data, width, height } = ctx.getImageData(0, 0, cv.width, cv.height);
    let minX = width, minY = height, maxX = -1, maxY = -1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) { status('먼저 네모 안에 모양을 그려 주세요.'); return; }
    // 그린 부분만 잘라서 가운데 정렬한 96×96 이미지로 저장
    const w = maxX - minX + 1, h = maxY - minY + 1;
    const side = Math.max(w, h) * 1.18;
    const out = document.createElement('canvas');
    out.width = out.height = 96;
    const o = out.getContext('2d');
    o.imageSmoothingQuality = 'high';
    const scale = 96 / side;
    o.drawImage(cv, minX, minY, w, h, (96 - w * scale) / 2, (96 - h * scale) / 2, w * scale, h * scale);
    const url = out.toDataURL('image/png');
    draft.glyphs = draft.glyphs || {};
    if (Object.values(draft.glyphs).includes(url)) { status('똑같은 그림 문자가 이미 있어요.'); return; }
    const ch = nextGlyphChar(draft);
    if (!ch) { status('그림 문자를 더 만들 수 없어요.'); return; }
    draft.glyphs[ch] = url;
    // 비어 있는 기본문법 줄이 있으면 그 자리에 넣기
    const empty = draft.grammar.find((g) => !g.s.trim());
    const meaning = $('#draw-grammar-meaning').value.trim();
    if (empty) { empty.s = ch; empty.m = empty.m || meaning; } else draft.grammar.push({ s: ch, m: meaning });
    $('#draw-grammar-meaning').value = '';
    undo.length = 0;
    ctx.clearRect(0, 0, cv.width, cv.height);
    renderGrammarRows();
    refreshWordInfos();
    status('그림 문자를 기본문법에 추가했어요. 저장을 눌러야 사전에 남아요.');
  };
}

function updateCounts() {
  const gc = grammarStrs().length;
  const g = $('#g-count');
  g.textContent = `${gc}개`;
  g.className = 'count' + (gc > L.LIMIT_EXTENDED ? ' over' : gc > L.LIMIT_NORMAL ? ' warn' : '');
  g.title = gc > L.LIMIT_EXTENDED ? '60개를 넘으면 게임에 쓸 수 없어요' : gc > L.LIMIT_NORMAL ? '확장 문법 옵션을 켠 판에서만 쓸 수 있어요' : '일반 판에서 쓸 수 있어요';
  $('#w-count').textContent = `${draft.words.filter((w) => w.w.trim()).length}개`;
}

function renderChips() {
  const box = $('#chips');
  box.innerHTML = '';
  for (const g of draft.grammar) {
    if (!g.s.trim()) continue;
    const c = document.createElement('span');
    c.className = 'chip';
    c.innerHTML = `${glyphHtml(g.s.trim(), draft.glyphs)}<small>${esc(g.m)}</small>`;
    c.onmousedown = (e) => e.preventDefault();
    c.onclick = () => {
      const inp = lastWordInput && document.body.contains(lastWordInput) ? lastWordInput : $('#w-rows .w-word');
      if (!inp) return;
      inp.value += g.s.trim();
      inp.dispatchEvent(new Event('input'));
      inp.focus();
    };
    box.appendChild(c);
  }
  if (!box.children.length) box.innerHTML = '<span class="muted">기본문법을 먼저 추가해 주세요.</span>';
}

function renderGrammarRows() {
  const box = $('#g-rows');
  box.innerHTML = '';
  draft.grammar.forEach((g, i) => {
    const row = document.createElement('div');
    row.className = 'g-row';
    const drawn = !!(draft.glyphs && draft.glyphs[g.s]);
    const s = document.createElement(drawn ? 'div' : 'input');
    if (drawn) {
      s.className = 'g-drawn';
      s.innerHTML = `${glyphHtml(g.s, draft.glyphs)}<small>그림 문자</small>`;
    } else {
      s.placeholder = '문자열 (예: 라)';
      s.maxLength = L.MAX_GRAMMAR_LEN;
      s.value = g.s;
    }
    const m = document.createElement('input');
    m.placeholder = '간단한 뜻 (예: 빛)';
    m.maxLength = 40;
    m.value = g.m;
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    s.oninput = () => { g.s = s.value; updateCounts(); renderChips(); refreshWordInfos(); };
    m.oninput = () => { g.m = m.value; renderChips(); };
    x.onclick = () => { draft.grammar.splice(i, 1); renderGrammarRows(); refreshWordInfos(); };
    row.append(s, m, x);
    box.appendChild(row);
  });
  updateCounts();
  renderChips();
}

function wordInfo(w) {
  w = w.trim();
  if (!w) return { cls: '', html: '' };
  const len = L.chars(w).length;
  const hasGlyph = L.chars(w).some((ch) => draft.glyphs && draft.glyphs[ch]);
  const preview = hasGlyph ? `<span class="w-preview">${glyphHtml(w, draft.glyphs)}</span> ` : '';
  if (len > L.MAX_WORD_LEN) return { cls: 'bad', html: `${preview}✗ ${len}/${L.MAX_WORD_LEN}자 — 너무 길어요` };
  const seg = L.segment(w.replace(/\s+/g, ''), grammarStrs());
  if (!seg) return { cls: 'bad', html: `${preview}✗ 기본문법만으로 만들 수 없어요 (${len}/${L.MAX_WORD_LEN}자)` };
  const map = new Map(draft.grammar.map((g) => [g.s.trim(), g.m]));
  return { cls: 'ok', html: `${preview}✓ ${seg.map((p) => `${glyphHtml(p, draft.glyphs)}(${esc(map.get(p) || '?')})`).join(' + ')} · ${len}/${L.MAX_WORD_LEN}자` };
}

function refreshWordInfos() {
  $('#w-rows').querySelectorAll('.w-row').forEach((row, i) => {
    const info = row.querySelector('.w-info');
    const r = wordInfo(draft.words[i] ? draft.words[i].w : '');
    info.className = 'w-info ' + r.cls;
    info.innerHTML = r.html;
  });
}

function renderWordRows() {
  const box = $('#w-rows');
  box.innerHTML = '';
  draft.words.forEach((w, i) => {
    const row = document.createElement('div');
    row.className = 'w-row';
    const wi = document.createElement('input');
    wi.className = 'w-word';
    wi.placeholder = '단어 (띄어쓰기 가능)';
    wi.value = w.w;
    const mi = document.createElement('input');
    mi.className = 'w-mean';
    mi.placeholder = '뜻 (정답 기준)';
    mi.maxLength = 200;
    mi.value = w.m;
    const ai = document.createElement('input');
    ai.className = 'w-answers';
    ai.placeholder = '중복 정답 (쉼표로 구분, 선택)';
    ai.value = Array.isArray(w.answers) ? w.answers.join(', ') : '';
    ai.oninput = () => { w.answers = ai.value.split(',').map(v => v.trim()).filter(Boolean); };
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    const info = document.createElement('div');
    info.className = 'w-info';
    wi.onfocus = () => { lastWordInput = wi; };
    wi.oninput = () => { w.w = wi.value; const r = wordInfo(w.w); info.className = 'w-info ' + r.cls; info.innerHTML = r.html; updateCounts(); };
    mi.oninput = () => { w.m = mi.value; };
    x.onclick = () => { draft.words.splice(i, 1); renderWordRows(); };
    row.append(wi, mi, ai, x, info);
    box.appendChild(row);
  });
  refreshWordInfos();
  updateCounts();
}

function saveDraft() {
  draft.name = draft.name.trim() || '이름 없는 사전';
  draft.grammar = draft.grammar.map((g) => ({ s: g.s.trim(), m: g.m.trim() }));
  const usedChars = new Set(Array.from(draft.grammar.map((g) => g.s).join('')));
  draft.glyphs = Object.fromEntries(Object.entries(draft.glyphs || {}).filter(([k]) => usedChars.has(k)));
  draft.words = draft.words.map((w) => ({ w: w.w.trim(), m: w.m.trim(), answers: Array.isArray(w.answers) ? w.answers.map(v => String(v).trim()).filter(Boolean) : [] }));
  const idx = dicts.findIndex((x) => x.id === editId);
  if (idx < 0) return;
  dicts[idx] = JSON.parse(JSON.stringify(draft));
  if (!saveDicts()) return;
  const r = L.cleanDictionary(draft, L.LIMIT_EXTENDED);
  const st = $('#ed-status');
  if (r.errors.length) {
    st.style.color = '#ffb547';
    st.textContent = `저장했어요. 확인할 점 ${r.errors.length}개: ${r.errors[0]}`;
  } else {
    st.style.color = '';
    st.textContent = `저장했어요. (${new Date().toLocaleTimeString()})`;
  }
  renderDictList();
  renderGrammarRows();
  renderWordRows();
}

function exportDraft() {
  const data = { name: draft.name, grammar: draft.grammar, words: draft.words, glyphs: draft.glyphs || {} };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${draft.name.replace(/[^\p{L}\p{N} _-]/gu, '') || 'dictionary'}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ================= 대기실 =================
$('#lobby-code').onclick = () => {
  navigator.clipboard?.writeText(S.room.code).then(() => toast('방 코드를 복사했어요.'), () => {});
};
$('#btn-leave').onclick = () => { socket.emit('leaveRoom'); S.room = null; S.musicKey = null; previewing = false; syncMusic(); stage?.setPlayers([], null); showScreen('home'); };
$('#btn-lobby-dicts').onclick = () => { showScreen('dicts'); renderDictList(); };
$('#btn-start').onclick =() => socket.emit('startGame', (res) => { if (!res.ok) $('#lobby-status').textContent = res.error; });
document.querySelectorAll('#lobby-options [data-opt]').forEach((el) => {
  el.addEventListener('change', () => {
    const key = el.dataset.opt;
    const val = el.type === 'checkbox' ? el.checked : el.dataset.type === 'text' ? el.value : Number(el.value);
    socket.emit('setOptions', { [key]: val });
  });
});

function renderLobby() {
  const r = S.room;
  if (!r) return;
  const isHost = r.hostId === S.myId;
  $('#lobby-code').textContent = r.code;
  $('#lobby-count').textContent = `${r.players.length}/8`;
  const ul = $('#lobby-players');
  ul.innerHTML = '';
  for (const p of r.players) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span>${esc(p.name)}</span>${p.id === r.hostId ? ' 👑' : ''}${p.id === S.myId ? ' <span class="muted">(나)</span>' : ''}${p.title ? ` <span class="title-chip">🎓 ${esc(p.title)}</span>` : ''}`;
    ul.appendChild(li);
  }
  document.querySelectorAll('#lobby-options [data-opt]').forEach((el) => {
    const v = r.options[el.dataset.opt];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (document.activeElement !== el) el.value = v;
    el.disabled = !isHost;
  });
  $('#opt-host-note').textContent = isHost ? '' : '(방장만 바꿀 수 있어요)';
  const mode = r.options.mode || 'classic';
  document.querySelectorAll('#lobby-options [data-modes]').forEach((el) => el.classList.toggle('hidden', !el.dataset.modes.split(' ').includes(mode)));
  $('#mode-desc').textContent = L.MODES[mode].desc;
  $('#lbl-wordcount').textContent = mode === 'create' ? '라운드 수 (최대 10)' : '제시어 수';
  // 배경음악
  $('#music-current').textContent = musicLabel(r.music);
  $('#music-controls').classList.toggle('hidden', !isHost);
  $('#music-host-note').textContent = isHost ? '' : '(방장이 정해요)';
  const mv = $('#in-music-vol');
  if (document.activeElement !== mv) mv.value = r.options.musicVolume ?? 70;
  mv.disabled = !isHost;
  $('#music-vol-val').textContent = mv.value + '%';
  const btn = $('#btn-start');
  btn.disabled = !isHost;
  btn.textContent = isHost ? '게임 시작' : '방장이 시작하기를 기다리는 중…';
}

// ================= 대기실 배경음악 설정 (방장) =================
$('#btn-music-default').onclick = () => socket.emit('clearMusic', () => { $('#music-progress').textContent = '기본 BGM으로 정했어요.'; });
$('#btn-music-yt').onclick = () => {
  const url = $('#in-music-yt').value.trim();
  const videoId = parseYouTubeId(url);
  if (!videoId) { $('#music-progress').textContent = '유튜브 링크를 확인해 주세요.'; return; }
  socket.emit('setMusicYoutube', { url, videoId }, (res) => {
    $('#music-progress').textContent = res.ok ? '유튜브 음악으로 정했어요. ▶ 미리 듣기로 확인해 보세요.' : res.error;
    if (res.ok) $('#in-music-yt').value = '';
  });
};
$('#in-music-yt').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-music-yt').click(); });
$('#in-music-file').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !S.room) return;
  const prog = $('#music-progress');
  if (file.size > 15 * 1024 * 1024) { prog.textContent = '파일이 너무 커요. 15MB 이하로 올려 주세요.'; return; }
  if (!/\.(mp3|mp4|m4a)$/i.test(file.name)) { prog.textContent = 'mp3 또는 mp4 파일만 올릴 수 있어요.'; return; }
  const xhr = new XMLHttpRequest();
  xhr.open('POST', `/api/music/${encodeURIComponent(S.room.code)}`);
  xhr.setRequestHeader('Content-Type', 'application/octet-stream');
  xhr.setRequestHeader('x-host-key', S.hostKey || '');
  xhr.setRequestHeader('x-file-name', encodeURIComponent(file.name));
  xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) prog.textContent = `올리는 중… ${Math.round((ev.loaded / ev.total) * 100)}%`; };
  xhr.onload = () => {
    let res = {};
    try { res = JSON.parse(xhr.responseText); } catch { /* 무시 */ }
    prog.textContent = res.ok ? `"${file.name}"을(를) 배경음악으로 정했어요.` : (res.error || '올리지 못했어요.');
  };
  xhr.onerror = () => { prog.textContent = '올리지 못했어요. 인터넷 연결을 확인해 주세요.'; };
  prog.textContent = '올리는 중… 0%';
  xhr.send(file);
};
$('#in-music-vol').oninput = (e) => {
  $('#music-vol-val').textContent = e.target.value + '%';
  if (previewing) music.setHostVolume(Number(e.target.value) / 100);
};
$('#in-music-vol').onchange = (e) => socket.emit('setOptions', { musicVolume: Number(e.target.value) });
$('#btn-music-preview').onclick = () => {
  if (!S.room) return;
  unlockAudio();
  if (previewing) { previewing = false; syncMusic(); return; }
  previewing = true;
  updatePreviewBtn();
  music.setHostVolume(Number($('#in-music-vol').value) / 100);
  playRoomMusic(S.room.music);
  $('#now-playing').textContent = `미리 듣는 중: ${musicLabel(S.room.music)}`;
};
socket.on('hostKey', (k) => { S.hostKey = k; toast('👑 이제 내가 방장이에요!'); });

// ================= 사전 고르기 =================
let selectTimer = null;
let selectSubmitted = false;
let selectCount = 1;
let selectLimit = L.LIMIT_NORMAL;
const chosen = new Set();

function openSelect({ count, limit, seconds }) {
  selectCount = count;
  selectLimit = limit;
  selectSubmitted = false;
  chosen.clear();
  $('#select-info').textContent = `최대 ${count}개를 고를 수 있어요. 이번 판은 기본문법 ${limit}개 이하인 사전만 쓸 수 있어요.`;
  $('#select-status').textContent = '';
  $('#btn-select-submit').disabled = false;
  // 쓸 수 있는 사전을 앞에서부터 미리 체크
  for (const d of dicts) {
    if (chosen.size >= count) break;
    if (L.cleanDictionary(d, limit).usable) chosen.add(d.id);
  }
  renderSelect();
  $('#modal-select').classList.remove('hidden');
  const end = Date.now() + seconds * 1000;
  clearInterval(selectTimer);
  selectTimer = setInterval(() => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $('#select-timer').textContent = `남은 시간 ${left}초`;
    if (left <= 2 && !selectSubmitted) submitSelect();
    if (left <= 0) clearInterval(selectTimer);
  }, 250);
}

function renderSelect() {
  const box = $('#select-list');
  box.innerHTML = '';
  if (!dicts.length) box.innerHTML = '<p class="muted">사전이 없어요. 이번 판은 맞히기만 참여해요.</p>';
  for (const d of dicts) {
    const r = L.cleanDictionary(d, selectLimit);
    const it = document.createElement('label');
    it.className = 'select-item' + (chosen.has(d.id) ? ' on' : '') + (r.usable ? '' : ' off');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = chosen.has(d.id);
    cb.disabled = !r.usable || selectSubmitted;
    cb.onchange = () => {
      if (cb.checked) {
        if (chosen.size >= selectCount) chosen.delete([...chosen][0]);
        chosen.add(d.id);
      } else chosen.delete(d.id);
      renderSelect();
    };
    const main = document.createElement('div');
    main.className = 'si-main';
    main.innerHTML = `<b>${esc(d.name)}</b><small>${esc(r.usable ? `기본문법 ${r.dict.grammar.length}개 · 쓸 수 있는 단어 ${r.dict.words.length}개` : `사용 불가: ${r.errors.find((e) => /기본문법|단어가 없|이름/.test(e)) || r.errors[0]}`)}</small>`;
    it.append(cb, main);
    box.appendChild(it);
  }
}

function submitSelect() {
  if (selectSubmitted) return;
  selectSubmitted = true;
  const payload = dicts.filter((d) => chosen.has(d.id)).map((d) => ({ name: d.name, grammar: d.grammar, words: d.words, glyphs: d.glyphs || {} }));
  $('#btn-select-submit').disabled = true;
  renderSelect();
  socket.emit('submitDicts', payload, (res) => {
    if (!res || !res.ok) { $('#select-status').textContent = (res && res.error) || '제출하지 못했어요.'; return; }
    let msg = res.accepted ? `사전 ${res.accepted}개로 참가했어요! 다른 사람을 기다리는 중…` : '사전 없이 참가했어요. 다른 사람을 기다리는 중…';
    if (res.errors.length) msg += ` (제외됨: ${res.errors.join(', ')})`;
    $('#select-status').textContent = msg;
  });
}
$('#btn-select-submit').onclick = submitSelect;

// ================= 게임 HUD =================
const MODE = () => (S.room && S.room.options.mode) || 'classic';
const isReverse = () => MODE() === 'reverse';

function teamName(t) { return `${t + 1}팀`; }
const TEAM_COLORS = ['#ffd34d', '#4cc9f0', '#ff7ac8', '#5dd879'];

function renderScoreboard() {
  const r = S.room;
  const ul = $('#scoreboard');
  if (!r) return;
  ul.innerHTML = '';
  const g = S.game;
  const survival = r.options.mode === 'survival';
  r.players.forEach((p) => {
    const li = document.createElement('li');
    if (g && (g.turnId === p.id || g.navId === p.id)) li.classList.add('turn');
    if (g && g.failedIds && g.failedIds.has(p.id)) li.classList.add('failed');
    if (survival && !p.alive) li.classList.add('dead');
    const badges = [
      r.options.mode === 'relay' && p.team >= 0 ? `<span class="team-tag" style="background:${TEAM_COLORS[p.team % 4]}">${teamName(p.team)}</span>` : '',
      survival ? (p.alive ? '❤️'.repeat(p.lives) : '💀') : '',
      p.combo >= 2 ? `<span class="combo-mini">🔥${p.combo}</span>` : '',
      p.shield ? '🛡️' : '', p.double ? '✨' : '',
      r.options.itemMode && p.itemCount ? `🎒${p.itemCount}` : ''
    ].join('');
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}${p.id === S.myId ? ' (나)' : ''}${p.id === r.hostId ? ' 👑' : ''}${p.title ? `<small class="sb-title">🎓 ${esc(p.title)}</small>` : ''}</span><span class="badges">${badges}</span><span class="sc">${p.score}</span>`;
    ul.appendChild(li);
  });
  const me = r.players.find((p) => p.id === S.myId);
  const cb = $('#combo-badge');
  if (me && me.combo >= 2 && S.screen === 'game') {
    cb.textContent = `🔥 ${me.combo}콤보 · 다음 정답 ×${L.comboMult(me.combo + 1)}`;
    cb.classList.remove('hidden');
  } else cb.classList.add('hidden');
}

function renderWord() {
  const g = S.game;
  const el = $('#hud-word');
  if (!g || !g.word) { el.textContent = ''; return; }
  const n = Array.from(g.word).length;
  el.style.fontSize = n <= 8 ? '' : n <= 16 ? 'clamp(22px, 3vw, 38px)' : 'clamp(16px, 2.1vw, 26px)';
  if (g.scrambled) { el.innerHTML = glyphHtml(g.scrambled, g.glyphs); el.classList.add('scrambled'); return; }
  el.classList.remove('scrambled');
  el.innerHTML = g.revealed.map((c) => (c ? glyphHtml(c, g.glyphs) : '□')).join('');
}

function setAnswerEnabled(on, placeholder) {
  const box = $('#answer-box');
  const inp = $('#in-answer');
  box.classList.toggle('active', on);
  box.classList.toggle('disabled', !on);
  inp.disabled = !on;
  box.querySelector('button').disabled = !on;
  if (placeholder) inp.placeholder = placeholder;
  if (on) { inp.value = ''; setTimeout(() => inp.focus(), 30); }
}

$('#answer-box').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#in-answer').value.trim();
  if (!v) return;
  socket.emit('answer', v, (res) => { if (res && !res.ok) toast(res.error); });
});

// 고물이 되어라!: 적는 동안 가끔 글자 순서가 뒤바뀜
let brokenUntil = 0;
$('#in-answer').addEventListener('input', (e) => {
  if (performance.now() > brokenUntil || e.inputType === 'insertCompositionText') return;
  const el = e.target;
  const cs = Array.from(el.value);
  if (cs.length < 2 || Math.random() > 0.35) return;
  const i = Math.floor(Math.random() * (cs.length - 1));
  [cs[i], cs[i + 1]] = [cs[i + 1], cs[i]];
  el.value = cs.join('');
  $('#answer-box').classList.remove('shake');
  void el.offsetWidth;
  $('#answer-box').classList.add('shake');
});
$('#in-answer').addEventListener('compositionend', (e) => {
  if (performance.now() > brokenUntil) return;
  e.target.dispatchEvent(new InputEvent('input', { inputType: 'insertText' }));
});

$('#in-chat').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    const v = e.target.value.trim();
    if (v) socket.emit('chat', v);
    e.target.value = '';
  }
});
$('#in-team').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    const v = e.target.value.trim();
    if (v) socket.emit('teamChat', v);
    e.target.value = '';
  }
});
function addTeamLog(text) {
  const box = $('#team-log');
  const d = document.createElement('div');
  d.textContent = text;
  box.appendChild(d);
  while (box.children.length > 60) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}

// 기본문법 조회
function openGrammar(force) {
  const panel = $('#grammar-panel');
  if (!force && !panel.classList.contains('hidden')) { panel.classList.add('hidden'); return; }
  socket.emit('getGrammar', (res) => {
    const body = $('#gp-body');
    body.innerHTML = '';
    panel.classList.remove('hidden');
    if (!res.ok) {
      $('#gp-title').textContent = '기본문법';
      body.innerHTML = `<div class="gp-error">${esc(res.error)}</div>`;
      return;
    }
    $('#gp-title').textContent = `📖 ${res.dictName} · ${res.grammar.length}개`;
    for (const g of res.grammar) {
      const d = document.createElement('div');
      d.className = 'gp-item';
      d.innerHTML = `<b>${glyphHtml(g.s, res.glyphs)}</b><span>${esc(g.m)}</span>`;
      body.appendChild(d);
    }
  });
}
$('#btn-grammar').onclick = () => openGrammar(false);
$('#gp-close').onclick = () => $('#grammar-panel').classList.add('hidden');

// ---------- 조각 조립기 (역번역전 · 창조 배틀 공용) ----------
const composer = { pieces: [], glyphs: {}, onChange: null };
function renderComposerChips(boxSel, grammar, glyphs, onPick) {
  const box = $(boxSel);
  box.innerHTML = '';
  for (const g of grammar) {
    const c = document.createElement('span');
    c.className = 'chip';
    c.innerHTML = `${glyphHtml(g.s, glyphs)}<small>${esc(g.m)}</small>`;
    c.onclick = () => onPick(g.s);
    box.appendChild(c);
  }
}
function composedHtml(pieces, glyphs) {
  return pieces.length ? pieces.map((p) => `<span class="cp-piece">${glyphHtml(p, glyphs)}</span>`).join('') : '<span class="muted">조각을 눌러 주세요</span>';
}
function setupReverseComposer() {
  composer.pieces = [];
  socket.emit('getGrammar', (res) => {
    if (!res.ok) { $('#cp-chips').innerHTML = `<span class="gp-error">${esc(res.error)}</span>`; return; }
    composer.glyphs = sanitizeGlyphs(res.glyphs);
    renderComposerChips('#cp-chips', res.grammar, composer.glyphs, (s) => { if (composer.pieces.join('').length < 40) composer.pieces.push(s); drawComposer(); });
    drawComposer();
  });
  $('#composer').classList.remove('hidden');
}
function drawComposer() {
  $('#cp-preview').innerHTML = composedHtml(composer.pieces, composer.glyphs);
}
$('#cp-back').onclick = () => { composer.pieces.pop(); drawComposer(); };
$('#cp-clear').onclick = () => { composer.pieces = []; drawComposer(); };
$('#cp-submit').onclick = () => {
  const word = composer.pieces.join('');
  if (!word) return toast('조각을 먼저 골라 주세요.');
  socket.emit('answer', word, (res) => { if (res && !res.ok) toast(res.error); });
};
function hideComposer() { $('#composer').classList.add('hidden'); }

// ---------- 메모장 ----------
const MEMO = 'lexbattle.memo.';
let memoKey = null;
function memoTabs() {
  const g = S.game;
  const box = $('#memo-tabs');
  box.innerHTML = '';
  for (const d of (g && g.dicts) || []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small' + (d.key === memoKey ? ' on' : '');
    b.textContent = d.name;
    b.onclick = () => selectMemo(d.key);
    box.appendChild(b);
  }
}
function selectMemo(key) {
  if (memoKey) saveMemo();
  memoKey = key;
  $('#memo-text').value = key ? (localStorage.getItem(MEMO + key) || '') : '';
  memoTabs();
}
function saveMemo() { if (memoKey) { try { localStorage.setItem(MEMO + memoKey, $('#memo-text').value); } catch { /* 무시 */ } } }
$('#memo-text').addEventListener('input', saveMemo);
$('#btn-memo').onclick = () => { $('#memo-panel').classList.toggle('hidden'); memoTabs(); };
$('#memo-close').onclick = () => $('#memo-panel').classList.add('hidden');
const plainGlyphs = (str, glyphs) => Array.from(String(str)).map((ch) => (glyphs && glyphs[ch] ? '[그림]' : ch)).join('');
function appendMemo(line) {
  const t = $('#memo-text');
  t.value = (t.value && !t.value.endsWith('\n') ? t.value + '\n' : t.value) + line + '\n';
  t.scrollTop = t.scrollHeight;
  saveMemo();
  $('#memo-panel').classList.remove('hidden');
}
$('#memo-add-word').onclick = () => {
  const g = S.game;
  if (!g || !g.word) return;
  appendMemo(isReverse() ? `뜻 "${g.word}" = ` : `${plainGlyphs(g.word, g.glyphs)} = `);
  $('#memo-text').focus();
};
$('#memo-add-answer').onclick = () => {
  const r = S.lastResult;
  if (!r) return;
  const gl = r.glyphs || {};
  appendMemo(`${plainGlyphs(r.word, gl)} = ${r.meaning}  (${r.pieces.map((p) => `${plainGlyphs(p.s, gl)}:${p.m}`).join(' + ')})`);
};

// ---------- 출제자 힌트권 ----------
$('#btn-owner-hint').onclick = () => {
  const v = $('#in-owner-hint').value.trim();
  if (!v) return;
  socket.emit('ownerHint', v, (res) => {
    if (!res.ok) return toast(res.error);
    $('#owner-hint').classList.add('hidden');
    $('#in-owner-hint').value = '';
  });
};
$('#in-owner-hint').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) $('#btn-owner-hint').click(); });

// ---------- 아이템 ----------
function renderItems() {
  const box = $('#items');
  box.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const id = S.items[i];
    const slot = document.createElement('div');
    slot.className = 'item-slot' + (id ? ' filled' : '');
    if (id) {
      const def = L.ITEMS[id];
      slot.innerHTML = `${def.icon}<small>${esc(def.name)}</small>`;
      slot.title = `${def.name}: ${def.desc}`;
      slot.onclick = () => useItem(i);
    }
    box.appendChild(slot);
  }
}
function useItem(index) {
  const id = S.items[index];
  const def = L.ITEMS[id];
  const picker = $('#target-picker');
  if (def.target === 'other') {
    picker.innerHTML = `<div class="tp-title">${def.icon} ${esc(def.name)} — 누구에게?</div>`;
    for (const p of S.room.players) {
      if (p.id === S.myId) continue;
      const b = document.createElement('button');
      b.className = 'btn small';
      b.innerHTML = `<span class="dot" style="display:inline-block;background:${p.color};vertical-align:middle"></span> ${esc(p.name)}`;
      b.onclick = () => { picker.classList.add('hidden'); emitItem(index, p.id); };
      picker.appendChild(b);
    }
    const c = document.createElement('button');
    c.className = 'btn small ghost';
    c.textContent = '취소';
    c.onclick = () => picker.classList.add('hidden');
    picker.appendChild(c);
    picker.classList.remove('hidden');
  } else {
    emitItem(index, null);
  }
}
function emitItem(index, targetId) {
  socket.emit('useItem', { index, targetId }, (res) => { if (!res.ok) toast(res.error); });
}

// 잉크
function splashInk(ms) {
  const layer = $('#ink-layer');
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    const d = document.createElement('div');
    d.className = 'ink';
    const size = 160 + Math.random() * 260;
    d.style.width = d.style.height = size + 'px';
    d.style.left = (Math.random() * 100 - 8) + 'vw';
    d.style.top = (Math.random() * 90 - 5) + 'vh';
    layer.appendChild(d);
    blobs.push(d);
  }
  setTimeout(() => blobs.forEach((b) => { b.style.opacity = '0'; }), ms - 1000);
  setTimeout(() => blobs.forEach((b) => b.remove()), ms);
}

// 타이머
let lastSec = -1;
function timerLoop() {
  const g = S.game;
  const fill = $('#timer-fill');
  const txt = $('#timer-text');
  const c = S.create;
  if (g && g.turnId) {
    const rem = Math.max(0, g.endLocal - performance.now());
    fill.style.width = Math.min(100, (rem / g.limitMs) * 100) + '%';
    fill.classList.toggle('low', rem < 3000);
    txt.textContent = `${(rem / 1000).toFixed(1)}초`;
    const sec = Math.ceil(rem / 1000);
    const mine = g.turnId === S.myId || g.interruptMe;
    if (mine && sec <= 3 && sec > 0 && sec !== lastSec) sfx.count();
    lastSec = sec;
  } else if (c && c.endLocal) {
    const rem = Math.max(0, c.endLocal - performance.now());
    fill.style.width = Math.min(100, (rem / c.totalMs) * 100) + '%';
    fill.classList.toggle('low', rem < 5000);
    txt.textContent = `${Math.ceil(rem / 1000)}초`;
    const el = $('#cr-timer');
    if (el) el.textContent = `⏱ ${Math.ceil(rem / 1000)}초`;
  } else {
    txt.textContent = '';
    fill.style.width = '0%';
  }
  requestAnimationFrame(timerLoop);
}
requestAnimationFrame(timerLoop);

let resultTimer = null;
function showResult(html, fail, ms = 4400) {
  const card = $('#result-card');
  card.className = 'result-card' + (fail ? ' fail' : '');
  card.innerHTML = html;
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => card.classList.add('hidden'), ms);
}
function piecesHtml(pieces, glyphs) {
  return `<div class="rc-pieces">${pieces.map((p) => `<span><b>${glyphHtml(p.s, glyphs)}</b> ${esc(p.m)}</span>`).join('<span>+</span>')}</div>`;
}

// 피버 타임 (역전 이벤트)
function setFever(on) {
  document.body.classList.toggle('fever', !!on);
  $('#fever-banner').classList.toggle('hidden', !on);
  $('#fever-banner').textContent = MODE() === 'survival' ? '🔥 결승전! 점수 2배 🔥' : MODE() === 'create' ? '🔥 마지막 라운드! 득표 점수 2배 🔥' : '🔥 역전 찬스! 점수 2배 🔥';
  stage?.setFever?.(!!on);
  updateIntensity();
}
// 배경음악 강도: 기본 0 → 누가 3콤보 이상 1 → 피버 2
function updateIntensity() {
  const r = S.room;
  const fever = document.body.classList.contains('fever');
  const hot = r && r.players.some((p) => p.combo >= 3);
  music.setIntensity?.(fever ? 2 : hot ? 1 : 0);
}

function playReactions(reactions) {
  if (!reactions) return;
  for (const [id, type] of Object.entries(reactions)) {
    stage?.react?.(id, type);
    const r = L.REACTIONS[type];
    if (r && id === S.myId) toast(`${r.emoji} 내 캐릭터 리액션: ${r.name}!`, 2000);
  }
}

function resetHudForWord() {
  $('#grammar-panel').classList.add('hidden');
  $('#result-card').classList.add('hidden');
  $('#vote-card').classList.add('hidden');
  $('#owner-hint').classList.add('hidden');
  $('#hud-hint').classList.add('hidden');
  hideComposer();
}

// ================= 서버 이벤트 =================
socket.on('roomState', (st) => {
  S.room = st;
  stage?.setPlayers(st.players, S.myId);
  if (st.state === 'lobby' && S.screen === 'game') { S.game = null; showScreen('lobby'); setFever(false); }
  if ((st.state === 'playing' || st.state === 'select') && S.screen === 'lobby') showScreen('game');
  renderLobby();
  renderScoreboard();
  $('#items-box').classList.toggle('hidden', !st.options.itemMode || st.state === 'lobby' || st.options.mode === 'create');
  $('#team-box').classList.toggle('hidden', !(st.options.mode === 'relay' && (st.state === 'playing' || st.state === 'ended')));
  updateIntensity();
  // 미리 듣는 중에 방장이 곡을 바꾸면 바뀐 곡으로
  const key = JSON.stringify([st.state, st.music, st.options.musicVolume]);
  if (key !== S.musicKey) {
    const musicChanged = S.musicKey && JSON.parse(S.musicKey)[1] && JSON.stringify(JSON.parse(S.musicKey)[1]) !== JSON.stringify(st.music);
    S.musicKey = key;
    if (previewing && musicChanged && st.state === 'lobby') { music.setHostVolume((st.options.musicVolume ?? 70) / 100); playRoomMusic(st.music); }
    else syncMusic();
  }
});

socket.on('log', ({ text, kind }) => addLog(text, kind));
socket.on('chat', ({ name, text }) => addLog(`💬 ${name}: ${text}`, 'chat'));
socket.on('teamChat', ({ name, text }) => addTeamLog(`${name}: ${text}`));

socket.on('selectPhase', (info) => {
  showScreen('game');
  $('#hud-round').textContent = `${L.MODES[info.mode || MODE()].icon} ${L.MODES[info.mode || MODE()].name} · 언어사전 고르는 중…`;
  $('#hud-dict').textContent = '';
  $('#hud-sub').textContent = '';
  $('#hud-word').textContent = '';
  $('#hud-turn').textContent = '';
  $('#modal-end').classList.add('hidden');
  stage?.clearReels();
  openSelect(info);
});
socket.on('selectCancelled', () => {
  clearInterval(selectTimer);
  $('#modal-select').classList.add('hidden');
  showScreen('lobby');
  $('#lobby-status').textContent = '선택된 언어사전이 없어 시작하지 못했어요.';
});

socket.on('gameStart', ({ mode, dicts: list, total, limit, teams }) => {
  clearInterval(selectTimer);
  $('#modal-select').classList.add('hidden');
  showScreen('game');
  $('#log').innerHTML = '';
  $('#team-log').innerHTML = '';
  S.create = null;
  S.lastResult = null;
  $('#memo-add-answer').disabled = true;
  S.game = { mode, dicts: list, total, limit, limitMs: limit * 1000, endLocal: 0, turnId: null, navId: null, failedIds: new Set(), word: '', revealed: [], scrambled: null, ownerId: null, teams };
  selectMemo(list[0] ? list[0].key : null);
  addLog(`📚 참가 사전: ${list.map((d) => `${d.name}(${d.ownerName})`).join(', ')}`, 'good');
  const m = L.MODES[mode];
  $('#hud-round').textContent = `${m.icon} ${m.name}`;
  $('#hud-turn').textContent = '곧 시작해요!';
  $('#answer-box').classList.toggle('hidden', mode === 'create' || mode === 'reverse');
  setFever(false);
  renderItems();
  if (mode === 'relay') addTeamLog('🤝 통역사는 기본문법을 보고, 답변자에게 여기서 설명해 주세요. 답변자는 기본문법을 볼 수 없어요!');
});

function roundLabel(w) {
  const m = L.MODES[w.mode || MODE()];
  return w.total ? `${m.icon} ${m.name} · 제시어 ${w.index}/${w.total}` : `${m.icon} ${m.name} · ${w.index}번째 제시어`;
}

socket.on('wordReveal', (w) => {
  const g = S.game;
  if (!g) return;
  g.word = w.word;
  g.glyphs = sanitizeGlyphs(w.glyphs);
  g.revealed = Array.from(w.word).map(() => '');
  g.scrambled = null;
  g.failedIds = new Set();
  g.turnId = null;
  g.navId = null;
  g.interruptMe = false;
  g.ownerId = w.ownerId;
  g.dictKey = w.dictKey;
  resetHudForWord();
  $('#hud-round').textContent = roundLabel(w);
  const mm = mastery[w.dictKey];
  $('#hud-dict').textContent = `📕 ${w.dictName} · 만든 사람 ${w.ownerName}${mm ? ` · 내 숙련도 ${mm.count}회${L.masteryTitle(mm.count) ? ` (${L.masteryTitle(mm.count)})` : ''}` : ''}`;
  $('#hud-sub').textContent = w.mode === 'reverse' ? `🔁 이 뜻을 가진 단어를 기본문법 조각으로 만들어 보세요 · 조각 ${w.pieceCount}개짜리 단어` : '';
  if (memoKey !== w.dictKey) selectMemo(w.dictKey);
  if (w.fever) setFever(true);
  const tb = $('#hud-turn');
  tb.className = 'turn-banner';
  tb.textContent = '🎰 제시어 추첨 중…';
  setAnswerEnabled(false);
  renderWord();
  renderScoreboard();
  stage?.setTurn(null);
  stage?.setGlyphImages(w.mode === 'reverse' ? {} : g.glyphs);
  stage?.setGlyphs(w.chars);
  if (stage) {
    stage.spinWord(w.word, w.chars, w.per, (i, ch) => { g.revealed[i] = ch; renderWord(); sfx.tick(); });
  } else {
    Array.from(w.word).forEach((ch, i) => setTimeout(() => { g.revealed[i] = ch; renderWord(); }, 900 + i * w.per));
  }
  // 내 사전 단어면 출제자 힌트권
  if (w.ownerId === S.myId) $('#owner-hint').classList.remove('hidden');
});

socket.on('turn', ({ playerId, navId, limit, remainingMs }) => {
  const g = S.game;
  if (!g) return;
  g.turnId = playerId;
  g.navId = navId || null;
  g.interruptMe = false;
  g.limit = limit;
  g.limitMs = limit * 1000;
  g.endLocal = performance.now() + remainingMs;
  g.revealed = Array.from(g.word);
  renderWord();
  stage?.setTurn(playerId);
  const tb = $('#hud-turn');
  const mode = MODE();
  hideComposer();
  if (playerId === S.myId) {
    tb.className = 'turn-banner me';
    if (mode === 'reverse') {
      tb.textContent = `🎯 내 차례! 조각을 골라 단어를 만들어 주세요 (${limit}초)`;
      setupReverseComposer();
    } else {
      tb.textContent = mode === 'relay'
        ? `🎯 내가 답변자! 통역사 ${nameOf(navId)} 님의 설명을 듣고 뜻을 적어 주세요 (${limit}초)`
        : `🎯 내 차례! 뜻을 적어 주세요 (${limit}초)`;
      setAnswerEnabled(true, '뜻을 적어 주세요');
    }
    sfx.myturn();
  } else if (navId && navId === S.myId) {
    tb.className = 'turn-banner me';
    tb.textContent = `📖 내가 통역사! 기본문법을 보고 팀 채팅으로 ${nameOf(playerId)} 님에게 설명해 주세요`;
    setAnswerEnabled(false);
    openGrammar(true);
    setTimeout(() => $('#in-team').focus(), 50);
    sfx.myturn();
  } else {
    tb.className = 'turn-banner';
    const own = g.ownerId === S.myId && S.room.options.skipOwn && mode !== 'relay' ? ' · 내 사전 단어라 이번엔 구경!' : '';
    tb.textContent = mode === 'relay' && navId ? `🤝 통역사 ${nameOf(navId)} → 답변자 ${nameOf(playerId)}` : `⏳ ${nameOf(playerId)} 님의 차례${own}`;
    setAnswerEnabled(false);
  }
  renderScoreboard();
});

socket.on('timerUpdate', ({ remainingMs }) => {
  if (S.game) S.game.endLocal = performance.now() + remainingMs;
});
socket.on('timeShrink', ({ limit }) => toast(`⏬ 한 바퀴! 제한 시간이 ${limit}초로 줄었어요`));

socket.on('turnTimeout', ({ playerId }) => {
  const g = S.game;
  if (!g) return;
  g.failedIds.add(playerId);
  if (g.navId) g.failedIds.add(g.navId);
  g.turnId = null;
  g.navId = null;
  g.interruptMe = false;
  addLog(`⌛ ${nameOf(playerId)} 시간 초과!`, 'bad');
  stage?.shake(playerId);
  stage?.setTurn(null);
  setAnswerEnabled(false);
  hideComposer();
  sfx.timeout();
  renderScoreboard();
});

socket.on('eliminated', ({ playerId }) => {
  stage?.react?.(playerId, 'faint');
  if (playerId === S.myId) toast('💀 탈락했어요… 남은 경기를 구경해요!', 4000);
  else toast(`💀 ${nameOf(playerId)} 님 탈락!`);
});

socket.on('wrongAnswer', ({ playerId, text }) => {
  addLog(`❌ ${nameOf(playerId)}: ${text}`, 'bad');
  stage?.shake(playerId);
  if (playerId === S.myId) {
    const box = $('#answer-box');
    box.classList.remove('shake');
    void box.offsetWidth;
    box.classList.add('shake');
    $('#in-answer').select();
    sfx.wrong();
  }
});

// 오레노 턴!
socket.on('interrupt', ({ playerId, playerName }) => {
  toast(`✋ 오레노 턴! ${playerName} 님이 끼어들었어요!`);
  stage?.react?.(playerId, 'flex');
  if (playerId === S.myId && S.game) {
    S.game.interruptMe = true;
    setAnswerEnabled(true, '✋ 오레노 턴! 한 번만 답할 수 있어요 (틀리면 -10점)');
  }
});
socket.on('interruptEnd', ({ playerId, lost }) => {
  if (playerId === S.myId) { setAnswerEnabled(false); if (S.game) S.game.interruptMe = false; toast(`✋ 실패… -${lost}점`); }
});
socket.on('guarded', ({ ownerName }) => { addLog(`🔐 ${ownerName} 님의 단어 지킴이! 이번 제시어는 정답 기준이 3글자예요`, 'item'); toast(`🔐 ${ownerName} 님이 단어를 지키는 중! 정답 기준 3글자`); });
socket.on('ownerHint', ({ text, ownerName }) => {
  const h = $('#hud-hint');
  h.textContent = `💡 출제자 ${ownerName}의 힌트: ${text}`;
  h.classList.remove('hidden');
  addLog(`💡 출제자 힌트: ${text}`, 'item');
  sfx.item();
});

// 역번역전 투표
let voteTimer = null;
socket.on('reverseVote', (v) => {
  const card = $('#vote-card');
  const mine = v.playerId === S.myId;
  hideComposer();
  card.innerHTML = `<h3>🔁 ${esc(v.playerName)} 님이 만든 단어</h3>
    <div class="rc-word">${glyphHtml(v.word, sanitizeGlyphs(v.glyphs))}</div>
    ${piecesHtml(v.pieces, sanitizeGlyphs(v.glyphs))}
    <p class="muted">원래 단어와 다르지만, 뜻에 맞게 그럴듯하게 만들었나요? (인정되면 절반 점수)</p>
    ${mine ? '<p class="vc-wait">다른 사람들이 투표하는 중…</p>' : `<div class="row center"><button class="btn primary" id="vote-yes">👍 인정</button><button class="btn" id="vote-no">👎 불인정</button></div>`}
    <div class="muted" id="vote-count"></div><div class="muted" id="vote-left"></div>`;
  card.classList.remove('hidden');
  if (!mine) {
    $('#vote-yes').onclick = () => { socket.emit('reverseVote', true); $('#vote-yes').classList.add('on'); $('#vote-no').classList.remove('on'); };
    $('#vote-no').onclick = () => { socket.emit('reverseVote', false); $('#vote-no').classList.add('on'); $('#vote-yes').classList.remove('on'); };
  }
  const end = Date.now() + v.seconds * 1000;
  clearInterval(voteTimer);
  voteTimer = setInterval(() => { const el = $('#vote-left'); if (el) el.textContent = `남은 시간 ${Math.max(0, Math.ceil((end - Date.now()) / 1000))}초`; }, 250);
});
socket.on('reverseVoteCount', ({ yes, no, total }) => { const el = $('#vote-count'); if (el) el.textContent = `👍 ${yes} · 👎 ${no} (투표 ${yes + no}/${total})`; });
socket.on('reverseVoteResult', ({ pass, yes, no }) => {
  clearInterval(voteTimer);
  $('#vote-card').classList.add('hidden');
  toast(pass ? `👍 인정! (${yes}:${no})` : `👎 불인정 (${yes}:${no})`);
});

socket.on('wordResult', (r) => {
  const g = S.game;
  if (!g) return;
  g.turnId = null;
  g.navId = null;
  g.interruptMe = false;
  g.scrambled = null;
  g.revealed = Array.from(g.word);
  renderWord();
  setAnswerEnabled(false);
  resetHudForWord();
  stage?.setTurn(null);
  S.lastResult = r;
  $('#memo-add-answer').disabled = false;
  const tb = $('#hud-turn');
  tb.className = 'turn-banner';
  const gl = sanitizeGlyphs(r.glyphs);
  const wordBlock = `<div class="rc-word">${glyphHtml(r.word, gl)}</div><div class="rc-meaning">${esc(r.meaning)}</div>${piecesHtml(r.pieces, gl)}`;
  if (r.success) {
    const p = playerById(r.playerId);
    const names = (r.winnerIds || [r.playerId]).map(nameOf).join(' + ');
    tb.textContent = `🎉 ${names} 정답!`;
    const extras = [
      r.combo >= 2 ? `🔥 ${r.combo}콤보 ×${r.comboMult}` : '',
      r.fever ? '🔥 피버 ×2' : '',
      r.doubled ? '✨ 더블 ×2' : '',
      r.interrupted ? '✋ 오레노 턴 성공!' : ''
    ].filter(Boolean).join(' · ');
    showResult(`<h2>🎉 ${esc(names)} 정답! +${r.points}</h2>
      <div class="muted">${r.mode === 'reverse' ? '만든 단어' : '적은 답'}: “${r.mode === 'reverse' ? glyphHtml(r.answer, gl) : esc(r.answer)}”</div>
      <div class="rc-score">${esc(r.label || '')} → 기본 ${r.base}점${extras ? ' · ' + esc(extras) : ''}</div>
      ${r.ownerBonus ? `<div class="rc-owner">✍️ 출제자 ${esc(r.ownerName)} +${r.ownerBonus}${r.hintUsed ? ' (힌트 보너스 2배!)' : ''}</div>` : ''}
      ${r.mode === 'reverse' ? `<div class="rc-meaning">${esc(r.meaning)}</div><div class="rc-word">${glyphHtml(r.word, gl)}</div>${piecesHtml(r.pieces, gl)}` : wordBlock}`, false, 4600);
    addLog(`🎉 ${names} 정답! “${plainGlyphs(r.answer, gl)}” → +${r.points}${extras ? ` (${extras})` : ''}`, 'good');
    stage?.burst(p ? [p.color, '#ffd34d', '#ffffff'] : null);
    for (const id of r.winnerIds || [r.playerId]) stage?.jump(id);
    playReactions(r.reactions);
    if ((r.winnerIds || [r.playerId]).includes(S.myId) && r.dictKey) addMastery(r.dictKey, r.dictName);
    sfx.correct();
  } else {
    tb.textContent = '😵 아무도 못 맞췄어요';
    showResult(`<h2>😵 아무도 못 맞췄어요</h2>${wordBlock}`, true);
    addLog(`😵 정답: ${plainGlyphs(r.word, gl)} = “${r.meaning}”`, 'warn');
    sfx.timeout();
  }
  renderScoreboard();
});

// ---------- 창조 배틀 ----------
socket.on('createRound', (c) => {
  const g = S.game;
  if (!g) return;
  resetHudForWord();
  stage?.clearReels();
  stage?.setTurn(null);
  const glyphs = sanitizeGlyphs(c.glyphs);
  S.create = { glyphs, pieces: [], endLocal: performance.now() + c.seconds * 1000, totalMs: c.seconds * 1000, submitted: false, ownerId: c.ownerId };
  if (c.fever) setFever(true);
  $('#hud-round').textContent = `🎨 창조 배틀 · ${c.round}/${c.total} 라운드`;
  $('#hud-dict').textContent = `📕 ${c.dictName} · 만든 사람 ${c.ownerName}`;
  $('#hud-sub').textContent = '이 언어의 기본문법을 마음껏 조합해서 새 단어와 뜻을 만들어 보세요!';
  $('#hud-word').textContent = '';
  $('#hud-turn').textContent = '✍️ 모두 동시에 작성 중…';
  const panel = $('#create-panel');
  panel.innerHTML = `
    <div class="cr-head"><b>🎨 새 단어 만들기</b><span id="cr-timer" class="muted"></span></div>
    <div class="cr-examples">${c.examples.map((e) => `<span class="cr-ex">${glyphHtml(e.w, glyphs)} = ${esc(e.m)}</span>`).join('')}</div>
    <div id="cr-chips" class="chips"></div>
    <div class="cp-preview-row"><div id="cr-preview" class="cp-preview"></div>
      <button id="cr-back" class="btn small" type="button">⌫</button>
      <button id="cr-clear" class="btn small" type="button">지우기</button></div>
    <div class="row"><input id="cr-meaning" maxlength="100" placeholder="이 단어의 뜻 (예: 밤하늘을 수놓은 불꽃)" autocomplete="off">
      <button id="cr-submit" class="btn primary" type="button">제출</button></div>
    <div id="cr-status" class="muted">제출한 뒤에도 시간 안에는 고쳐서 다시 낼 수 있어요.</div>`;
  panel.classList.remove('hidden');
  const draw = () => { $('#cr-preview').innerHTML = composedHtml(S.create.pieces, glyphs); };
  renderComposerChips('#cr-chips', c.grammar, glyphs, (s) => { if (S.create.pieces.join('').length < 40) S.create.pieces.push(s); draw(); });
  draw();
  $('#cr-back').onclick = () => { S.create.pieces.pop(); draw(); };
  $('#cr-clear').onclick = () => { S.create.pieces = []; draw(); };
  $('#cr-submit').onclick = () => {
    socket.emit('createSubmit', { word: S.create.pieces.join(''), meaning: $('#cr-meaning').value }, (res) => {
      if (!res.ok) return toast(res.error);
      S.create.submitted = true;
      $('#cr-status').textContent = '✅ 제출했어요! 시간이 남았다면 고쳐서 다시 낼 수 있어요.';
      sfx.item();
    });
  };
});
socket.on('createSubmitted', ({ count, total }) => { $('#hud-turn').textContent = `✍️ 작성 중… (${count}/${total}명 제출)`; });
socket.on('createVote', (v) => {
  const glyphs = sanitizeGlyphs(v.glyphs);
  if (S.create) { S.create.endLocal = performance.now() + v.seconds * 1000; S.create.totalMs = v.seconds * 1000; }
  $('#hud-turn').textContent = '🗳️ 가장 멋진 단어에 투표하세요!';
  const panel = $('#create-panel');
  panel.innerHTML = `<div class="cr-head"><b>🗳️ 투표 (내 작품 빼고 하나)</b><span id="cr-timer" class="muted"></span></div>
    <div class="cr-entries">${v.entries.map((e) => `
      <button class="cr-entry${e.eid === v.mine ? ' mine' : ''}" data-eid="${e.eid}" ${e.eid === v.mine ? 'disabled' : ''} type="button">
        <div class="rc-word">${glyphHtml(e.word, glyphs)}</div>
        <div class="rc-meaning">${esc(e.meaning)}</div>
        ${piecesHtml(e.pieces, glyphs)}
        ${e.eid === v.mine ? '<div class="muted">내 작품</div>' : ''}
      </button>`).join('')}</div>
    <div id="cr-status" class="muted"></div>`;
  panel.classList.remove('hidden');
  panel.querySelectorAll('.cr-entry:not([disabled])').forEach((b) => {
    b.onclick = () => socket.emit('createCast', Number(b.dataset.eid), (res) => {
      if (!res.ok) return toast(res.error);
      panel.querySelectorAll('.cr-entry').forEach((x) => x.classList.remove('voted'));
      b.classList.add('voted');
      $('#cr-status').textContent = '투표했어요! 다른 작품으로 바꿀 수도 있어요.';
    });
  });
});
socket.on('createVoteCount', ({ count }) => { const el = $('#cr-status'); if (el && !el.textContent.startsWith('투표했어요')) el.textContent = `${count}명 투표함`; });
socket.on('createResult', (r) => {
  const glyphs = sanitizeGlyphs(r.glyphs);
  if (S.create) S.create.endLocal = 0;
  const panel = $('#create-panel');
  const iOwn = r.dictOwnerId === S.myId;
  panel.innerHTML = `<div class="cr-head"><b>🏆 결과</b></div>
    <div class="cr-entries">${r.results.map((e) => `
      <div class="cr-entry result${e.winner ? ' win' : ''}">
        <div class="cr-author">${e.winner ? '🏆 ' : ''}${esc(e.authorName)} · ${e.votes}표 · +${e.points}점</div>
        <div class="rc-word">${glyphHtml(e.word, glyphs)}</div>
        <div class="rc-meaning">${esc(e.meaning)}</div>
        ${e.winner && iOwn ? `<button class="btn small primary cr-adopt" data-w="${esc(e.word)}" data-m="${esc(e.meaning)}" type="button">📥 내 사전 "${esc(r.dictName)}"에 정식 등록</button>` : ''}
      </div>`).join('')}</div>`;
  panel.querySelectorAll('.cr-adopt').forEach((b) => {
    b.onclick = () => {
      const d = dicts.find((x) => x.name === r.dictName);
      if (!d) return toast('내 사전 목록에서 같은 이름의 사전을 찾지 못했어요.');
      if (d.words.some((w) => w.w === b.dataset.w)) return toast('이미 있는 단어예요.');
      d.words.push({ w: b.dataset.w, m: b.dataset.m, answers: [] });
      saveDicts();
      b.disabled = true;
      b.textContent = '✅ 등록했어요!';
    };
  });
  $('#hud-turn').textContent = r.winnerIds.length ? `🏆 ${r.winnerIds.map(nameOf).join(', ')} 우승!` : '라운드 끝';
  for (const id of r.winnerIds) { stage?.jump(id); }
  if (r.winnerIds.length) stage?.burst(null);
  playReactions(r.reactions);
  sfx.correct();
  renderScoreboard();
});

// ---------- 끝 + 사전 평가 ----------
let rateTimer = null;
socket.on('gameEnd', ({ ranking, rating, mode }) => {
  if (S.game) { S.game.turnId = null; S.game.navId = null; }
  S.create = null;
  setAnswerEnabled(false);
  resetHudForWord();
  $('#create-panel').classList.add('hidden');
  stage?.setTurn(null);
  const ol = $('#end-ranking');
  ol.innerHTML = '';
  ranking.forEach((p, i) => {
    const li = document.createElement('li');
    const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}`;
    const surv = mode === 'survival' ? (p.alive ? ' ❤️'.repeat(p.lives) : ' 💀') : '';
    li.innerHTML = `<span class="rk">${medal}</span><span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}${surv}</span><span class="sc">${p.score}점</span>`;
    ol.appendChild(li);
  });
  const isHost = S.room && S.room.hostId === S.myId;
  $('#btn-end-lobby').classList.toggle('hidden', !isHost);
  $('#end-note').textContent = isHost ? '' : '방장이 대기실로 돌아가면 함께 이동해요.';
  renderRating(rating);
  $('#modal-end').classList.remove('hidden');
  stage?.burst(null);
  if (ranking[0]) playReactions(Object.fromEntries(ranking.slice(1).map((p, i) => [p.id, ['clap', 'cry', 'bow', 'thumbs', 'faint', 'panic', 'wave'][i % 7]])));
  sfx.end();
});
function renderRating(rating) {
  const box = $('#rating');
  clearInterval(rateTimer);
  if (!rating) { box.classList.add('hidden'); return; }
  const pickD = { v: null };
  const pickW = { v: null };
  box.innerHTML = `<h3>⭐ 사전 평가 <span id="rate-left" class="muted"></span></h3>
    <div class="rate-sec"><b>🏆 가장 재밌던 언어</b><div class="rate-list" id="rate-dicts">${rating.dicts.map((d) => `
      <button class="rate-opt" data-i="${d.idx}" ${d.ownerId === S.myId ? 'disabled' : ''} type="button">${esc(d.name)} <small>by ${esc(d.ownerName)}</small></button>`).join('')}</div></div>
    <div class="rate-sec"><b>💡 가장 기발한 단어</b><div class="rate-list" id="rate-words">${rating.words.map((w) => `
      <button class="rate-opt" data-i="${w.idx}" ${w.ownerId === S.myId && !w.authorName ? 'disabled' : ''} type="button">${glyphHtml(w.word, sanitizeGlyphs(w.glyphs))} <small>${esc(w.meaning)}${w.authorName ? ` · 창작 ${esc(w.authorName)}` : ''}</small></button>`).join('')}</div></div>
    <div class="row between"><span id="rate-status" class="muted">내 사전·내 단어에는 투표할 수 없어요.</span><button id="btn-rate" class="btn primary small" type="button">평가 보내기</button></div>`;
  box.classList.remove('hidden');
  const bind = (sel, ref) => box.querySelectorAll(`${sel} .rate-opt:not([disabled])`).forEach((b) => {
    b.onclick = () => { box.querySelectorAll(`${sel} .rate-opt`).forEach((x) => x.classList.remove('on')); b.classList.add('on'); ref.v = Number(b.dataset.i); };
  });
  bind('#rate-dicts', pickD);
  bind('#rate-words', pickW);
  $('#btn-rate').onclick = () => socket.emit('rateVote', { dict: pickD.v, word: pickW.v }, (res) => {
    $('#rate-status').textContent = res.ok ? '✅ 평가를 보냈어요! 다른 사람을 기다리는 중…' : res.error;
  });
  const end = Date.now() + rating.seconds * 1000;
  rateTimer = setInterval(() => { const el = $('#rate-left'); if (el) el.textContent = `${Math.max(0, Math.ceil((end - Date.now()) / 1000))}초`; }, 250);
}
socket.on('rateResult', ({ dictWinner, wordWinner }) => {
  clearInterval(rateTimer);
  const box = $('#rating');
  box.innerHTML = `<h3>⭐ 사전 평가 결과</h3>
    <div class="rate-win">🏆 가장 재밌던 언어: ${dictWinner ? `<b>${esc(dictWinner.name)}</b> (${esc(dictWinner.ownerName)}) · ${dictWinner.votes}표` : '투표 없음'}</div>
    <div class="rate-win">💡 가장 기발한 단어: ${wordWinner ? `<b>${glyphHtml(wordWinner.word, sanitizeGlyphs(wordWinner.glyphs))}</b> — ${esc(wordWinner.meaning)} · ${wordWinner.votes}표` : '투표 없음'}</div>`;
  box.classList.remove('hidden');
  // 내 사전이 1등이면 트로피
  if (dictWinner && dictWinner.ownerId === S.myId) {
    const d = dicts.find((x) => x.name === dictWinner.name);
    if (d) { d.trophies = (d.trophies || 0) + 1; saveDicts(); }
    toast(`🏆 내 사전 "${dictWinner.name}"이(가) 가장 재밌던 언어로 뽑혔어요!`, 5000);
    stage?.jump(S.myId);
  }
});

$('#btn-end-lobby').onclick = () => socket.emit('backToLobby');
function leaveToHome() {
  S.musicKey = null;
  previewing = false;
  $('#modal-end').classList.add('hidden');
  $('#modal-select').classList.add('hidden');
  $('#grammar-panel').classList.add('hidden');
  $('#create-panel').classList.add('hidden');
  $('#memo-panel').classList.add('hidden');
  resetHudForWord();
  clearInterval(selectTimer);
  socket.emit('leaveRoom');
  S.room = null;
  S.game = null;
  S.create = null;
  S.items = [];
  S.hostKey = null;
  setFever(false);
  syncMusic();
  setAnswerEnabled(false);
  stage?.setTurn(null);
  stage?.setPlayers([], null);
  stage?.clearReels();
  showScreen('home');
}
$('#btn-end-leave').onclick = leaveToHome;
$('#btn-exit').onclick = () => {
  const playing = S.room && (S.room.state === 'playing' || S.room.state === 'select');
  if (playing && !confirm('게임에서 나갈까요? 지금까지 얻은 점수는 사라져요.')) return;
  leaveToHome();
};
socket.on('backToLobby', () => {
  $('#modal-end').classList.add('hidden');
  $('#create-panel').classList.add('hidden');
  resetHudForWord();
  S.game = null;
  S.create = null;
  setFever(false);
  stage?.clearReels();
  showScreen('lobby');
  $('#lobby-status').textContent = '';
});
socket.on('fever', ({ on }) => setFever(on));

socket.on('myItems', (items) => { S.items = items; renderItems(); });
socket.on('gotItem', ({ item }) => { const d = L.ITEMS[item]; toast(`🎁 아이템 획득: ${d.icon} ${d.name}`); sfx.item(); });
socket.on('itemUsed', (u) => {
  const d = L.ITEMS[u.item];
  let text;
  if (u.blocked) {
    text = `🛡️ ${u.targetName} 님의 방어막이 ${u.fromName} 님의 ${d.icon}${d.name}을(를) 막았어요!`;
  } else {
    switch (u.item) {
      case 'steal': text = `${d.icon} ${u.fromName} → ${u.targetName}: 점수 ${u.amount}점을 훔쳤어요!`; break;
      case 'reverse': text = `${d.icon} ${u.fromName}: 진행 방향이 ${u.dir === 1 ? '시계방향' : '반시계방향'}으로 바뀌었어요!`; break;
      case 'cut': text = `${d.icon} ${u.fromName} → ${u.targetName}: 남은 시간 -5초!`; break;
      case 'extend': text = `${d.icon} ${u.fromName}: 남은 시간 +5초!`; break;
      case 'oreno': text = `${d.icon} ${u.fromName}: 오레노 턴!! ${u.targetName} 님 차례에 끼어들었어요!`; break;
      case 'guard': text = `${d.icon} ${u.fromName}: 내 단어 지킴이 발동!`; break;
      case 'shield': case 'double': case 'hint': text = `${d.icon} ${u.fromName} 님이 ${d.name}을(를) 썼어요.`; break;
      default: text = `${d.icon} ${u.fromName} → ${u.targetName}: ${d.name}`;
    }
  }
  addLog(text, 'item');
  if (u.targetId === S.myId && u.fromId !== S.myId) toast(text);
  sfx.item();
});
socket.on('effect', (e) => {
  const g = S.game;
  if (e.type === 'ink') { splashInk(e.ms); toast('🦑 잉크 폭탄을 맞았어요!'); }
  if (e.type === 'seal') { $('#grammar-panel').classList.add('hidden'); toast('🔒 문법 봉인! 이번 제시어는 기본문법을 조회할 수 없어요'); }
  if (e.type === 'scramble' && g) { g.scrambled = e.word; renderWord(); toast('🌀 글자가 뒤섞였어요!'); }
  if (e.type === 'hint') toast(`📜 힌트: ${e.pieces.map((p) => glyphHtml(p, g && g.glyphs)).join(' · ')}`, 6000, true);
  if (e.type === 'fake') {
    toast('🎭 페이크닷! 누군가 내 기본문법에 가짜 조각을 섞었어요… (어떤 게 가짜일까?)', 4500);
    if (!$('#grammar-panel').classList.contains('hidden')) openGrammar(true);
    if (!$('#composer').classList.contains('hidden')) setupReverseComposer();
  }
  if (e.type === 'broken') {
    brokenUntil = performance.now() + e.ms;
    toast('🔧 고물이 되어라! 15초 동안 내 키보드가 고장났어요!', 3500);
    $('#answer-box').classList.add('broken');
    setTimeout(() => $('#answer-box').classList.remove('broken'), e.ms);
  }
});

socket.on('disconnect', () => {
  if (S.room) toast('서버와 연결이 끊겼어요. 다시 입장해 주세요.', 4000);
  S.room = null;
  S.musicKey = null;
  previewing = false;
  setFever(false);
  syncMusic();
  S.game = null;
  S.create = null;
  clearInterval(selectTimer);
  $('#modal-select').classList.add('hidden');
  $('#modal-end').classList.add('hidden');
  $('#create-panel').classList.add('hidden');
  resetHudForWord();
  stage?.setPlayers([], null);
  stage?.clearReels();
  if (S.screen !== 'dicts') showScreen('home');
});

showScreen('home');
