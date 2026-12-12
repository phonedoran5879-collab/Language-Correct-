/* 언어사전 배틀 - 클라이언트 */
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
document.addEventListener('pointerdown', () => { const a = ac(); if (a && a.state === 'suspended') a.resume(); });
function beep(freq, dur, type = 'sine', vol = 0.08, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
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
function toast(text, ms = 2600) {
  const d = document.createElement('div');
  d.className = 'toast';
  d.textContent = text;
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
function loadDicts() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v)) return v; } catch { /* 무시 */ }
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
if (!dicts) { dicts = [sampleDict()]; saveDicts(); }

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
  socket.emit('createRoom', { name }, (res) => {
    if (!res.ok) { $('#home-status').textContent = res.error; return; }
    S.myId = res.you;
    showScreen('lobby');
  });
};
function join() {
  const name = getName();
  if (!name) return;
  const code = $('#in-code').value.trim().toUpperCase();
  if (code.length < 5) { $('#home-status').textContent = '방 코드 5자리를 입력해 주세요.'; return; }
  socket.emit('joinRoom', { name, code }, (res) => {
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
        words: (Array.isArray(x.words) ? x.words : []).map((w) => ({ w: String(w.w || ''), m: String(w.m || ''), answers: Array.isArray(w.answers) ? w.answers.map(v => String(v)) : [] }))
      });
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
    it.innerHTML = `<b>${esc(d.name)}</b><small>${esc(dictSummary(d))}</small>`;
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
        <p class="hint">검은색으로 그린 모양을 점자 블록 문자로 변환해 기본문법에 추가해요. 작은 격자라 단순한 모양을 권장해요.</p>
        <canvas id="grammar-canvas" width="240" height="240" aria-label="기본문법 그리기"></canvas>
        <div class="row">
          <button id="btn-draw-clear" class="btn small" type="button">지우기</button>
          <input id="draw-grammar-meaning" placeholder="그림 문법의 뜻" maxlength="40">
          <button id="btn-draw-add" class="btn small primary" type="button">그림을 기본문법으로 추가</button>
        </div>
        <small id="draw-status" class="muted">검은색 펜으로 원하는 문자를 그려 주세요.</small>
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
  // 8×16 픽셀을 Braille 문자 4×4개로 압축해, 검은 모양만 기본문법 문자열로 저장
  const drawCanvas = $('#grammar-canvas');
  const drawCtx = drawCanvas.getContext('2d');
  drawCtx.fillStyle = '#fff'; drawCtx.fillRect(0, 0, drawCanvas.width, drawCanvas.height);
  drawCtx.strokeStyle = '#000'; drawCtx.lineWidth = 18; drawCtx.lineCap = 'round'; drawCtx.lineJoin = 'round';
  let drawing = false;
  const drawPoint = (e) => {
    const r = drawCanvas.getBoundingClientRect();
    return { x: (e.clientX-r.left)*drawCanvas.width/r.width, y: (e.clientY-r.top)*drawCanvas.height/r.height };
  };
  drawCanvas.onpointerdown = (e) => { drawing = true; drawCanvas.setPointerCapture(e.pointerId); const p = drawPoint(e); drawCtx.beginPath(); drawCtx.moveTo(p.x,p.y); drawCtx.lineTo(p.x+0.1,p.y+0.1); drawCtx.stroke(); };
  drawCanvas.onpointermove = (e) => { if (!drawing) return; const p = drawPoint(e); drawCtx.lineTo(p.x,p.y); drawCtx.stroke(); };
  drawCanvas.onpointerup = drawCanvas.onpointercancel = () => { drawing = false; };
  $('#btn-draw-clear').onclick = () => { drawCtx.fillStyle='#fff'; drawCtx.fillRect(0,0,240,240); $('#draw-status').textContent='그림을 지웠어요.'; };
  $('#btn-draw-add').onclick = () => {
    const imageData = drawCtx.getImageData(0, 0, 240, 240).data;
    const pixels = Array.from({length:16}, (_,y) => Array.from({length:8}, (_,x) => {
      let dark = 0;
      for (let sy=0; sy<3; sy++) for (let sx=0; sx<3; sx++) {
        const px = Math.min(239, Math.floor((x+(sx+0.5)/3)*240/8));
        const py = Math.min(239, Math.floor((y+(sy+0.5)/3)*240/16));
        if (imageData[(py*240+px)*4] < 128) dark++;
      }
      return dark >= 2;
    }));
    const bits = [[1,4],[2,5],[3,6],[7,8]];
    let encoded = '';
    for (let by=0; by<4; by++) for (let bx=0; bx<4; bx++) {
      let mask=0;
      for (let ry=0; ry<4; ry++) for (let cx=0; cx<2; cx++) if (pixels[by*4+ry][bx*2+cx]) mask |= 1 << (bits[ry][cx]-1);
      encoded += String.fromCodePoint(0x2800 + mask);
    }
    if (encoded.replace(/\u2800/g,'').length === 0) { $('#draw-status').textContent='먼저 검은색으로 모양을 그려 주세요.'; return; }
    if (grammarStrs().includes(encoded)) { $('#draw-status').textContent='같은 그림 문법이 이미 있어요.'; return; }
    draft.grammar.push({s:encoded,m:$('#draw-grammar-meaning').value.trim()});
    renderGrammarRows();
    $('#draw-status').textContent='그림 문법을 기본문법에 추가했어요.';
  };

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
    c.innerHTML = `${esc(g.s.trim())}<small>${esc(g.m)}</small>`;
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
    const s = document.createElement('input');
    s.placeholder = '문자열 (예: 라)';
    s.maxLength = L.MAX_GRAMMAR_LEN;
    s.value = g.s;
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
  if (!w) return { cls: '', text: '' };
  const len = L.chars(w).length;
  if (len > L.MAX_WORD_LEN) return { cls: 'bad', text: `✗ ${len}/${L.MAX_WORD_LEN}자 — 너무 길어요` };
  const seg = L.segment(w.replace(/\s+/g, ''), grammarStrs());
  if (!seg) return { cls: 'bad', text: `✗ 기본문법만으로 만들 수 없어요 (${len}/${L.MAX_WORD_LEN}자)` };
  const map = new Map(draft.grammar.map((g) => [g.s.trim(), g.m]));
  return { cls: 'ok', text: `✓ ${seg.map((p) => `${p}(${map.get(p) || '?'})`).join(' + ')} · ${len}/${L.MAX_WORD_LEN}자` };
}

