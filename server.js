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
const RESULT_MS = 4800;
const VOTE_SECONDS = 12;        // 역번역전: 비슷한 답 인정 투표
const CREATE_VOTE_SECONDS = 25; // 창조 배틀: 작품 투표
const RATE_SECONDS = 30;        // 사전 평가
const COLORS = ['#ff5d5d', '#ffb547', '#ffe15d', '#5dd879', '#4cc9f0', '#6d7bff', '#b15dff', '#ff7ac8'];
const REACTION_KEYS = Object.keys(L.REACTIONS);
const MODE_KEYS = Object.keys(L.MODES);

const DEFAULT_OPTIONS = {
  mode: 'classic',  // classic | reverse | create | survival | relay
  dictCount: 1,     // 언어사전 선택 수
  itemMode: false,  // 아이템전
  extended: false,  // 기본문법 60개 사전 허용
  baseTime: 20,     // 시작 제한 시간(초)
  timeStep: 1,      // 한 바퀴마다 줄어드는 시간(초)
  minTime: 5,       // 최소 제한 시간(초)
  wordCount: 10,    // 한 판의 제시어 수 (창조 배틀은 라운드 수)
  lives: 3,         // 서바이벌 목숨
  createTime: 75,   // 창조 배틀 작성 시간(초)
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
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function cleanName(n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 12); }
function sanitizeOptions(o) {
  const c = (v, min, max, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; };
  return {
    mode: MODE_KEYS.includes(o.mode) ? o.mode : 'classic',
    dictCount: c(o.dictCount, 1, 5, 1),
    itemMode: !!o.itemMode,
    extended: !!o.extended,
    baseTime: c(o.baseTime, 5, 60, 20),
    timeStep: c(o.timeStep, 0, 5, 1),
    minTime: c(o.minTime, 3, 30, 5),
    wordCount: c(o.wordCount, 1, 50, 10),
    lives: c(o.lives, 1, 5, 3),
    createTime: c(o.createTime, 30, 180, 75),
    skipOwn: o.skipOwn !== false,
    musicVolume: c(o.musicVolume, 0, 100, 70)
  };
}
const mod = (i, n) => ((i % n) + n) % n;
const dictKey = (d) => crypto.createHash('sha1').update(d.name + '\n' + d.grammar.map((g) => g.s).join('\u0001')).digest('hex').slice(0, 12);

function musicInfo(room) {
  const m = room.music;
  if (!m) return { kind: 'default' };
  if (m.kind === 'file') return { kind: 'file', name: m.name, url: `/music/${room.code}/${m.ver}`, size: m.buf.length };
  return { kind: 'youtube', name: m.name, videoId: m.videoId };
}

function teamOf(room, id) {
  const g = room.game;
  if (!g || !g.teams) return -1;
  return g.teams.findIndex((t) => t.includes(id));
}

