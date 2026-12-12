/* 배경음악
 * - 기본: 브라우저에서 실시간으로 만드는 신나는 뽕짝 (저작권 걱정 없음)
 * - 방장 설정: 업로드한 mp3/mp4 파일 또는 유튜브 링크 (반복 재생)
 */

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------- 뽕짝 작곡 ----------------
// 8마디 × 8분음표. 숫자 = 음 높이(MIDI), '-' = 앞 음 늘이기, null = 쉼표
// 음계는 뽕짝 특유의 요나누키 단음계(라 시 도 미 파)
const MELODY = [
  76, '-', 77, 76, 72, '-', 71, 72,
  69, '-', '-', '-', 64, 69, 71, 72,
  77, '-', 76, 77, 81, '-', 77, 76,
  76, '-', '-', '-', 72, 71, 72, 76,
  71, '-', 72, 71, 68, '-', 64, '-',
  64, 65, 68, 71, 76, '-', 74, 71,
  72, '-', 71, 69, 71, 72, 76, '-',
  69, '-', '-', '-', null, 76, 77, 76
];
// 마디별 화음: Am Am Dm Am E7 E7 Am Am
const CHORDS = [
  { bass: 45, tones: [57, 60, 64] },
  { bass: 45, tones: [57, 60, 64] },
  { bass: 50, tones: [57, 62, 65] },
  { bass: 45, tones: [57, 60, 64] },
  { bass: 52, tones: [56, 59, 62] },
  { bass: 52, tones: [56, 59, 64] },
  { bass: 45, tones: [57, 60, 64] },
  { bass: 45, tones: [57, 60, 64] }
];

class Trot {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.tempo = 140;
    this.playing = false;
    this.timer = null;
    // 드럼용 흰 소음
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.12;
    this.timer = setInterval(() => this.tick(), 25);
  }

  stop() {
    this.playing = false;
    clearInterval(this.timer);
  }

  tick() {
    const s16 = 60 / this.tempo / 4;
    while (this.next < this.ctx.currentTime + 0.2) {
      this.schedule(this.step, this.next, s16);
      this.next += s16;
      this.step = (this.step + 1) % (16 * 16); // 16마디 반복
    }
  }

  schedule(step, t, s16) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const ch = CHORDS[bar % 8];
    const second = bar >= 8; // 뒤 8마디는 더 화려하게

    // 쿵 쿵 쿵 쿵 (4분음표 킥)
    if (s % 4 === 0) this.kick(t);
    // 짝! (2·4박 박수)
    if (s === 4 || s === 12) this.clap(t);
    // 츠 츠 (하이햇)
    if (s % 4 === 2) this.hat(t, 0.13, 0.11);
    else if (s % 2 === 1) this.hat(t, 0.03, 0.05);
    // 뒷박 베이스 (뽕짝 특유의 둥-짝)
    if (s % 4 === 2) this.bass(ch.bass, t, s16 * 1.6);
    if (s % 4 === 3 && second) this.bass(ch.bass + 12, t, s16 * 0.8, 0.12);
    // 오르간 화음 찌르기
    if (s % 4 === 2) this.stab(ch.tones, t, s16 * 1.2);
    // 뒷부분 아르페지오
    if (second) {
      const arp = [...ch.tones, ch.tones[0] + 12];
      this.arp(arp[s % 4] + 12, t, s16 * 0.9);
    }
    // 멜로디 (8분음표)
    if (s % 2 === 0) {
      const i = (bar % 8) * 8 + s / 2;
      const m = MELODY[i];
      if (typeof m === 'number') {
        let n = 1;
        while (MELODY[i + n] === '-' && (i + n) % 64 !== 0) n++;
        this.lead(m, t, n * s16 * 2 - 0.02, second);
      }
    }
    // 8마디 끝 필인
    if (bar % 8 === 7 && s >= 12) this.tom(200 - (s - 12) * 25, t);
  }

  env(g, t, peak, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  kick(t) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this.env(g, t, 0.72, 0.003, 0.26);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.3);
  }

  tom(f, t) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.15);
    this.env(g, t, 0.4, 0.003, 0.17);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.2);
  }

  noiseHit(t, type, freq, q, peak, dur) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, peak, 0.002, dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  clap(t) {
    for (const off of [0, 0.011, 0.022]) this.noiseHit(t + off, 'bandpass', 1400, 0.9, 0.45, off === 0.022 ? 0.16 : 0.02);
  }

  hat(t, peak, dur) { this.noiseHit(t, 'highpass', 7500, 0.7, peak, dur); }

  bass(m, t, dur, vol = 0.22) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(m - 12);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(300, t + dur);
    const g = c.createGain();
    this.env(g, t, vol, 0.005, dur);
    o.connect(f).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  stab(tones, t, dur) {
    const c = this.ctx;
    const g = c.createGain();
    this.env(g, t, 0.06, 0.004, dur);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2200;
    f.connect(g).connect(this.out);
    for (const m of tones) {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = mtof(m);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  arp(m, t, dur) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = mtof(m);
    const g = c.createGain();
    this.env(g, t, 0.05, 0.003, dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // 아코디언/신시사이저 느낌의 리드: 반음 아래에서 미끄러져 올라가는 꺾기 + 비브라토
  lead(m, t, dur, bright) {
    const c = this.ctx;
    const f = mtof(m);
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(bright ? 0.15 : 0.13, t + 0.012);
    out.gain.setValueAtTime(bright ? 0.15 : 0.13, t + Math.max(0.02, dur - 0.05));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = bright ? 3400 : 2600;
    lp.Q.value = 1.2;
    lp.connect(out).connect(this.out);
    const lfo = c.createOscillator();
    lfo.frequency.value = 6.2;
    const lfoGain = c.createGain();
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(dur > 0.3 ? 14 : 4, t + Math.min(0.25, dur));
    lfo.connect(lfoGain);
    const types = bright ? ['sawtooth', 'square'] : ['sawtooth', 'sawtooth'];
    [-9, 9].forEach((det, i) => {
      const o = c.createOscillator();
      o.type = types[i];
      o.detune.value = det;
      o.frequency.setValueAtTime(mtof(m - 1), t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.055);
      lfoGain.connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    });
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }
}

// ---------------- 유튜브 ----------------
let ytApi = null;
function loadYouTubeApi() {
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('유튜브 플레이어를 불러오지 못했어요.')); };
    document.head.appendChild(s);
  });
  return ytApi;
}