function refreshWordInfos() {
  $('#w-rows').querySelectorAll('.w-row').forEach((row, i) => {
    const info = row.querySelector('.w-info');
    const r = wordInfo(draft.words[i] ? draft.words[i].w : '');
    info.className = 'w-info ' + r.cls;
    info.textContent = r.text;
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
    wi.oninput = () => { w.w = wi.value; const r = wordInfo(w.w); info.className = 'w-info ' + r.cls; info.textContent = r.text; updateCounts(); };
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
  const data = { name: draft.name, grammar: draft.grammar, words: draft.words };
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
$('#btn-leave').onclick = () => { socket.emit('leaveRoom'); S.room = null; stage?.setPlayers([], null); showScreen('home'); };
$('#btn-lobby-dicts').onclick = () => { showScreen('dicts'); renderDictList(); };
$('#btn-start').onclick =() => socket.emit('startGame', (res) => { if (!res.ok) $('#lobby-status').textContent = res.error; });
document.querySelectorAll('#lobby-options [data-opt]').forEach((el) => {
  el.addEventListener('change', () => {
    const key = el.dataset.opt;
    const val = el.type === 'checkbox' ? el.checked : Number(el.value);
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
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span>${esc(p.name)}</span>${p.id === r.hostId ? ' 👑' : ''}${p.id === S.myId ? ' <span class="muted">(나)</span>' : ''}`;
    ul.appendChild(li);
  }
  document.querySelectorAll('#lobby-options [data-opt]').forEach((el) => {
    const v = r.options[el.dataset.opt];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (document.activeElement !== el) el.value = v;
    el.disabled = !isHost;
  });
  $('#opt-host-note').textContent = isHost ? '' : '(방장만 바꿀 수 있어요)';
  const btn = $('#btn-start');
  btn.disabled = !isHost;
  btn.textContent = isHost ? '게임 시작' : '방장이 시작하기를 기다리는 중…';
}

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
  const payload = dicts.filter((d) => chosen.has(d.id)).map((d) => ({ name: d.name, grammar: d.grammar, words: d.words }));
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
function renderScoreboard() {
  const r = S.room;
  const ul = $('#scoreboard');
  if (!r) return;
  ul.innerHTML = '';
  const g = S.game;
  r.players.forEach((p) => {
    const li = document.createElement('li');
    if (g && g.turnId === p.id) li.classList.add('turn');
    if (g && g.failed.has(p.id)) li.classList.add('failed');
    const badges = [p.shield ? '🛡️' : '', p.double ? '✨' : '', r.options.itemMode && p.itemCount ? `🎒${p.itemCount}` : ''].join('');
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}${p.id === S.myId ? ' (나)' : ''}${p.id === r.hostId ? ' 👑' : ''}</span><span class="badges">${badges}</span><span class="sc">${p.score}</span>`;
    ul.appendChild(li);
  });
}

function renderWord() {
  const g = S.game;
  const el = $('#hud-word');
  if (!g || !g.word) { el.textContent = ''; return; }
  const n = Array.from(g.word).length;
  el.style.fontSize = n <= 8 ? '' : n <= 16 ? 'clamp(22px, 3vw, 38px)' : 'clamp(16px, 2.1vw, 26px)';
  if (g.scrambled) { el.textContent = g.scrambled; el.classList.add('scrambled'); return; }
  el.classList.remove('scrambled');
  el.textContent = g.revealed.map((c) => c || '□').join('');
}

function setAnswerEnabled(on) {
  const box = $('#answer-box');
  const inp = $('#in-answer');
  box.classList.toggle('active', on);
  box.classList.toggle('disabled', !on);
  inp.disabled = !on;
  box.querySelector('button').disabled = !on;
  if (on) { inp.value = ''; setTimeout(() => inp.focus(), 30); }
}

$('#answer-box').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#in-answer').value.trim();
  if (!v) return;
  socket.emit('answer', v);
});

$('#in-chat').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const v = e.target.value.trim();
    if (v) socket.emit('chat', v);
    e.target.value = '';
  }
});

