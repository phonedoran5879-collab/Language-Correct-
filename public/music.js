/* 배경음악
 * - 기본: 브라우저에서 실시간으로 만드는 신나는 BGM (저작권 걱정 없음)
 * - 방장 설정: 업로드한 mp3/mp4 파일 또는 유튜브 링크 (반복 재생)
 */

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------------- 작곡: 퓨처펑크 / 시티팝 그루브 ----------------
// 16마디 반복. A(0~7): Fmaj7 → G7 → Em7 → Am7 × 2 / B(8~15): 재즈풍 9·13화음
const CHORDS = [
  { bass: 41, v: [53, 57, 60, 64] }, // Fmaj7
  { bass: 43, v: [55, 59, 62, 65] }, // G7
  { bass: 40, v: [52, 55, 59, 62] }, // Em7
  { bass: 45, v: [55, 57, 60, 64] }, // Am7
  { bass: 41, v: [53, 57, 60, 64] },
  { bass: 43, v: [55, 59, 62, 65] },
  { bass: 40, v: [52, 55, 59, 62] },
  { bass: 45, v: [55, 57, 60, 64] },
  { bass: 38, v: [53, 57, 60, 64] }, // Dm9
  { bass: 43, v: [53, 57, 59, 64] }, // G13
  { bass: 36, v: [55, 59, 62, 64] }, // Cmaj9
  { bass: 45, v: [55, 58, 61, 64] }, // A7(b9)
  { bass: 38, v: [53, 57, 60, 65] }, // Dm7
  { bass: 40, v: [52, 56, 59, 62] }, // E7
  { bass: 45, v: [55, 59, 60, 64] }, // Am9
  { bass: 43, v: [55, 59, 62, 67] }  // G
];
// 리드 멜로디: 마디마다 8분음표 8칸 (숫자=음, '-'=늘이기, null=쉼)
const HOOK = [
  [76, '-', 79, '-', 81, '-', 79, 76],
  [74, '-', '-', '-', 71, '-', 74, '-'],
  [76, '-', 79, '-', 83, '-', 81, 79],
  [81, '-', '-', '-', '-', '-', null, null],
  [76, '-', 79, '-', 81, '-', 84, 83],
  [79, '-', '-', '-', 74, '-', 77, '-'],
  [76, '-', 79, '-', 83, '-', 86, '-'],
  [84, '-', '-', '-', 81, '-', 79, '-'],
  [77, '-', 76, 74, 72, '-', 74, '-'],
  [71, '-', 74, '-', 79, '-', '-', '-'],
  [76, 79, 84, '-', 83, '-', 79, '-'],
  [81, '-', 79, '-', 76, '-', 73, '-'],
  [74, '-', 77, '-', 81, '-', 77, '-'],
  [80, '-', '-', '-', 76, '-', 74, '-'],
  [72, '-', 76, '-', 81, '-', '-', '-'],
  [79, '-', 77, '-', 74, '-', 71, '-']
];
// 펑키한 16분음표 베이스: [칸, 음정 차이, 길이(16분음표)]
const BASS = [[0, 0, 2], [3, 12, 1], [6, 0, 1], [8, 0, 2], [10, 12, 1], [11, 10, 1], [14, 7, 2]];

