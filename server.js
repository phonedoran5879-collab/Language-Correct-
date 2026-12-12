/* 언어사전 배틀 - 게임 서버 (Render Web Service용) */
const path = require('path');
const http = require('http');
const express = require('express');
const crypto = require('crypto');
const { Server } = require('socket.io');
const L = require('./public/shared.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 3e6 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));

// ---------- 방장 배경음악 (mp3 / mp4 업로드) ----------
const MAX_MUSIC_BYTES = 15 * 1024 * 1024;
function detectMusic(buf) {
  if (buf.length < 12) return null;
  if (buf.slice(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';           // mp4 / m4a
  if (buf.slice(0, 3).toString('latin1') === 'ID3') return 'audio/mpeg';            // mp3 (태그 있음)
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg';             // mp3 (태그 없음)
  return null;
}
app.post('/api/music/:code', express.raw({ type: () => true, limit: MAX_MUSIC_BYTES }), (req, res) => {
  const room = rooms.get(String(req.params.code || '').toUpperCase());
  if (!room) return res.status(404).json({ ok: false, error: '방이 없어요.' });
  if (!req.get('x-host-key') || req.get('x-host-key') !== room.hostKey) return res.status(403).json({ ok: false, error: '방장만 음악을 바꿀 수 있어요.' });
  if (room.state !== 'lobby') return res.status(409).json({ ok: false, error: '게임 중에는 음악을 바꿀 수 없어요.' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ ok: false, error: '파일이 비어 있어요.' });
  const mime = detectMusic(buf);
  if (!mime) return res.status(415).json({ ok: false, error: 'mp3 또는 mp4 파일만 올릴 수 있어요.' });
  let name = 'music';
  try { name = decodeURIComponent(req.get('x-file-name') || 'music'); } catch { /* 무시 */ }
  room.music = { kind: 'file', name: name.slice(0, 80), mime, buf, ver: Date.now().toString(36) };
  broadcast(room);
  res.json({ ok: true });
});
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: '파일이 너무 커요. (최대 15MB)' });
  next(err);
});
app.get('/music/:code/:ver', (req, res) => {
  const room = rooms.get(String(req.params.code || '').toUpperCase());
  const m = room && room.music;
  if (!m || m.kind !== 'file' || m.ver !== req.params.ver) return res.status(404).end();
  const total = m.buf.length;
  res.set({ 'Content-Type': m.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.get('range') || '');
  if (range) {
    let start = range[1] === '' ? total - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : total - 1;
    start = Math.max(0, start);
    end = Math.min(total - 1, end);
    if (start > end) return res.status(416).set('Content-Range', `bytes */${total}`).end();
    res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': end - start + 1 });
    return res.end(m.buf.subarray(start, end + 1));
  }
  res.set('Content-Length', total).end(m.buf);
});
const MAX_PLAYERS = 8;
const SELECT_SECONDS = 45;
const RESULT_MS = 4500;
const COLORS = ['#ff5d5d', '#ffb547', '#ffe15d', '#5dd879', '#4cc9f0', '#6d7bff', '#b15dff', '#ff7ac8'];
const ITEM_KEYS = Object.keys(L.ITEMS);

const DEFAULT_OPTIONS = {
  dictCount: 1,     // 언어사전 선택 수
  itemMode: false,  // 아이템전
  extended: false,  // 기본문법 60개 사전 허용
  baseTime: 20,     // 시작 제한 시간(초)
  timeStep: 1,      // 한 바퀴마다 줄어드는 시간(초)
  minTime: 5,       // 최소 제한 시간(초)
  wordCount: 10,    // 한 판의 제시어 수
  skipOwn: true,    // 자기 사전 단어가 나오면 자기 턴은 건너뜀
  musicVolume: 70   // 방장이 정한 배경음악 볼륨 (0~100)
};

/** @type {Map<string, any>} */
const rooms = new Map();

// ---------- 유틸 ----------
function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(code));
  return code;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function cleanName(n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 12); }