function publicState(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    options: room.options,
    music: musicInfo(room),
    players: room.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, score: p.score, title: p.title || null,
      itemCount: p.items.length, shield: p.shield, double: p.double,
      combo: p.combo, lives: p.lives, alive: p.alive, team: teamOf(room, p.id),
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

function allowedItems(room) {
  const block = new Set(L.ITEM_BLOCK[room.options.mode] || []);
  return Object.keys(L.ITEMS).filter((k) => !block.has(k));
}
function giveItem(room, p) {
  const pool = allowedItems(room);
  if (p.items.length >= 3 || !pool.length) return;
  const id = pick(pool);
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
function piecesOf(d, word) {
  const map = new Map(d.grammar.map((x) => [x.s, x.m]));
  const seg = L.segment(word, d.grammar.map((x) => x.s)) || [];
  return seg.map((s) => ({ s, m: map.get(s) || '' }));
}

/** 정답자 말고 다른 사람들에게 리액션을 하나씩 (되도록 겹치지 않게) */
function makeReactions(room, exceptIds) {
  const bag = shuffle(REACTION_KEYS.slice());
  const out = {};
  let i = 0;
  for (const p of room.players) {
    if (exceptIds.includes(p.id)) continue;
    out[p.id] = bag[i % bag.length];
    i++;
  }
  return out;
}

const isWordMode = (room) => ['classic', 'survival', 'relay', 'reverse'].includes(room.options.mode);
const alivePlayers = (room) => room.players.filter((p) => p.alive);

function feverNow(room) {
  const g = room.game;
  if (room.options.mode === 'survival') return g.startAlive >= 3 && alivePlayers(room).length <= 2;
  if (room.options.mode === 'create') return g.total >= 2 && g.wordIndex === g.total - 1;
  return g.total >= 4 && g.total - g.wordIndex <= 3;
}

function resetPlayerForGame(room, p) {
  p.score = 0; p.items = []; p.shield = false; p.double = false;
  p.combo = 0; p.lives = room.options.lives; p.alive = true;
  sendItems(p);
}

// ---------- 시작: 사전 고르기 ----------
function startSelection(room) {
  room.state = 'select';
  room.selections = new Map();
  room.game = null;
  for (const p of room.players) resetPlayerForGame(room, p);
  const limit = room.options.extended ? L.LIMIT_EXTENDED : L.LIMIT_NORMAL;
  io.to(room.code).emit('selectPhase', { count: room.options.dictCount, limit, seconds: SELECT_SECONDS, mode: room.options.mode });
  broadcast(room);
  schedule(room, SELECT_SECONDS * 1000 + 1500, () => finishSelection(room));
}

function makeTeams(room) {
  const ids = room.players.map((p) => p.id);
  const teams = [];
  for (let i = 0; i < ids.length; i += 2) teams.push(ids.slice(i, i + 2));
  return teams;
}

function finishSelection(room) {
  if (room.state !== 'select') return;
  const dicts = [];
  for (const p of room.players) {
    for (const d of room.selections.get(p.id) || []) dicts.push({ ...d, ownerId: p.id, ownerName: p.name, key: dictKey(d) });
  }
  // 사전마다 단어 묶음을 따로 섞어 두고, 사전은 순서대로 돌아가며 하나씩 꺼냄
  const decks = dicts.map((d) => shuffle(d.words.map((_w, wi) => wi)));
  const deck = { length: decks.reduce((n, x) => n + x.length, 0) };
  if (!deck.length) {
    room.state = 'lobby';
    room.selections = null;
    log(room, '선택된 언어사전이 없어 게임을 시작할 수 없어요.', 'error');
    io.to(room.code).emit('selectCancelled');
    broadcast(room);
    return;
  }
  const mode = room.options.mode;
  room.state = 'playing';
  room.game = {
    mode, dicts, decks, deckPos: dicts.map(() => 0), dictTurn: 0,
    wordIndex: 0,
    total: mode === 'survival' ? 999 : mode === 'create' ? Math.min(room.options.wordCount, 10) : room.options.wordCount,
    current: null, phase: 'intro',
    turnId: null, navId: null, turnPos: 0, startPos: 0, dir: 1,
    turnsTaken: 0, limit: room.options.baseTime, turnEndsAt: 0,
    failed: new Set(), sealed: new Set(), fakes: new Map(),
    hintUsed: false, guarded: false, interrupt: null,
    vote: null, create: null, appeared: [], fever: false,
    teams: mode === 'relay' ? makeTeams(room) : null,
    createOrder: dicts.map((_d, i) => i),
    startAlive: room.players.length
  };
  const g = room.game;
  io.to(room.code).emit('gameStart', {
    mode,
    dicts: dicts.map((d) => ({ name: d.name, ownerName: d.ownerName, words: d.words.length, grammar: d.grammar.length, key: d.key })),
    total: mode === 'survival' ? null : g.total,
    limit: g.limit,
    teams: g.teams
  });
  const modeInfo = L.MODES[mode];
  log(room, `${modeInfo.icon} ${modeInfo.name} 시작! 사전 ${dicts.length}개, 단어 ${deck.length}개가 섞였어요.`, 'good');
  if (g.teams) log(room, `🤝 팀: ${g.teams.map((t) => t.map((id) => room.players.find((p) => p.id === id).name).join(' + ')).join(' / ')}`, 'good');
  broadcast(room);
  schedule(room, 2000, () => (mode === 'create' ? nextCreateRound(room) : nextWord(room)));
}

// ---------- 제시어 모드 (클래식 · 서바이벌 · 릴레이 · 역번역전) ----------
function nextWord(room) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;
  if (room.options.mode === 'survival') {
    const alive = alivePlayers(room).length;
    if ((g.startAlive >= 2 && alive <= 1) || alive === 0 || g.wordIndex >= 100) return endGame(room);
  } else if (g.wordIndex >= g.total) return endGame(room);
  // 사전 순서: 1번 사전 → 2번 사전 → … → 다시 1번 (참가자 자리 순서, 같은 사람의 사전은 고른 순서)
  const di = g.dictTurn % g.dicts.length;
  g.dictTurn++;
  if (g.deckPos[di] >= g.decks[di].length) { shuffle(g.decks[di]); g.deckPos[di] = 0; }
  const wi = g.decks[di][g.deckPos[di]++];
  const d = g.dicts[di];
  const w = d.words[wi];
  g.current = { di, w: w.w, m: w.m, answers: w.answers || [], pieces: w.pieces, ownerId: d.ownerId };
  g.failed = new Set();
  g.sealed = new Set();
  g.fakes = new Map();
  g.hintUsed = false;
  g.guarded = false;
  g.interrupt = null;
  g.vote = null;
  g.phase = 'reveal';
  g.turnId = null;
  g.navId = null;
  g.appeared.push({ di, w: w.w, m: w.m });

  const wasFever = g.fever;
  g.fever = feverNow(room);
  const reverse = room.options.mode === 'reverse';
  // 역번역전은 단어 대신 뜻을 슬롯머신에 보여 줌
  const display = reverse ? L.chars(w.m).slice(0, 40).join('') : w.w;
  const len = L.chars(display).length;
  const per = len > 20 ? 110 : len > 10 ? 170 : 260;
  const revealMs = 900 + len * per + 500;
  const reelChars = reverse
    ? [...new Set(L.chars(g.dicts.map((x) => x.words.map((y) => y.m).join('')).join('')).filter((c) => c.trim()))].slice(0, 80)
    : [...new Set(L.chars(d.grammar.map((x) => x.s).join('')))];
  io.to(room.code).emit('wordReveal', {
    mode: room.options.mode,
    index: g.wordIndex + 1, total: room.options.mode === 'survival' ? null : g.total,
    word: display, chars: reelChars,
    dictName: d.name, dictKey: d.key, ownerName: d.ownerName, ownerId: d.ownerId, per, revealMs,
    glyphs: d.glyphs || {},
    fever: g.fever,
    grammar: reverse ? d.grammar : undefined,
    pieceCount: reverse ? w.pieces.length : undefined
  });
  if (g.fever && !wasFever) {
    io.to(room.code).emit('fever', { on: true });
    log(room, room.options.mode === 'survival' ? '🔥 결승전! 점수 2배!' : '🔥 역전 찬스! 마지막 3문제는 점수 2배!', 'warn');
  }
  if (room.options.itemMode) for (const p of room.players) if (p.alive && Math.random() < 0.35) giveItem(room, p);
  broadcast(room);
  schedule(room, revealMs + 200, () => startTurn(room, g.startPos));
}

/** 이번 제시어에서 차례를 받을 수 있는 "자리"들 (릴레이는 팀 대표 = 답변자) */
function turnUnits(room) {
  const g = room.game;
  const mode = room.options.mode;
  if (mode === 'relay') {
    let teams = g.teams.map((t, ti) => ({ ti, t })).filter((x) => x.t.length);
    let usable = teams.filter((x) => !x.t.includes(g.current.ownerId));
    if (!usable.length) usable = teams;
    return usable
      .filter((x) => !g.failed.has(x.ti))
      .map((x) => {
        const ans = x.t.length > 1 ? x.t[(g.wordIndex + 1) % x.t.length] : x.t[0];
        const nav = x.t.length > 1 ? x.t[g.wordIndex % x.t.length] : x.t[0];
        return { key: x.ti, seatId: x.t[0], answerer: ans, nav };
      });
  }
  let base = room.players.filter((p) => p.alive && !(room.options.skipOwn && p.id === g.current.ownerId));
  if (!base.length) base = room.players.filter((p) => p.alive);
  return base.filter((p) => !g.failed.has(p.id)).map((p) => ({ key: p.id, seatId: p.id, answerer: p.id, nav: null }));
}

function startTurn(room, pos) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;
  const n = room.players.length;
  if (!n) return;
  const units = turnUnits(room);
  if (!units.length) return wordFail(room);
  const bySeat = new Map(units.map((u) => [u.seatId, u]));
  let chosen = -1;
  let unit = null;
  for (let k = 0; k < n; k++) {
    const i = mod(pos + k * g.dir, n);
    const u = bySeat.get(room.players[i].id);
    if (u) { chosen = i; unit = u; break; }
  }
  // 릴레이에서 팀 대표 자리가 앞에 없으면 아무 팀이나
  if (!unit) { unit = units[0]; chosen = room.players.findIndex((p) => p.id === unit.seatId); }
  if (chosen < 0) return wordFail(room);

  // 턴이 한 바퀴 돌 때마다 제한 시간 감소
  const lap = room.options.mode === 'relay' ? Math.max(1, g.teams.length) : Math.max(1, room.options.mode === 'survival' ? alivePlayers(room).length : n);
  if (g.turnsTaken > 0 && g.turnsTaken % lap === 0) {
    const nl = Math.max(room.options.minTime, g.limit - room.options.timeStep);
    if (nl !== g.limit) {
      g.limit = nl;
      io.to(room.code).emit('timeShrink', { limit: nl });
      log(room, `⏬ 한 바퀴가 돌아서 제한 시간이 ${nl}초로 줄었어요!`, 'warn');
    }
  }
  g.turnsTaken++;
  g.turnPos = chosen;
  g.turnUnit = unit.key;
  g.turnId = unit.answerer;
  g.navId = unit.nav;
  g.interrupt = null;
  g.phase = 'turn';
  const limit = g.limit + (room.options.mode === 'reverse' ? 10 : 0); // 조각을 고르는 시간이 더 필요
  g.turnEndsAt = Date.now() + limit * 1000;
  io.to(room.code).emit('turn', { playerId: g.turnId, navId: g.navId, limit, remainingMs: limit * 1000, dir: g.dir });
  schedule(room, limit * 1000, () => turnTimeout(room));
}