// 기본문법 조회
$('#btn-grammar').onclick = () => {
  const panel = $('#grammar-panel');
  if (!panel.classList.contains('hidden')) { panel.classList.add('hidden'); return; }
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
      d.innerHTML = `<b>${esc(g.s)}</b><span>${esc(g.m)}</span>`;
      body.appendChild(d);
    }
  });
};
$('#gp-close').onclick = () => $('#grammar-panel').classList.add('hidden');

// 아이템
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
  if (g && g.turnId) {
    const rem = Math.max(0, g.endLocal - performance.now());
    fill.style.width = Math.min(100, (rem / g.limitMs) * 100) + '%';
    fill.classList.toggle('low', rem < 3000);
    txt.textContent = `${(rem / 1000).toFixed(1)}초`;
    const sec = Math.ceil(rem / 1000);
    if (g.turnId === S.myId && sec <= 3 && sec > 0 && sec !== lastSec) sfx.count();
    lastSec = sec;
  } else {
    txt.textContent = '';
    fill.style.width = '0%';
  }
  requestAnimationFrame(timerLoop);
}
requestAnimationFrame(timerLoop);

let resultTimer = null;
function showResult(html, fail) {
  const card = $('#result-card');
  card.className = 'result-card' + (fail ? ' fail' : '');
  card.innerHTML = html;
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => card.classList.add('hidden'), 4200);
}
function piecesHtml(pieces) {
  return `<div class="rc-pieces">${pieces.map((p) => `<span><b>${esc(p.s)}</b> ${esc(p.m)}</span>`).join('<span>+</span>')}</div>`;
}