/** 유튜브 주소에서 영상 ID(11자) 뽑기 */
export function parseYouTubeId(url) {
  const s = String(url || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

// ---------------- 플레이어 ----------------
export function createMusic({ onError } = {}) {
  let ctx = null;
  let master = null;
  let trot = null;
  let audio = null;
  let yt = null;
  let current = null;      // { kind: 'default'|'file'|'youtube', key }
  let personal = 0.5;      // 내 배경음악 볼륨 (0~1)
  let hostVol = 1;         // 방장이 정한 볼륨 (0~1)
  let unlocked = false;
  let wanted = null;       // 잠금 해제 전에 요청된 곡

  const effective = () => (current && current.kind === 'default' ? personal : personal * hostVol);

  function ensureCtx() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = 0;
    comp.connect(master).connect(ctx.destination);
    trot = new Trot(ctx, comp);
    return ctx;
  }

  function applyVolume() {
    const v = effective();
    if (master) master.gain.setTargetAtTime(current && current.kind === 'default' ? v * 0.9 : 0, ctx.currentTime, 0.05);
    if (audio) audio.volume = Math.min(1, v);
    if (yt && yt.setVolume) { try { yt.setVolume(Math.round(v * 100)); } catch { /* 무시 */ } }
  }

  function stopAll() {
    if (trot) trot.stop();
    if (master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; }
    if (yt) { try { yt.destroy(); } catch { /* 무시 */ } yt = null; }
    const holder = document.getElementById('yt-holder');
    if (holder) holder.innerHTML = '';
  }

  function fail(msg) {
    if (onError) onError(msg);
    play({ kind: 'default' });
  }

  function play(src) {
    if (!unlocked) { wanted = src; return; }
    const key = src.kind === 'file' ? src.url : src.kind === 'youtube' ? src.videoId : src.kind;
    if (current && current.kind === src.kind && current.key === key) { applyVolume(); return; }
    stopAll();
    current = { kind: src.kind, key };
    if (src.kind === 'off') return;
    if (src.kind === 'default') {
      ensureCtx();
      if (ctx.state === 'suspended') ctx.resume();
      trot.start();
      applyVolume();
      return;
    }
    if (src.kind === 'file') {
      audio = new Audio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.src = src.url;
      audio.volume = Math.min(1, effective());
      audio.onerror = () => { if (current && current.key === key) fail('음악 파일을 재생하지 못해서 기본 뽕짝으로 바꿨어요.'); };
      audio.play().catch(() => { /* 아직 소리 허용 전이면 다음 클릭 때 재생 */ });
      return;
    }
    if (src.kind === 'youtube') {
      let holder = document.getElementById('yt-holder');
      if (!holder) {
        holder = document.createElement('div');
        holder.id = 'yt-holder';
        document.body.appendChild(holder);
      }
      holder.innerHTML = '<div id="yt-player"></div>';
      loadYouTubeApi().then((YT) => {
        if (!current || current.key !== key) return;
        yt = new YT.Player('yt-player', {
          width: 320,
          height: 180,
          videoId: src.videoId,
          playerVars: { autoplay: 1, controls: 0, loop: 1, playlist: src.videoId, playsinline: 1, disablekb: 1, rel: 0 },
          events: {
            onReady: (e) => { applyVolume(); e.target.playVideo(); },
            onStateChange: (e) => { if (e.data === 0) e.target.playVideo(); },
            onError: () => { if (current && current.key === key) fail('이 유튜브 영상은 다른 사이트에서 재생할 수 없게 막혀 있어서 기본 뽕짝으로 바꿨어요.'); }
          }
        });
      }).catch((e) => fail(e.message + ' 기본 뽕짝으로 바꿨어요.'));
    }
  }

  // 브라우저는 사용자가 한 번 클릭해야 소리를 낼 수 있음
  function unlock() {
    if (unlocked) {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      if (audio && audio.paused) audio.play().catch(() => {});
      return;
    }
    unlocked = true;
    ensureCtx();
    ctx.resume();
    play(wanted || { kind: 'default' });
    wanted = null;
  }

  return {
    unlock,
    playDefault: () => play({ kind: 'default' }),
    playFile: (url) => play({ kind: 'file', url }),
    playYouTube: (videoId) => play({ kind: 'youtube', videoId }),
    stop: () => play({ kind: 'off' }),
    setPersonalVolume: (v) => { personal = Math.max(0, Math.min(1, v)); applyVolume(); },
    setHostVolume: (v) => { hostVol = Math.max(0, Math.min(1, v)); applyVolume(); },
    get kind() { return current ? current.kind : null; }
  };
}
export { Trot };