function makeImpulse(ctx, secs, decay) {
  const len = Math.floor(ctx.sampleRate * secs);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

class Groove {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.tempo = 120;
    this.intensity = 0; // 0 기본, 1 콤보 달아오름, 2 피버
    this.playing = false;
    this.timer = null;
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // 공간감: 리버브 + 딜레이
    this.verb = ctx.createConvolver();
    this.verb.buffer = makeImpulse(ctx, 2.2, 3);
    const verbGain = ctx.createGain();
    verbGain.gain.value = 0.22;
    this.verb.connect(verbGain).connect(out);
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = (60 / this.tempo) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createGain();
    dl.gain.value = 0.25;
    const dlf = ctx.createBiquadFilter();
    dlf.type = 'highpass';
    dlf.frequency.value = 500;
    this.delay.connect(fb).connect(this.delay);
    this.delay.connect(dlf).connect(dl).connect(out);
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
      this.step = (this.step + 1) % (16 * 16);
    }
  }

  // 여러 소리에 보낼 출력: 원음 + 리버브 + (선택) 딜레이
  send(node, verb = 0.6, delay = false) {
    node.connect(this.out);
    if (verb) { const g = this.ctx.createGain(); g.gain.value = verb; node.connect(g).connect(this.verb); }
    if (delay) node.connect(this.delay);
  }

  schedule(step, t, s16) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const ch = CHORDS[bar];
    const I = this.intensity;
    const B = bar >= 8;

    // 드럼
    if (s % 4 === 0) this.kick(t);
    if (s === 4 || s === 12) this.clap(t);
    if (s % 4 === 2) this.hat(t, I >= 2 ? 0.16 : 0.09, I >= 2 ? 0.18 : 0.05);
    else if (I >= 1 && s % 2 === 1) this.hat(t, 0.035, 0.03);
    if (bar % 8 === 7 && s >= 12 && I >= 1) this.clap(t, 0.25 + (s - 12) * 0.06);
    if (s === 0 && bar % 4 === 0) this.crash(t, bar === 0 ? 0.05 : 0.08);

    // 마디 시작: 패드 화음 (킥마다 숨 쉬듯 눌리는 사이드체인 느낌)
    if (s === 0) this.pad(ch.v, t, s16 * 16, I);

    // 베이스
    for (const [st, off, len] of BASS) if (st === s) this.bass(ch.bass + off, t, s16 * len * 0.9);

    // 아르페지오 (콤보 이상)
    if (I >= 1) {
      const arp = [...ch.v, ch.v[1] + 12];
      const order = [0, 2, 1, 3, 4, 3, 1, 2];
      this.pluck(arp[order[s % 8]] + 12, t, s16 * 0.9);
    }
    // 피버: 뒷박 코드 찌르기
    if (I >= 2 && (s === 3 || s === 6 || s === 11 || s === 14)) this.stab(ch.v, t, s16 * 1.2);

    // 리드: B파트, A파트 뒷부분, 또는 달아오르면 항상
    const leadOn = B || bar % 8 >= 4 || I >= 1;
    if (leadOn && s % 2 === 0) {
      const line = HOOK[bar];
      const i = s / 2;
      const m = line[i];
      if (typeof m === 'number') {
        let n = 1;
        while (i + n < 8 && line[i + n] === '-') n++;
        this.lead(m, t, n * s16 * 2 - 0.03, I);
      }
    }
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
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.09);
    this.env(g, t, 0.85, 0.002, 0.3);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.35);
    // 어택 클릭
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const cg = c.createGain();
    this.env(cg, t, 0.12, 0.001, 0.012);
    src.connect(f).connect(cg).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.03);
  }

  noiseHit(t, type, freq, q, peak, dur, verb = 0) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, peak, 0.002, dur);
    src.connect(f).connect(g);
    this.send(g, verb);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  clap(t, vol = 0.42) {
    this.noiseHit(t, 'bandpass', 1800, 0.8, vol * 0.5, 0.012);
    this.noiseHit(t + 0.012, 'bandpass', 1700, 0.8, vol * 0.5, 0.012);
    this.noiseHit(t + 0.024, 'bandpass', 1500, 0.7, vol, 0.2, 0.9);
    // 스네어 몸통
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(230, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    const g = c.createGain();
    this.env(g, t, vol * 0.35, 0.002, 0.1);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.15);
  }

  hat(t, peak, dur) { this.noiseHit(t, 'highpass', 8500, 0.6, peak, dur); }

  crash(t, peak) { this.noiseHit(t, 'highpass', 5000, 0.4, peak, 1.4, 0.8); }

  bass(m, t, dur) {
    const c = this.ctx;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(220, t + Math.max(0.08, dur));
    const g = c.createGain();
    this.env(g, t, 0.2, 0.004, dur);
    f.connect(g).connect(this.out);
    for (const [type, det] of [['sawtooth', 0], ['square', -1200]]) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = mtof(m);
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  pad(notes, t, dur, I) {
    const c = this.ctx;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = I >= 2 ? 3200 : I >= 1 ? 2200 : 1500;
    const g = c.createGain();
    const base = 0.05;
    g.gain.setValueAtTime(0.0001, t);
    // 박마다 킥에 눌렸다가 부풀어 오르는 펌핑
    const beat = dur / 4;
    for (let b = 0; b < 4; b++) {
      const bt = t + b * beat;
      g.gain.setValueAtTime(base * 0.15, bt);
      g.gain.linearRampToValueAtTime(base, bt + beat * 0.55);
    }
    g.gain.setValueAtTime(base, t + dur - 0.03);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    f.connect(g);
    this.send(g, 0.8);
    for (const m of notes) {
      for (const det of [-11, 11]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.1);
      }
    }
  }

  pluck(m, t, dur) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'square';
    o.frequency.value = mtof(m);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.12);
    const g = c.createGain();
    this.env(g, t, 0.035, 0.002, dur);
    o.connect(f).connect(g);
    this.send(g, 0.5, true);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  stab(notes, t, dur) {
    const c = this.ctx;
    const g = c.createGain();
    this.env(g, t, 0.05, 0.003, dur);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1600;
    f.Q.value = 0.7;
    f.connect(g);
    this.send(g, 0.6, true);
    for (const m of notes) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(m + 12);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  // 반짝이는 신스 리드 (꺾기·비브라토 없이 깔끔하게)
  lead(m, t, dur, I) {
    const c = this.ctx;
    const out = c.createGain();
    const peak = I >= 2 ? 0.075 : 0.06;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    out.gain.exponentialRampToValueAtTime(peak * 0.7, t + 0.12);
    out.gain.setValueAtTime(peak * 0.7, t + Math.max(0.13, dur - 0.04));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(I >= 2 ? 6500 : 5000, t);
    f.frequency.exponentialRampToValueAtTime(I >= 2 ? 2600 : 1800, t + 0.25);
    f.connect(out);
    this.send(out, 0.7, true);
    [['square', -6], ['sawtooth', 6], ['triangle', 1200]].forEach(([type, det]) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = mtof(m);
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.12);
    });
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
  let groove = null;
  let audio = null;
  let yt = null;
  let current = null;      // { kind: 'default'|'file'|'youtube', key }
  let personal = 0.5;      // 내 배경음악 볼륨 (0~1)
  let hostVol = 1;         // 방장이 정한 볼륨 (0~1)
  let unlocked = false;
  let intensity = 0;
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
    groove = new Groove(ctx, comp);
    groove.intensity = intensity;
    return ctx;
  }

  function applyVolume() {
    const v = effective();
    if (master) master.gain.setTargetAtTime(current && current.kind === 'default' ? v * 0.9 : 0, ctx.currentTime, 0.05);
    if (audio) audio.volume = Math.min(1, v);
    if (yt && yt.setVolume) { try { yt.setVolume(Math.round(v * 100)); } catch { /* 무시 */ } }
  }

  function stopAll() {
    if (groove) groove.stop();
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
      groove.start();
      applyVolume();
      return;
    }
    if (src.kind === 'file') {
      audio = new Audio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.src = src.url;
      audio.volume = Math.min(1, effective());
      audio.onerror = () => { if (current && current.key === key) fail('음악 파일을 재생하지 못해서 기본 BGM으로 바꿨어요.'); };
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
            onError: () => { if (current && current.key === key) fail('이 유튜브 영상은 다른 사이트에서 재생할 수 없게 막혀 있어서 기본 BGM으로 바꿨어요.'); }
          }
        });
      }).catch((e) => fail(e.message + ' 기본 BGM으로 바꿨어요.'));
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
    setIntensity: (n) => { intensity = n; if (groove) groove.intensity = n; },
    get kind() { return current ? current.kind : null; }
  };
}
export { Groove };