function turnTimeout(room) {
  const g = room.game;
  if (!g || g.phase !== 'turn') return;
  const p = room.players.find((x) => x.id === g.turnId);
  g.failed.add(g.turnUnit);
  io.to(room.code).emit('turnTimeout', { playerId: g.turnId });
  if (p) {
    p.combo = 0;
    if (room.options.mode === 'relay') for (const id of g.teams[g.turnUnit] || []) { const t = room.players.find((x) => x.id === id); if (t) t.combo = 0; }
    if (room.options.mode === 'survival') {
      p.lives = Math.max(0, p.lives - 1);
      if (p.lives === 0) {
        p.alive = false;
        io.to(room.code).emit('eliminated', { playerId: p.id });
        log(room, `💀 ${p.name} 님 탈락!`, 'bad');
      } else {
        log(room, `💔 ${p.name} 님 목숨 -1 (남은 목숨 ${p.lives})`, 'bad');
      }
    }
  }
  g.turnId = null;
  g.navId = null;
  g.interrupt = null;
  g.phase = 'between';
  broadcast(room);
  if (room.options.mode === 'survival') {
    const alive = alivePlayers(room).length;
    if ((g.startAlive >= 2 && alive <= 1) || alive === 0) {
      return schedule(room, 1200, () => wordFail(room));
    }
  }
  const next = g.turnPos + g.dir;
  schedule(room, 800, () => startTurn(room, next));
}

function wordFail(room) {
  const g = room.game;
  g.phase = 'result';
  g.turnId = null;
  g.navId = null;
  g.wordIndex++;
  g.startPos = g.turnPos + g.dir;
  io.to(room.code).emit('wordResult', {
    success: false, word: g.current.w, meaning: g.current.m, pieces: piecesWithMeaning(room),
    glyphs: g.dicts[g.current.di].glyphs || {}, mode: room.options.mode
  });
  broadcast(room);
  schedule(room, RESULT_MS, () => nextWord(room));
}