function sanitizeOptions(o) {
  const c = (v, min, max, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; };
  return {
    dictCount: c(o.dictCount, 1, 5, 1),
    itemMode: !!o.itemMode,
    extended: !!o.extended,
    baseTime: c(o.baseTime, 5, 60, 20),
    timeStep: c(o.timeStep, 0, 5, 1),
    minTime: c(o.minTime, 3, 30, 5),
    wordCount: c(o.wordCount, 1, 50, 10),
    skipOwn: o.skipOwn !== false,
    musicVolume: c(o.musicVolume, 0, 100, 70)
  };
}
const mod = (i, n) => ((i % n) + n) % n;

function musicInfo(room) {
  const m = room.music;
  if (!m) return { kind: 'default' };
  if (m.kind === 'file') return { kind: 'file', name: m.name, url: `/music/${room.code}/${m.ver}`, size: m.buf.length };
  return { kind: 'youtube', name: m.name, videoId: m.videoId };
}

function publicState(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    options: room.options,
    music: musicInfo(room),
    players: room.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, score: p.score,
      itemCount: p.items.length, shield: p.shield, double: p.double,
      submitted: room.selections ? room.selections.has(p.id) : false
    }))
  };
}
const broadcast = (room) => io.to(room.code).emit('roomState', publicState(room));
const sendItems = (p) => io.to(p.id).emit('myItems', p.items);
const log = (room, text, kind = 'info') => io.to(room.code).emit('log', { text, kind });

function schedule(room, ms, fn) {
  clearTimeout(room.timer);
  room.timer = setTimeout(() => { room.timer = null; if (rooms.get(room.code) === room) fn(); }, Math.max(0, ms));
}

function giveItem(room, p) {
  if (p.items.length >= 3) return;
  const id = ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
  p.items.push(id);
  sendItems(p);
  io.to(p.id).emit('gotItem', { item: id });
}

function piecesWithMeaning(room) {
  const g = room.game;
  const d = g.dicts[g.current.di];
  const map = new Map(d.grammar.map((x) => [x.s, x.m]));
  return g.current.pieces.map((s) => ({ s, m: map.get(s) || '' }));
}

// ---------- 게임 흐름 ----------
function startSelection(room) {
  room.state = 'select';
  room.selections = new Map();
  room.game = null;
  for (const p of room.players) { p.score = 0; p.items = []; p.shield = false; p.double = false; sendItems(p); }
  const limit = room.options.extended ? L.LIMIT_EXTENDED : L.LIMIT_NORMAL;
  io.to(room.code).emit('selectPhase', { count: room.options.dictCount, limit, seconds: SELECT_SECONDS });
  broadcast(room);
  schedule(room, SELECT_SECONDS * 1000 + 1500, () => finishSelection(room));
}

function finishSelection(room) {
  if (room.state !== 'select') return;
  const dicts = [];
  for (const p of room.players) {
    for (const d of room.selections.get(p.id) || []) dicts.push({ ...d, ownerId: p.id, ownerName: p.name });
  }
  const deck = [];
  dicts.forEach((d, di) => d.words.forEach((_w, wi) => deck.push([di, wi])));
  if (!deck.length) {
    room.state = 'lobby';
    room.selections = null;
    log(room, '선택된 언어사전이 없어 게임을 시작할 수 없어요.', 'error');
    io.to(room.code).emit('selectCancelled');
    broadcast(room);
    return;
  }
  shuffle(deck);
  room.state = 'playing';
  room.game = {
    dicts, deck, deckPos: 0,
    wordIndex: 0, total: room.options.wordCount,
    current: null, phase: 'intro',
    turnId: null, turnPos: 0, startPos: 0, dir: 1,
    turnsTaken: 0, limit: room.options.baseTime, turnEndsAt: 0,
    failed: new Set(), sealed: new Set()
  };
  io.to(room.code).emit('gameStart', {
    dicts: dicts.map((d) => ({ name: d.name, ownerName: d.ownerName, words: d.words.length, grammar: d.grammar.length })),
    total: room.game.total,
    limit: room.game.limit
  });
  log(room, `게임 시작! 사전 ${dicts.length}개, 단어 ${deck.length}개가 섞였어요.`, 'good');
  broadcast(room);
  schedule(room, 2000, () => nextWord(room));
}