// ================= 서버 이벤트 =================
socket.on('roomState', (st) => {
  S.room = st;
  stage?.setPlayers(st.players, S.myId);
  if (st.state === 'lobby' && S.screen === 'game') { S.game = null; showScreen('lobby'); }
  if ((st.state === 'playing' || st.state === 'select') && S.screen === 'lobby') showScreen('game');
  renderLobby();
  renderScoreboard();
  $('#items-box').classList.toggle('hidden', !st.options.itemMode || st.state === 'lobby');
});

socket.on('log', ({ text, kind }) => addLog(text, kind));
socket.on('chat', ({ name, text }) => addLog(`💬 ${name}: ${text}`, 'chat'));

socket.on('selectPhase', (info) => {
  showScreen('game');
  $('#hud-round').textContent = '언어사전 고르는 중…';
  $('#hud-dict').textContent = '';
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

socket.on('gameStart', ({ dicts: list, total, limit }) => {
  clearInterval(selectTimer);
  $('#modal-select').classList.add('hidden');
  showScreen('game');
  $('#log').innerHTML = '';
  S.game = { total, limit, limitMs: limit * 1000, endLocal: 0, turnId: null, failed: new Set(), word: '', revealed: [], scrambled: null, ownerId: null };
  addLog(`📚 참가 사전: ${list.map((d) => `${d.name}(${d.ownerName})`).join(', ')}`, 'good');
  $('#hud-round').textContent = `제시어 0/${total}`;
  $('#hud-turn').textContent = '곧 시작해요!';
  renderItems();
});

socket.on('wordReveal', (w) => {
  const g = S.game;
  if (!g) return;
  g.word = w.word;
  g.revealed = Array.from(w.word).map(() => '');
  g.scrambled = null;
  g.failed = new Set();
  g.turnId = null;
  g.ownerId = w.ownerId;
  $('#grammar-panel').classList.add('hidden');
  $('#result-card').classList.add('hidden');
  $('#hud-round').textContent = `제시어 ${w.index}/${w.total}`;
  $('#hud-dict').textContent = `📕 ${w.dictName} · 만든 사람 ${w.ownerName}`;
  const tb = $('#hud-turn');
  tb.className = 'turn-banner';
  tb.textContent = '🎰 제시어 추첨 중…';
  setAnswerEnabled(false);
  renderWord();
  renderScoreboard();
  stage?.setTurn(null);
  stage?.setGlyphs(w.chars);
  if (stage) {
    stage.spinWord(w.word, w.chars, w.per, (i, ch) => { g.revealed[i] = ch; renderWord(); sfx.tick(); });
  } else {
    Array.from(w.word).forEach((ch, i) => setTimeout(() => { g.revealed[i] = ch; renderWord(); }, 900 + i * w.per));
  }
});

socket.on('turn', ({ playerId, limit, remainingMs }) => {
  const g = S.game;
  if (!g) return;
  g.turnId = playerId;
  g.limit = limit;
  g.limitMs = limit * 1000;
  g.endLocal = performance.now() + remainingMs;
  g.revealed = Array.from(g.word);
  renderWord();
  stage?.setTurn(playerId);
  const tb = $('#hud-turn');
  if (playerId === S.myId) {
    tb.className = 'turn-banner me';
    tb.textContent = `🎯 내 차례! 뜻을 적어 주세요 (${limit}초)`;
    setAnswerEnabled(true);
    sfx.myturn();
  } else {
    tb.className = 'turn-banner';
    const own = g.ownerId === S.myId && S.room.options.skipOwn ? ' · 내 사전 단어라 이번엔 구경!' : '';
    tb.textContent = `⏳ ${nameOf(playerId)} 님의 차례${own}`;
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
  g.failed.add(playerId);
  g.turnId = null;
  addLog(`⌛ ${nameOf(playerId)} 시간 초과!`, 'bad');
  stage?.shake(playerId);
  stage?.setTurn(null);
  if (playerId === S.myId) setAnswerEnabled(false);
  sfx.timeout();
  renderScoreboard();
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

socket.on('wordResult', (r) => {
  const g = S.game;
  if (!g) return;
  g.turnId = null;
  g.scrambled = null;
  g.revealed = Array.from(g.word);
  renderWord();
  setAnswerEnabled(false);
  stage?.setTurn(null);
  const tb = $('#hud-turn');
  tb.className = 'turn-banner';
  if (r.success) {
    const p = playerById(r.playerId);
    tb.textContent = `🎉 ${r.playerName} 정답!`;
    showResult(`<h2>🎉 ${esc(r.playerName)} 정답! +${r.points}${r.doubled ? ' (2배!)' : ''}</h2>
      <div class="muted">적은 답: “${esc(r.answer)}”</div>
      <div class="rc-word">${esc(r.word)}</div>
      <div class="rc-meaning">${esc(r.meaning)}</div>${piecesHtml(r.pieces)}`, false);
    addLog(`🎉 ${r.playerName} 정답! “${r.answer}” → +${r.points}`, 'good');
    stage?.burst(p ? [p.color, '#ffd34d', '#ffffff'] : null);
    stage?.jump(r.playerId);
    sfx.correct();
  } else {
    tb.textContent = '😵 아무도 못 맞췄어요';
    showResult(`<h2>😵 아무도 못 맞췄어요</h2>
      <div class="rc-word">${esc(r.word)}</div>
      <div class="rc-meaning">${esc(r.meaning)}</div>${piecesHtml(r.pieces)}`, true);
    addLog(`😵 정답은 “${r.meaning}”`, 'warn');
    sfx.timeout();
  }
  renderScoreboard();
});

socket.on('gameEnd', ({ ranking }) => {
  if (S.game) S.game.turnId = null;
  setAnswerEnabled(false);
  stage?.setTurn(null);
  const ol = $('#end-ranking');
  ol.innerHTML = '';
  ranking.forEach((p, i) => {
    const li = document.createElement('li');
    const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}`;
    li.innerHTML = `<span class="rk">${medal}</span><span class="dot" style="background:${p.color}"></span><span class="nm">${esc(p.name)}</span><span class="sc">${p.score}점</span>`;
    ol.appendChild(li);
  });
  const isHost = S.room && S.room.hostId === S.myId;
  $('#btn-end-lobby').classList.toggle('hidden', !isHost);
  $('#end-note').textContent = isHost ? '' : '방장이 대기실로 돌아가면 함께 이동해요.';
  $('#modal-end').classList.remove('hidden');
  stage?.burst(null);
  sfx.end();
});
$('#btn-end-lobby').onclick = () => socket.emit('backToLobby');
$('#btn-end-leave').onclick = () => {
  $('#modal-end').classList.add('hidden');
  socket.emit('leaveRoom');
  S.room = null;
  S.game = null;
  stage?.setPlayers([], null);
  stage?.clearReels();
  showScreen('home');
};
socket.on('backToLobby', () => {
  $('#modal-end').classList.add('hidden');
  S.game = null;
  stage?.clearReels();
  showScreen('lobby');
  $('#lobby-status').textContent = '';
});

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
      case 'shield': case 'double': case 'hint': text = `${d.icon} ${u.fromName} 님이 ${d.name}을(를) 썼어요.`; break;
      default: text = `${d.icon} ${u.fromName} → ${u.targetName}: ${d.name}!`;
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
  if (e.type === 'hint') toast(`📜 힌트: ${e.pieces.join(' · ')}`, 6000);
});

socket.on('disconnect', () => {
  if (S.room) toast('서버와 연결이 끊겼어요. 다시 입장해 주세요.', 4000);
  S.room = null;
  S.game = null;
  clearInterval(selectTimer);
  $('#modal-select').classList.add('hidden');
  $('#modal-end').classList.add('hidden');
  stage?.setPlayers([], null);
  stage?.clearReels();
  if (S.screen !== 'dicts') showScreen('home');
});

showScreen('home');