/** 정답 처리 공통: 콤보 · 피버 · 더블 · 출제자 보너스 · 리액션 */
function solveWord(room, solver, info) {
  const g = room.game;
  const d = g.dicts[g.current.di];
  const winners = room.options.mode === 'relay' && g.teams[g.turnUnit] ? g.teams[g.turnUnit].map((id) => room.players.find((p) => p.id === id)).filter(Boolean) : [solver];
  for (const w of winners) w.combo = (w.combo || 0) + 1;
  const combo = solver.combo;
  const mult = L.comboMult(combo);
  let points = Math.round(info.base * mult);
  if (g.fever) points *= 2;
  const doubled = solver.double;
  if (solver.double) { points *= 2; solver.double = false; }
  for (const w of winners) w.score += points;
  // 출제자 보너스: 내 사전 단어를 다른 사람이 맞히면 (힌트권을 썼으면 2배)
  let ownerBonus = 0;
  const owner = room.players.find((p) => p.id === g.current.ownerId);
  if (owner && !winners.includes(owner)) {
    ownerBonus = g.hintUsed ? 6 : 3;
    owner.score += ownerBonus;
  }
  g.phase = 'result';
  g.turnId = null;
  g.navId = null;
  g.interrupt = null;
  g.wordIndex++;
  g.startPos = g.turnPos + g.dir;
  io.to(room.code).emit('wordResult', {
    success: true, mode: room.options.mode,
    playerId: solver.id, playerName: solver.name, winnerIds: winners.map((w) => w.id),
    answer: info.answer, points, base: info.base, doubled, combo, comboMult: mult, fever: g.fever,
    matchLen: info.matchLen, label: info.label,
    ownerId: owner ? owner.id : null, ownerName: owner ? owner.name : null, ownerBonus, hintUsed: g.hintUsed,
    word: g.current.w, meaning: g.current.m, pieces: piecesWithMeaning(room),
    glyphs: d.glyphs || {}, dictKey: d.key, dictName: d.name,
    reactions: makeReactions(room, winners.map((w) => w.id)),
    interrupted: !!info.interrupted
  });
  if (combo >= 3) log(room, `🔥 ${solver.name} ${combo}콤보! ×${mult}`, 'warn');
  if (room.options.itemMode) giveItem(room, solver);
  broadcast(room);
  schedule(room, RESULT_MS + 600, () => nextWord(room));
}

// ---------- 역번역전 투표 ----------
function startReverseVote(room, p, word, pieces) {
  const g = room.game;
  const voters = room.players.filter((x) => x.id !== p.id && x.alive).map((x) => x.id);
  if (!voters.length) return reverseVoteFail(room, p, word);
  clearTimeout(room.timer);
  g.phase = 'vote';
  g.vote = { playerId: p.id, word, voters: new Set(voters), yes: new Set(), no: new Set(), remaining: Math.max(0, g.turnEndsAt - Date.now()) };
  io.to(room.code).emit('reverseVote', { playerId: p.id, playerName: p.name, word, pieces, seconds: VOTE_SECONDS, glyphs: g.dicts[g.current.di].glyphs || {} });
  schedule(room, VOTE_SECONDS * 1000, () => finishReverseVote(room));
}
function finishReverseVote(room) {
  const g = room.game;
  const v = g && g.vote;
  if (!v || g.phase !== 'vote') return;
  const p = room.players.find((x) => x.id === v.playerId);
  const pass = v.yes.size > v.no.size;
  io.to(room.code).emit('reverseVoteResult', { playerId: v.playerId, yes: v.yes.size, no: v.no.size, pass });
  g.vote = null;
  if (!p) { g.phase = 'between'; return schedule(room, 600, () => startTurn(room, g.turnPos + g.dir)); }
  if (pass) {
    const base = Math.round((10 + 6 * g.current.pieces.length) / 2);
    g.phase = 'turn';
    return solveWord(room, p, { base, answer: v.word, label: '비슷한 답 인정 (절반 점수)' });
  }
  reverseVoteFail(room, p, v.word);
}
function reverseVoteFail(room, p, word) {
  const g = room.game;
  g.phase = 'turn';
  g.turnEndsAt = Date.now();
  io.to(room.code).emit('wrongAnswer', { playerId: p.id, text: word });
  turnTimeout(room);
}

// ---------- 창조 배틀 ----------
function nextCreateRound(room) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;
  if (g.wordIndex >= g.total) return endGame(room);
  const di = g.createOrder[g.wordIndex % g.createOrder.length];
  const d = g.dicts[di];
  const wasFever = g.fever;
  g.fever = feverNow(room);
  g.create = { di, entries: new Map(), votes: new Map(), phase: 'write', endsAt: Date.now() + room.options.createTime * 1000 };
  g.phase = 'create';
  io.to(room.code).emit('createRound', {
    round: g.wordIndex + 1, total: g.total, dictName: d.name, ownerName: d.ownerName, ownerId: d.ownerId,
    grammar: d.grammar, glyphs: d.glyphs || {}, seconds: room.options.createTime, fever: g.fever,
    examples: shuffle(d.words.slice()).slice(0, 3).map((w) => ({ w: w.w, m: w.m }))
  });
  if (g.fever && !wasFever) { io.to(room.code).emit('fever', { on: true }); log(room, '🔥 마지막 라운드! 득표 점수 2배!', 'warn'); }
  broadcast(room);
  schedule(room, room.options.createTime * 1000 + 500, () => startCreateVote(room));
}
function startCreateVote(room) {
  const g = room.game;
  const c = g && g.create;
  if (!c || c.phase !== 'write') return;
  const d = g.dicts[c.di];
  const list = shuffle([...c.entries.entries()].map(([pid, e]) => ({ pid, ...e })));
  list.forEach((e, i) => { e.eid = i; });
  c.list = list;
  if (list.length < 2) {
    // 낸 사람이 1명 이하면 투표 없이 참가 점수만
    for (const e of list) { const p = room.players.find((x) => x.id === e.pid); if (p) p.score += 5; }
    return finishCreateRound(room);
  }
  c.phase = 'vote';
  const entries = list.map((e) => ({ eid: e.eid, word: e.word, meaning: e.meaning, pieces: piecesOf(d, e.word) }));
  for (const p of room.players) {
    const mine = list.find((e) => e.pid === p.id);
    io.to(p.id).emit('createVote', { seconds: CREATE_VOTE_SECONDS, glyphs: d.glyphs || {}, entries, mine: mine ? mine.eid : null });
  }
  schedule(room, CREATE_VOTE_SECONDS * 1000, () => finishCreateRound(room));
}
function finishCreateRound(room) {
  const g = room.game;
  const c = g && g.create;
  if (!c || c.phase === 'done') return;
  c.phase = 'done';
  const d = g.dicts[c.di];
  const list = c.list || [];
  const tally = new Map(list.map((e) => [e.eid, 0]));
  for (const eid of c.votes.values()) tally.set(eid, (tally.get(eid) || 0) + 1);
  const max = Math.max(0, ...tally.values());
  const mult = g.fever ? 2 : 1;
  const results = list.map((e) => {
    const votes = tally.get(e.eid) || 0;
    const win = max > 0 && votes === max;
    const pts = (votes * 10 + (win ? 10 : 0)) * mult;
    const p = room.players.find((x) => x.id === e.pid);
    if (p) p.score += pts;
    return { eid: e.eid, authorId: e.pid, authorName: p ? p.name : '(나감)', word: e.word, meaning: e.meaning, votes, points: pts, winner: win, pieces: piecesOf(d, e.word) };
  }).sort((a, b) => b.votes - a.votes);
  const winners = results.filter((r) => r.winner);
  for (const w of winners) g.appeared.push({ di: c.di, w: w.word, m: w.meaning, created: true, authorName: w.authorName });
  io.to(room.code).emit('createResult', {
    results, dictName: d.name, dictOwnerId: d.ownerId, glyphs: d.glyphs || {},
    reactions: winners.length ? makeReactions(room, winners.map((w) => w.authorId)) : {},
    winnerIds: winners.map((w) => w.authorId)
  });
  g.wordIndex++;
  broadcast(room);
  schedule(room, 7500, () => nextCreateRound(room));
}
function checkCreateProgress(room) {
  const g = room.game;
  const c = g && g.create;
  if (!c) return;
  if (c.phase === 'write' && room.players.length && room.players.every((p) => c.entries.has(p.id))) {
    schedule(room, 800, () => startCreateVote(room));
  } else if (c.phase === 'vote') {
    const canVote = room.players.filter((p) => (c.list || []).some((e) => e.pid !== p.id));
    if (canVote.every((p) => c.votes.has(p.id))) schedule(room, 600, () => finishCreateRound(room));
  }
}