function nextWord(room) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;
  if (g.wordIndex >= g.total) return endGame(room);
  if (g.deckPos >= g.deck.length) { shuffle(g.deck); g.deckPos = 0; }
  const [di, wi] = g.deck[g.deckPos++];
  const d = g.dicts[di];
  const w = d.words[wi];
  g.current = { di, w: w.w, m: w.m, answers: w.answers || [], pieces: w.pieces, ownerId: d.ownerId };
  g.failed = new Set();
  g.sealed = new Set();
  g.phase = 'reveal';
  g.turnId = null;

  const len = L.chars(w.w).length;
  const per = len > 20 ? 110 : len > 10 ? 170 : 260;
  const revealMs = 900 + len * per + 500;
  const reelChars = [...new Set(L.chars(d.grammar.map((x) => x.s).join('')))];
  io.to(room.code).emit('wordReveal', {
    index: g.wordIndex + 1, total: g.total, word: w.w, chars: reelChars,
    dictName: d.name, ownerName: d.ownerName, ownerId: d.ownerId, per, revealMs,
    glyphs: d.glyphs || {}
  });
  if (room.options.itemMode) for (const p of room.players) if (Math.random() < 0.35) giveItem(room, p);
  broadcast(room);
  schedule(room, revealMs + 200, () => startTurn(room, g.startPos));
}

function eligiblePlayers(room) {
  const g = room.game;
  let base = room.players.filter((p) => !(room.options.skipOwn && p.id === g.current.ownerId));
  if (!base.length) base = room.players.slice(); // 혼자 하는 경우 등
  return base.filter((p) => !g.failed.has(p.id));
}

function startTurn(room, pos) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;
  const n = room.players.length;
  if (!n) return;
  const el = new Set(eligiblePlayers(room).map((p) => p.id));
  if (!el.size) return wordFail(room);
  let chosen = -1;
  for (let k = 0; k < n; k++) {
    const i = mod(pos + k * g.dir, n);
    if (el.has(room.players[i].id)) { chosen = i; break; }
  }
  if (chosen < 0) return wordFail(room);
  const p = room.players[chosen];

  // 턴이 한 바퀴 돌 때마다 제한 시간 감소
  if (g.turnsTaken > 0 && g.turnsTaken % n === 0) {
    const nl = Math.max(room.options.minTime, g.limit - room.options.timeStep);
    if (nl !== g.limit) {
      g.limit = nl;
      io.to(room.code).emit('timeShrink', { limit: nl });
      log(room, `⏬ 한 바퀴가 돌아서 제한 시간이 ${nl}초로 줄었어요!`, 'warn');
    }
  }
  g.turnsTaken++;
  g.turnPos = chosen;
  g.turnId = p.id;
  g.phase = 'turn';
  g.turnEndsAt = Date.now() + g.limit * 1000;
  io.to(room.code).emit('turn', { playerId: p.id, limit: g.limit, remainingMs: g.limit * 1000, dir: g.dir });
  schedule(room, g.limit * 1000, () => turnTimeout(room));
}

function turnTimeout(room) {
  const g = room.game;
  if (!g || g.phase !== 'turn') return;
  g.failed.add(g.turnId);
  io.to(room.code).emit('turnTimeout', { playerId: g.turnId });
  g.turnId = null;
  g.phase = 'between';
  const next = g.turnPos + g.dir;
  schedule(room, 800, () => startTurn(room, next));
}

function wordFail(room) {
  const g = room.game;
  g.phase = 'result';
  g.turnId = null;
  g.wordIndex++;
  g.startPos = g.turnPos + g.dir;
  io.to(room.code).emit('wordResult', {
    success: false, word: g.current.w, meaning: g.current.m, pieces: piecesWithMeaning(room),
    glyphs: g.dicts[g.current.di].glyphs || {}
  });
  broadcast(room);
  schedule(room, RESULT_MS, () => nextWord(room));
}

function endGame(room) {
  clearTimeout(room.timer);
  room.state = 'ended';
  const ranking = [...room.players].sort((a, b) => b.score - a.score)
    .map((p) => ({ id: p.id, name: p.name, score: p.score, color: p.color }));
  io.to(room.code).emit('gameEnd', { ranking });
  broadcast(room);
}