// ---------- 끝 + 사전 평가 ----------
function endGame(room) {
  clearTimeout(room.timer);
  const g = room.game;
  room.state = 'ended';
  const survival = room.options.mode === 'survival';
  const ranking = [...room.players]
    .sort((a, b) => (survival ? (b.alive - a.alive) || (b.lives - a.lives) : 0) || b.score - a.score)
    .map((p) => ({ id: p.id, name: p.name, score: p.score, color: p.color, alive: p.alive, lives: p.lives }));
  // 평가 후보: 이번 판에 쓰인 사전, 나온 단어(최대 12개)
  const seen = new Set();
  const words = [];
  for (const a of g ? g.appeared.slice().reverse() : []) {
    const k = a.di + '|' + a.w;
    if (seen.has(k)) continue;
    seen.add(k);
    const d = g.dicts[a.di];
    words.push({ idx: words.length, di: a.di, word: a.w, meaning: a.m, dictName: d.name, ownerId: d.ownerId, ownerName: d.ownerName, authorName: a.authorName || null, glyphs: d.glyphs || {} });
    if (words.length >= 12) break;
  }
  const dicts = g ? g.dicts.map((d, idx) => ({ idx, name: d.name, ownerId: d.ownerId, ownerName: d.ownerName, key: d.key })) : [];
  const voters = room.players.filter((p) => dicts.some((d) => d.ownerId !== p.id) || words.some((w) => w.ownerId !== p.id));
  room.rating = null;
  if (room.players.length >= 2 && voters.length && (dicts.length || words.length)) {
    room.rating = { dicts, words, votes: new Map(), open: true };
    schedule(room, RATE_SECONDS * 1000, () => finishRating(room));
  }
  io.to(room.code).emit('gameEnd', {
    ranking, mode: room.options.mode,
    rating: room.rating ? { dicts, words: words.map(({ di, ...w }) => w), seconds: RATE_SECONDS } : null
  });
  broadcast(room);
}
function finishRating(room) {
  const r = room.rating;
  if (!r || !r.open) return;
  r.open = false;
  const dv = new Map();
  const wv = new Map();
  for (const v of r.votes.values()) {
    if (v.dict != null) dv.set(v.dict, (dv.get(v.dict) || 0) + 1);
    if (v.word != null) wv.set(v.word, (wv.get(v.word) || 0) + 1);
  }
  const top = (m) => { let best = null; for (const [k, n] of m) if (!best || n > best.n) best = { k, n }; return best; };
  const bd = top(dv);
  const bw = top(wv);
  const dictWinner = bd ? { ...r.dicts[bd.k], votes: bd.n } : null;
  const wordWinner = bw ? (({ di, ...w }) => ({ ...w, votes: bw.n }))(r.words[bw.k]) : null;
  io.to(room.code).emit('rateResult', { dictWinner, wordWinner });
  if (dictWinner) log(room, `🏆 가장 재밌던 언어: ${dictWinner.name} (${dictWinner.ownerName})`, 'good');
  if (wordWinner) log(room, `💡 가장 기발한 단어: ${wordWinner.word} — ${wordWinner.meaning}`, 'good');
}

function rescheduleTurnTimer(room) {
  const g = room.game;
  const remaining = g.turnEndsAt - Date.now();
  io.to(room.code).emit('timerUpdate', { remainingMs: remaining });
  schedule(room, remaining, () => turnTimeout(room));
}

function makeFake(room) {
  const g = room.game;
  const d = g.dicts[g.current.di];
  const real = new Set(d.grammar.map((x) => x.s));
  const others = g.dicts.flatMap((x) => x.grammar).filter((x) => !real.has(x.s) && !L.isGlyph(x.s));
  const meanings = g.dicts.flatMap((x) => x.grammar.map((y) => y.m)).filter(Boolean);
  let s;
  if (others.length) s = pick(others).s;
  else {
    const pool = '가나다라마바사아자차카타파하로무키토벤오시누레';
    for (let t = 0; t < 20; t++) { s = pick(Array.from(pool)) + (Math.random() < 0.4 ? pick(Array.from(pool)) : ''); if (!real.has(s)) break; }
  }
  return { s, m: meanings.length ? pick(meanings) : '???' };
}

// ---------- 접속 처리 ----------
function addPlayer(room, socket, name) {
  const used = new Set(room.players.map((p) => p.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
  const p = { id: socket.id, name, color, score: 0, items: [], shield: false, double: false, combo: 0, lives: room.options.lives, alive: true, title: null, lastAnswerAt: 0, lastChatAt: 0 };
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
  if (room.state === 'ended' && room.rating && room.rating.open) {
    room.rating.votes.delete(p.id);
    checkRating(room);
  }
  if (room.state === 'playing' && room.game) {
    const g = room.game;
    if (g.teams) {
      g.teams = g.teams.map((t) => t.filter((id) => id !== p.id));
    }
    if (room.options.mode === 'create') {
      if (g.create) { g.create.entries.delete(p.id); g.create.votes.delete(p.id); checkCreateProgress(room); }
      broadcast(room);
      return;
    }
    if (g.vote) {
      g.vote.voters.delete(p.id); g.vote.yes.delete(p.id); g.vote.no.delete(p.id);
      if (g.vote.playerId === p.id) { g.vote = null; g.phase = 'between'; schedule(room, 600, () => startTurn(room, g.turnPos)); }
      else if (g.vote.yes.size + g.vote.no.size >= g.vote.voters.size) schedule(room, 300, () => finishReverseVote(room));
    }
    const wasTurn = (g.turnId === p.id || g.navId === p.id) && g.phase === 'turn';
    if (idx < g.turnPos) g.turnPos--;
    if (idx < g.startPos) g.startPos--;
    if (g.interrupt === p.id) g.interrupt = null;
    if (room.options.mode === 'survival' && alivePlayers(room).length <= 1 && g.startAlive >= 2) {
      broadcast(room);
      return schedule(room, 800, () => endGame(room));
    }
    if (wasTurn) {
      g.turnId = null;
      g.navId = null;
      g.phase = 'between';
      const next = g.dir === 1 ? idx : idx - 1;
      schedule(room, 600, () => startTurn(room, next));
    }
  }
  broadcast(room);
}

function checkRating(room) {
  const r = room.rating;
  if (!r || !r.open) return;
  const need = room.players.filter((p) => r.dicts.some((d) => d.ownerId !== p.id) || r.words.some((w) => w.ownerId !== p.id));
  if (need.every((p) => r.votes.has(p.id))) schedule(room, 500, () => finishRating(room));
}

io.on('connection', (socket) => {
  socket.data.room = null;
  const roomOf = () => rooms.get(socket.data.room);
  const me = (room) => room && room.players.find((p) => p.id === socket.id);
  const reply = (cb, v) => { if (typeof cb === 'function') cb(v); };

  socket.on('createRoom', ({ name, title } = {}, cb) => {
    name = cleanName(name);
    if (!name) return reply(cb, { ok: false, error: '닉네임을 입력해 주세요.' });
    leave(socket);
    const room = {
      code: makeCode(), hostId: socket.id, hostKey: crypto.randomBytes(18).toString('hex'), music: null,
      players: [], options: { ...DEFAULT_OPTIONS },
      state: 'lobby', selections: null, game: null, timer: null, rating: null
    };
    rooms.set(room.code, room);
    const p = addPlayer(room, socket, name);
    p.title = String(title || '').slice(0, 40) || null;
    reply(cb, { ok: true, code: room.code, you: socket.id, hostKey: room.hostKey });
    broadcast(room);
  });

  socket.on('joinRoom', ({ name, code, title } = {}, cb) => {
    name = cleanName(name);
    code = String(code || '').trim().toUpperCase();
    if (!name) return reply(cb, { ok: false, error: '닉네임을 입력해 주세요.' });
    const room = rooms.get(code);
    if (!room) return reply(cb, { ok: false, error: '그런 방 코드가 없어요.' });
    if (room.state !== 'lobby') return reply(cb, { ok: false, error: '이미 게임이 진행 중이에요.' });
    if (room.players.length >= MAX_PLAYERS) return reply(cb, { ok: false, error: '방이 꽉 찼어요. (최대 8명)' });
    if (room.players.some((p) => p.name === name)) return reply(cb, { ok: false, error: '같은 닉네임이 이미 있어요.' });
    leave(socket);
    const p = addPlayer(room, socket, name);
    p.title = String(title || '').slice(0, 40) || null;
    reply(cb, { ok: true, code: room.code, you: socket.id });
    log(room, `${name} 님이 들어왔어요.`);
    broadcast(room);
  });

  socket.on('setTitle', (title) => {
    const room = roomOf();
    const p = me(room);
    if (!p) return;
    p.title = String(title || '').slice(0, 40) || null;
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
    for (const p of room.players) p.lives = room.options.lives;
    broadcast(room);
  });

  socket.on('startGame', (cb) => {
    const room = roomOf();
    if (!room || room.hostId !== socket.id) return reply(cb, { ok: false, error: '방장만 시작할 수 있어요.' });
    if (room.state !== 'lobby') return reply(cb, { ok: false, error: '대기실에서만 시작할 수 있어요.' });
    if (room.options.mode === 'relay' && room.players.length < 2) return reply(cb, { ok: false, error: '릴레이 통역은 2명 이상부터 할 수 있어요.' });
    if (room.options.mode === 'create' && room.players.length < 2) return reply(cb, { ok: false, error: '창조 배틀은 투표가 필요해서 2명 이상부터 할 수 있어요.' });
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

  // 답 제출 (클래식 · 서바이벌 · 릴레이: 뜻 / 역번역전: 조각으로 만든 단어)
  socket.on('answer', (text, cb) => {
    const room = roomOf();
    const g = room && room.game;
    if (!room || room.state !== 'playing' || !g || g.phase !== 'turn' || !g.current) return;
    const isTurn = g.turnId === socket.id;
    const isInterrupt = g.interrupt === socket.id;
    if (!isTurn && !isInterrupt) return;
    const p = me(room);
    text = String(text || '').trim().slice(0, 200);
    const now = Date.now();
    if (!text || now - p.lastAnswerAt < 350) return;
    p.lastAnswerAt = now;

    if (room.options.mode === 'reverse') {
      const d = g.dicts[g.current.di];
      const word = text.replace(/\s+/g, '');
      const pieces = L.segment(word, d.grammar.map((x) => x.s));
      if (!pieces) return reply(cb, { ok: false, error: '이 사전의 기본문법 조각만으로 만들어 주세요.' });
      if (L.chars(word).length > L.MAX_WORD_LEN) return reply(cb, { ok: false, error: '40자를 넘을 수 없어요.' });
      reply(cb, { ok: true });
      if (word === g.current.w) return solveWord(room, p, { base: 10 + 6 * g.current.pieces.length, answer: word, label: `원래 단어 그대로! 조각 ${g.current.pieces.length}개` });
      return startReverseVote(room, p, word, piecesOf(d, word));
    }

    const verdict = L.judgeDetail(text, [g.current.m, ...(g.current.answers || [])], { strict: g.guarded });
    if (verdict.ok) {
      g.turnPos = isInterrupt ? Math.max(0, room.players.findIndex((x) => x.id === p.id)) : g.turnPos;
      return solveWord(room, p, { base: L.letterPoints(verdict.len), answer: text, matchLen: verdict.len, label: `${verdict.len}글자 일치`, interrupted: isInterrupt });
    }
    io.to(room.code).emit('wrongAnswer', { playerId: p.id, text });
    if (isInterrupt) {
      const lost = Math.min(10, p.score);
      p.score -= lost;
      g.interrupt = null;
      io.to(room.code).emit('interruptEnd', { playerId: p.id, lost });
      log(room, `✋ ${p.name} 님의 오레노 턴 실패! -${lost}점`, 'bad');
      broadcast(room);
    }
  });

  socket.on('reverseVote', (yes) => {
    const room = roomOf();
    const g = room && room.game;
    const v = g && g.vote;
    if (!v || !v.voters.has(socket.id)) return;
    v.yes.delete(socket.id); v.no.delete(socket.id);
    (yes ? v.yes : v.no).add(socket.id);
    io.to(room.code).emit('reverseVoteCount', { yes: v.yes.size, no: v.no.size, total: v.voters.size });
    if (v.yes.size + v.no.size >= v.voters.size) schedule(room, 500, () => finishReverseVote(room));
  });

  // 출제자 힌트권: 내 사전 단어가 나왔을 때 한 번, 한 낱말짜리 힌트
  socket.on('ownerHint', (text, cb) => {
    const room = roomOf();
    const g = room && room.game;
    const p = me(room);
    if (!g || !g.current || room.options.mode === 'create') return reply(cb, { ok: false, error: '지금은 힌트를 줄 수 없어요.' });
    if (g.current.ownerId !== socket.id) return reply(cb, { ok: false, error: '내 사전 단어가 나왔을 때만 쓸 수 있어요.' });
    if (g.hintUsed) return reply(cb, { ok: false, error: '이번 제시어에선 이미 힌트를 줬어요.' });
    if (!['reveal', 'turn', 'between'].includes(g.phase)) return reply(cb, { ok: false, error: '지금은 힌트를 줄 수 없어요.' });
    text = String(text || '').trim();
    if (!text || /\s/.test(text) || L.chars(text).length > 10) return reply(cb, { ok: false, error: '띄어쓰기 없이 10자 이하 한 낱말로 적어 주세요.' });
    const leaks = room.options.mode === 'reverse'
      ? text.includes(g.current.w) || g.current.pieces.some((s) => text.includes(s))
      : L.judgeDetail(text, [g.current.m, ...(g.current.answers || [])]).ok;
    if (leaks) return reply(cb, { ok: false, error: '정답이 그대로 들어간 힌트는 줄 수 없어요.' });
    g.hintUsed = true;
    io.to(room.code).emit('ownerHint', { text, ownerName: p.name, ownerId: p.id });
    reply(cb, { ok: true });
  });

  socket.on('teamChat', (text) => {
    const room = roomOf();
    const g = room && room.game;
    const p = me(room);
    if (!p || !g || !g.teams) return;
    text = String(text || '').trim().slice(0, 120);
    const now = Date.now();
    if (!text || now - p.lastChatAt < 300) return;
    p.lastChatAt = now;
    const team = g.teams[teamOf(room, p.id)] || [];
    for (const id of team) io.to(id).emit('teamChat', { name: p.name, color: p.color, text });
  });

  socket.on('getGrammar', (cb) => {
    const room = roomOf();
    const g = room && room.game;
    if (!room || room.state !== 'playing' || !g || !g.current) return reply(cb, { ok: false, error: '지금은 조회할 수 없어요.' });
    if (g.sealed.has(socket.id)) return reply(cb, { ok: false, error: '🔒 문법 봉인 상태라 이번 제시어는 조회할 수 없어요!' });
    if (room.options.mode === 'relay' && g.turnId === socket.id && g.navId && g.navId !== socket.id) {
      return reply(cb, { ok: false, error: '🤝 답변자는 기본문법을 볼 수 없어요. 통역사 팀원에게 물어보세요!' });
    }
    const d = g.dicts[g.current.di];
    let grammar = d.grammar;
    const fake = g.fakes.get(socket.id);
    if (fake) {
      grammar = grammar.slice();
      grammar.splice(Math.floor(Math.random() * (grammar.length + 1)), 0, fake);
    }
    reply(cb, { ok: true, dictName: d.name, grammar, glyphs: d.glyphs || {} });
  });

  socket.on('createSubmit', ({ word, meaning } = {}, cb) => {
    const room = roomOf();
    const g = room && room.game;
    const c = g && g.create;
    if (!c || c.phase !== 'write') return reply(cb, { ok: false, error: '지금은 낼 수 없어요.' });
    const d = g.dicts[c.di];
    word = String(word || '').replace(/\s+/g, '');
    meaning = String(meaning || '').trim().slice(0, 100);
    if (!word) return reply(cb, { ok: false, error: '단어를 만들어 주세요.' });
    if (L.chars(word).length > L.MAX_WORD_LEN) return reply(cb, { ok: false, error: '40자를 넘을 수 없어요.' });
    if (!L.segment(word, d.grammar.map((x) => x.s))) return reply(cb, { ok: false, error: '이 사전의 기본문법 조각만으로 만들어 주세요.' });
    if (!meaning) return reply(cb, { ok: false, error: '뜻을 적어 주세요.' });
    const first = !c.entries.has(socket.id);
    c.entries.set(socket.id, { word, meaning });
    reply(cb, { ok: true });
    if (first) io.to(room.code).emit('createSubmitted', { playerId: socket.id, count: c.entries.size, total: room.players.length });
    checkCreateProgress(room);
  });

  socket.on('createCast', (eid, cb) => {
    const room = roomOf();
    const g = room && room.game;
    const c = g && g.create;
    if (!c || c.phase !== 'vote') return reply(cb, { ok: false, error: '지금은 투표할 수 없어요.' });
    const e = (c.list || []).find((x) => x.eid === eid);
    if (!e) return reply(cb, { ok: false, error: '없는 작품이에요.' });
    if (e.pid === socket.id) return reply(cb, { ok: false, error: '내 작품에는 투표할 수 없어요.' });
    c.votes.set(socket.id, eid);
    reply(cb, { ok: true });
    io.to(room.code).emit('createVoteCount', { count: c.votes.size });
    checkCreateProgress(room);
  });

  socket.on('rateVote', ({ dict, word } = {}, cb) => {
    const room = roomOf();
    const r = room && room.rating;
    if (!r || !r.open) return reply(cb, { ok: false, error: '평가가 끝났어요.' });
    const d = Number.isInteger(dict) ? r.dicts[dict] : null;
    const w = Number.isInteger(word) ? r.words[word] : null;
    if (d && d.ownerId === socket.id) return reply(cb, { ok: false, error: '내 사전에는 투표할 수 없어요.' });
    if (w && w.ownerId === socket.id && !w.authorName) return reply(cb, { ok: false, error: '내 사전 단어에는 투표할 수 없어요.' });
    r.votes.set(socket.id, { dict: d ? dict : null, word: w ? word : null });
    reply(cb, { ok: true });
    checkRating(room);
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
    if (!allowedItems(room).includes(id)) return reply(cb, { ok: false, error: '이 모드에서는 쓸 수 없는 아이템이에요.' });
    if (!p.alive) return reply(cb, { ok: false, error: '탈락해서 아이템을 쓸 수 없어요.' });

    let target = null;
    if (def.target === 'other') {
      target = room.players.find((x) => x.id === targetId);
      if (!target || target.id === p.id) return reply(cb, { ok: false, error: '대상을 골라 주세요.' });
    } else if (def.target === 'turn') {
      if (g.phase !== 'turn' || !g.turnId || g.turnId === p.id || g.navId === p.id) return reply(cb, { ok: false, error: '다른 사람의 차례에만 쓸 수 있어요.' });
      target = room.players.find((x) => x.id === g.turnId);
    } else if (def.target === 'self') {
      target = p;
    }
    if (id === 'extend' && (g.phase !== 'turn' || g.turnId !== p.id)) return reply(cb, { ok: false, error: '내 차례에만 쓸 수 있어요.' });
    if (id === 'guard' && g.current.ownerId !== p.id) return reply(cb, { ok: false, error: '내 사전 단어가 나왔을 때만 쓸 수 있어요.' });
    if (id === 'guard' && g.guarded) return reply(cb, { ok: false, error: '이미 지키고 있어요.' });
    if (id === 'oreno' && g.interrupt) return reply(cb, { ok: false, error: '이미 누가 끼어들었어요.' });
    if (id === 'oreno' && room.options.skipOwn && g.current.ownerId === p.id) return reply(cb, { ok: false, error: '내 사전 단어에는 끼어들 수 없어요.' });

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
      case 'fake':
        g.fakes.set(target.id, makeFake(room));
        io.to(target.id).emit('effect', { type: 'fake' });
        break;
      case 'broken':
        io.to(target.id).emit('effect', { type: 'broken', ms: 15000 });
        break;
      case 'oreno':
        g.interrupt = p.id;
        io.to(room.code).emit('interrupt', { playerId: p.id, playerName: p.name });
        break;
      case 'guard':
        g.guarded = true;
        io.to(room.code).emit('guarded', { ownerName: p.name });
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
    if (room.rating && room.rating.open) finishRating(room);
    clearTimeout(room.timer);
    room.state = 'lobby';
    room.game = null;
    room.selections = null;
    room.rating = null;
    for (const p of room.players) resetPlayerForGame(room, p);
    io.to(room.code).emit('backToLobby');
    broadcast(room);
  });

  socket.on('disconnect', () => leave(socket));
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`언어사전 배틀 서버 실행 중: 0.0.0.0:${PORT}`);
});