function rescheduleTurnTimer(room) {
  const g = room.game;
  const remaining = g.turnEndsAt - Date.now();
  io.to(room.code).emit('timerUpdate', { remainingMs: remaining });
  schedule(room, remaining, () => turnTimeout(room));
}

// ---------- 접속 처리 ----------
function addPlayer(room, socket, name) {
  const used = new Set(room.players.map((p) => p.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
  const p = { id: socket.id, name, color, score: 0, items: [], shield: false, double: false, lastAnswerAt: 0, lastChatAt: 0 };
  room.players.push(p);
  socket.join(room.code);
  socket.data.room = room.code;
  return p;
}

function leave(socket) {
  const code = socket.data.room;
  if (!code) return;
  socket.data.room = null;
  socket.leave(code);
  const room = rooms.get(code);
  if (!room) return;
  const idx = room.players.findIndex((p) => p.id === socket.id);
  if (idx < 0) return;
  const [p] = room.players.splice(idx, 1);
  if (!room.players.length) { clearTimeout(room.timer); rooms.delete(code); return; }
  log(room, `${p.name} 님이 나갔어요.`);
  if (room.hostId === p.id) {
    room.hostId = room.players[0].id;
    io.to(room.hostId).emit('hostKey', room.hostKey);
    log(room, `👑 ${room.players[0].name} 님이 새 방장이 됐어요.`);
  }
  if (room.state === 'select') {
    room.selections.delete(p.id);
    broadcast(room);
    if (room.players.every((x) => room.selections.has(x.id))) finishSelection(room);
    return;
  }
  if (room.state === 'playing' && room.game) {
    const g = room.game;
    const wasTurn = g.turnId === p.id && g.phase === 'turn';
    if (idx < g.turnPos) g.turnPos--;
    if (idx < g.startPos) g.startPos--;
    if (wasTurn) {
      g.turnId = null;
      g.phase = 'between';
      const next = g.dir === 1 ? idx : idx - 1;
      schedule(room, 600, () => startTurn(room, next));
    }
  }
  broadcast(room);
}

io.on('connection', (socket) => {
  socket.data.room = null;
  const roomOf = () => rooms.get(socket.data.room);
  const me = (room) => room && room.players.find((p) => p.id === socket.id);
  const reply = (cb, v) => { if (typeof cb === 'function') cb(v); };

  socket.on('createRoom', ({ name } = {}, cb) => {
    name = cleanName(name);
    if (!name) return reply(cb, { ok: false, error: '닉네임을 입력해 주세요.' });
    leave(socket);
    const room = {
      code: makeCode(), hostId: socket.id, hostKey: crypto.randomBytes(18).toString('hex'), music: null,
      players: [], options: { ...DEFAULT_OPTIONS },
      state: 'lobby', selections: null, game: null, timer: null
    };
    rooms.set(room.code, room);
    addPlayer(room, socket, name);
    reply(cb, { ok: true, code: room.code, you: socket.id, hostKey: room.hostKey });
    broadcast(room);
  });

  socket.on('joinRoom', ({ name, code } = {}, cb) => {
    name = cleanName(name);
    code = String(code || '').trim().toUpperCase();
    if (!name) return reply(cb, { ok: false, error: '닉네임을 입력해 주세요.' });
    const room = rooms.get(code);
    if (!room) return reply(cb, { ok: false, error: '그런 방 코드가 없어요.' });
    if (room.state !== 'lobby') return reply(cb, { ok: false, error: '이미 게임이 진행 중이에요.' });
    if (room.players.length >= MAX_PLAYERS) return reply(cb, { ok: false, error: '방이 꽉 찼어요. (최대 8명)' });
    if (room.players.some((p) => p.name === name)) return reply(cb, { ok: false, error: '같은 닉네임이 이미 있어요.' });
    leave(socket);
    addPlayer(room, socket, name);
    reply(cb, { ok: true, code: room.code, you: socket.id });
    log(room, `${name} 님이 들어왔어요.`);
    broadcast(room);
  });

  socket.on('leaveRoom', () => leave(socket));

  socket.on('setMusicYoutube', ({ url, videoId } = {}, cb) => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id) return reply(cb, { ok: false, error: '방장만 음악을 바꿀 수 있어요.' });
    if (room.state !== 'lobby') return reply(cb, { ok: false, error: '게임 중에는 음악을 바꿀 수 없어요.' });
    const id = String(videoId || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return reply(cb, { ok: false, error: '유튜브 링크를 확인해 주세요.' });
    room.music = { kind: 'youtube', videoId: id, name: String(url || id).slice(0, 120) };
    broadcast(room);
    reply(cb, { ok: true });
  });

  socket.on('clearMusic', (cb) => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return reply(cb, { ok: false });
    room.music = null;
    broadcast(room);
    reply(cb, { ok: true });
  });

  socket.on('setOptions', (o = {}) => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    room.options = sanitizeOptions({ ...room.options, ...o });
    broadcast(room);
  });

  socket.on('startGame', (cb) => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id) return reply(cb, { ok: false, error: '방장만 시작할 수 있어요.' });
    if (room.state !== 'lobby') return reply(cb, { ok: false, error: '대기실에서만 시작할 수 있어요.' });
    reply(cb, { ok: true });
    startSelection(room);
  });

  socket.on('submitDicts', (dicts, cb) => {
    const room = roomOf();
    if (!room || room.state !== 'select') return reply(cb, { ok: false, error: '지금은 사전을 고를 수 없어요.' });
    if (!Array.isArray(dicts)) dicts = [];
    const limit = room.options.extended ? L.LIMIT_EXTENDED : L.LIMIT_NORMAL;
    const accepted = [];
    const errors = [];
    for (const raw of dicts.slice(0, room.options.dictCount)) {
      const r = L.cleanDictionary(raw, limit);
      if (r.usable) accepted.push(r.dict);
      else errors.push(`${r.dict.name || '이름 없는 사전'}: ${r.errors[0]}`);
    }
    room.selections.set(socket.id, accepted);
    reply(cb, { ok: true, accepted: accepted.length, errors });
    broadcast(room);
    if (room.players.every((p) => room.selections.has(p.id))) finishSelection(room);
  });

  socket.on('answer', (text) => {
    const room = roomOf();
    const g = room && room.game;
    if (!room || room.state !== 'playing' || !g || g.phase !== 'turn' || g.turnId !== socket.id) return;
    const p = me(room);
    text = String(text || '').trim().slice(0, 200);
    const now = Date.now();
    if (!text || now - p.lastAnswerAt < 350) return;
    p.lastAnswerAt = now;
    const verdict = L.judgeDetail(text, [g.current.m, ...(g.current.answers || [])]);
    if (verdict.ok) {
      const remain = Math.max(0, g.turnEndsAt - now);
      // 맞힌 글자 수가 많을수록 점수가 더 크게 늘어남 + 남은 시간 보너스
      const letterPts = L.letterPoints(verdict.len);
      const timePts = Math.ceil(remain / 1000);
      let points = letterPts + timePts;
      const doubled = p.double;
      if (p.double) { points *= 2; p.double = false; }
      p.score += points;
      g.phase = 'result';
      g.turnId = null;
      g.wordIndex++;
      g.startPos = g.turnPos + g.dir;
      io.to(room.code).emit('wordResult', {
        success: true, playerId: p.id, playerName: p.name, answer: text, points, doubled,
        matchLen: verdict.len, letterPts, timePts,
        word: g.current.w, meaning: g.current.m, pieces: piecesWithMeaning(room),
        glyphs: g.dicts[g.current.di].glyphs || {}
      });
      if (room.options.itemMode) giveItem(room, p);
      broadcast(room);
      schedule(room, RESULT_MS, () => nextWord(room));
    } else {
      io.to(room.code).emit('wrongAnswer', { playerId: p.id, text });
    }
  });

  socket.on('getGrammar', (cb) => {
    const room = roomOf();
    const g = room && room.game;
    if (!room || room.state !== 'playing' || !g || !g.current) return reply(cb, { ok: false, error: '지금은 조회할 수 없어요.' });
    if (g.sealed.has(socket.id)) return reply(cb, { ok: false, error: '🔒 문법 봉인 상태라 이번 제시어는 조회할 수 없어요!' });
    const d = g.dicts[g.current.di];
    reply(cb, { ok: true, dictName: d.name, grammar: d.grammar, glyphs: d.glyphs || {} });
  });

  socket.on('useItem', ({ index, targetId } = {}, cb) => {
    const room = roomOf();
    const g = room && room.game;
    if (!room || !room.options.itemMode || room.state !== 'playing' || !g) return reply(cb, { ok: false, error: '지금은 아이템을 쓸 수 없어요.' });
    const p = me(room);
    const id = p.items[index];
    const def = L.ITEMS[id];
    if (!def) return reply(cb, { ok: false, error: '아이템이 없어요.' });
    if (!g.current) return reply(cb, { ok: false, error: '제시어가 나온 뒤에 쓸 수 있어요.' });

    let target = null;
    if (def.target === 'other') {
      target = room.players.find((x) => x.id === targetId);
      if (!target || target.id === p.id) return reply(cb, { ok: false, error: '대상을 골라 주세요.' });
    } else if (def.target === 'turn') {
      if (g.phase !== 'turn' || !g.turnId || g.turnId === p.id) return reply(cb, { ok: false, error: '다른 사람의 차례에만 쓸 수 있어요.' });
      target = room.players.find((x) => x.id === g.turnId);
    } else if (def.target === 'self') {
      target = p;
    }
    if (id === 'extend' && (g.phase !== 'turn' || g.turnId !== p.id)) return reply(cb, { ok: false, error: '내 차례에만 쓸 수 있어요.' });

    p.items.splice(index, 1);
    sendItems(p);
    const base = { fromId: p.id, fromName: p.name, item: id, targetId: target ? target.id : null, targetName: target ? target.name : null };

    if (def.harm && target && target.shield) {
      target.shield = false;
      io.to(room.code).emit('itemUsed', { ...base, blocked: true });
      broadcast(room);
      return reply(cb, { ok: true });
    }

    switch (id) {
      case 'cut':
        g.turnEndsAt = Math.max(Date.now() + 1500, g.turnEndsAt - 5000);
        rescheduleTurnTimer(room);
        break;
      case 'extend':
        g.turnEndsAt += 5000;
        rescheduleTurnTimer(room);
        break;
      case 'ink':
        io.to(target.id).emit('effect', { type: 'ink', ms: 7000 });
        break;
      case 'seal':
        g.sealed.add(target.id);
        io.to(target.id).emit('effect', { type: 'seal' });
        break;
      case 'scramble': {
        const cs = L.chars(g.current.w);
        let s = shuffle(cs.slice()).join('');
        if (cs.length > 1) for (let t = 0; t < 5 && s === g.current.w; t++) s = shuffle(cs.slice()).join('');
        io.to(target.id).emit('effect', { type: 'scramble', word: s });
        break;
      }
      case 'steal': {
        const amt = Math.min(5, target.score);
        target.score -= amt;
        p.score += amt;
        base.amount = amt;
        break;
      }
      case 'reverse':
        g.dir *= -1;
        base.dir = g.dir;
        break;
      case 'shield': p.shield = true; break;
      case 'double': p.double = true; break;
      case 'hint':
        io.to(p.id).emit('effect', { type: 'hint', pieces: g.current.pieces });
        break;
    }
    io.to(room.code).emit('itemUsed', { ...base, blocked: false });
    broadcast(room);
    reply(cb, { ok: true });
  });

  socket.on('chat', (text) => {
    const room = roomOf();
    const p = me(room);
    if (!p) return;
    text = String(text || '').trim().slice(0, 120);
    const now = Date.now();
    if (!text || now - p.lastChatAt < 500) return;
    p.lastChatAt = now;
    io.to(room.code).emit('chat', { name: p.name, color: p.color, text });
  });

  socket.on('backToLobby', () => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id || room.state !== 'ended') return;
    room.state = 'lobby';
    room.game = null;
    room.selections = null;
    for (const p of room.players) { p.score = 0; p.items = []; p.shield = false; p.double = false; sendItems(p); }
    io.to(room.code).emit('backToLobby');
    broadcast(room);
  });

  socket.on('disconnect', () => leave(socket));
});

const PORT = Number(process.env.PORT) || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`언어사전 배틀 서버 실행 중: 0.0.0.0:${PORT}`);
});
