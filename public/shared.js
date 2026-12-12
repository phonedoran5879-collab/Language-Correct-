/* 서버(Node)와 브라우저가 함께 쓰는 공용 로직 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LexShared = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const LIMIT_NORMAL = 30;     // 일반 판: 기본문법 최대 30개
  const LIMIT_EXTENDED = 60;   // 확장 옵션: 최대 60개
  const MAX_WORD_LEN = 40;     // 단어 최대 길이
  const MAX_GRAMMAR_LEN = 24;  // 기본문법 문자열 하나의 최대 길이
  const MAX_WORDS = 500;       // 사전당 단어 수 상한

  // 판정 때 떼어 내는 어미·조사 (긴 것부터 검사)
  const ENDINGS = [
    '었습니다', '았습니다', '였습니다', '입니다', '합니다', '습니다', '했다', '한다', '하다',
    '하는', '하고', '하게', '하여', '해서', '이다', '이며', '이고', '에서', '으로', '에게',
    '까지', '부터', '처럼', '보다', '이랑', '다', '를', '을', '가', '은', '는', '의',
    '에', '로', '와', '과', '도', '만', '랑', '요', '고', '며'
  ].sort((a, b) => b.length - a.length);
  const ENDING_SET = new Set(ENDINGS);

  const ITEMS = {
    cut:      { name: '시간 단축', icon: '⏱️', target: 'turn',  harm: true,  desc: '지금 차례인 사람의 남은 시간 -5초' },
    extend:   { name: '시간 연장', icon: '⏳', target: 'self',  harm: false, desc: '내 차례일 때 남은 시간 +5초' },
    ink:      { name: '잉크 폭탄', icon: '🦑', target: 'other', harm: true,  desc: '상대 화면에 잉크를 뿌림 (7초)' },
    seal:     { name: '문법 봉인', icon: '🔒', target: 'other', harm: true,  desc: '이번 제시어 동안 상대의 기본문법 조회 금지' },
    scramble: { name: '글자 뒤섞기', icon: '🌀', target: 'other', harm: true,  desc: '상대에게 이번 제시어를 뒤섞어 보여 줌' },
    steal:    { name: '점수 도둑', icon: '🦝', target: 'other', harm: true,  desc: '상대 점수 5점을 훔침' },
    reverse:  { name: '순서 뒤집기', icon: '🔄', target: 'none',  harm: false, desc: '턴 진행 방향을 반대로' },
    shield:   { name: '방어막', icon: '🛡️', target: 'self',  harm: false, desc: '다음 방해 아이템 1회 막기' },
    double:   { name: '더블 점수', icon: '✨', target: 'self',  harm: false, desc: '다음 정답 점수 2배' },
    hint:     { name: '힌트 쪽지', icon: '📜', target: 'self',  harm: false, desc: '제시어가 어떤 기본문법 조각으로 나뉘는지 보기' }
  };

  const chars = (s) => Array.from(s);

  /** 단어를 기본문법 문자열(중복 허용)로 나눌 수 있으면 조각 배열, 아니면 null */
  function segment(word, grammarStrs) {
    const strs = [...new Set(grammarStrs.filter((s) => s && s.length))];
    const n = word.length;
    const prev = new Array(n + 1).fill(-2);
    const piece = new Array(n + 1);
    prev[0] = -1;
    for (let i = 0; i < n; i++) {
      if (prev[i] === -2) continue;
      for (const s of strs) {
        if (word.startsWith(s, i)) {
          const j = i + s.length;
          if (prev[j] === -2) { prev[j] = i; piece[j] = s; }
        }
      }
    }
    if (prev[n] === -2) return null;
    const out = [];
    for (let j = n; j > 0; j = prev[j]) out.unshift(piece[j]);
    return out;
  }

  /** 사전 정리·검증. usable: 게임에 쓸 수 있는지 (문제 있는 단어는 빠짐) */
  // 그림으로 만든 문자: 유니코드 사용자 정의 영역(U+E000~U+F8FF)의 한 글자 + PNG 이미지
  const GLYPH_START = 0xE000;
  const GLYPH_END = 0xF8FF;
  const GLYPH_MAX_BYTES = 40000;
  const PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
  const isGlyph = (ch) => { const c = ch.codePointAt(0); return c >= GLYPH_START && c <= GLYPH_END && ch.length === 1; };
  function cleanGlyphs(raw, usedChars) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) {
      if (typeof k !== 'string' || !isGlyph(k) || !usedChars.has(k)) continue;
      if (typeof v !== 'string' || v.length > GLYPH_MAX_BYTES || !PNG_RE.test(v)) continue;
      out[k] = v;
    }
    return out;
  }

  function cleanDictionary(raw, limit) {
    const errors = [];
    if (!raw || typeof raw !== 'object') return { ok: false, usable: false, errors: ['사전 형식이 잘못됐어요'], dict: { name: '', grammar: [], words: [] } };
    const name = String(raw.name || '').trim().slice(0, 30);
    if (!name) errors.push('사전 이름이 비어 있어요');

    const grammar = [];
    const seenG = new Set();
    for (const g of Array.isArray(raw.grammar) ? raw.grammar : []) {
      const s = String((g && g.s) || '').trim();
      const m = String((g && g.m) || '').trim().slice(0, 40);
      if (!s) continue;
      if (chars(s).length > MAX_GRAMMAR_LEN) { errors.push(`기본문법 "${s}"이(가) ${MAX_GRAMMAR_LEN}자를 넘어요`); continue; }
      if (seenG.has(s)) { errors.push(`기본문법 "${s}"이(가) 중복돼요`); continue; }
      seenG.add(s);
      grammar.push({ s, m });
    }
    if (!grammar.length) errors.push('기본문법이 하나도 없어요');
    if (grammar.length > limit) errors.push(`기본문법이 ${grammar.length}개예요 (이 판은 최대 ${limit}개)`);

    const strs = grammar.map((g) => g.s);
    const words = [];
    const seenW = new Set();
    for (const x of Array.isArray(raw.words) ? raw.words : []) {
      const w = String((x && x.w) || '').trim().replace(/\s+/g, ' ');
      const m = String((x && x.m) || '').trim().slice(0, 200);
      const answers = Array.isArray(x && x.answers) ? x.answers.map(v => String(v || '').trim()).filter(Boolean).slice(0, 20) : [];
      if (!w) continue;
      if (seenW.has(w)) { errors.push(`단어 "${w}"이(가) 중복돼요`); continue; }
      if (chars(w).length > MAX_WORD_LEN) { errors.push(`단어 "${w}"이(가) ${MAX_WORD_LEN}자를 넘어요`); continue; }
      if (!m) { errors.push(`단어 "${w}"의 뜻이 비어 있어요`); continue; }
      const pieces = segment(w.replace(/\s+/g, ''), strs);
      if (!pieces) { errors.push(`단어 "${w}"은(는) 기본문법만으로 만들 수 없어요`); continue; }
      seenW.add(w);
      words.push({ w, m, answers, pieces });
      if (words.length >= MAX_WORDS) break;
    }
    if (!words.length) errors.push('쓸 수 있는 단어가 없어요');

    const used = new Set(chars(grammar.map((g) => g.s).join('')).filter(isGlyph));
    const glyphs = cleanGlyphs(raw.glyphs, used);
    const usable = !!name && grammar.length > 0 && grammar.length <= limit && words.length > 0;
    return { ok: errors.length === 0, usable, errors, dict: { name, grammar, words, glyphs } };
  }

  function tokens(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  function stripEnding(t) {
    for (let pass = 0; pass < 2; pass++) {
      let changed = false;
      for (const e of ENDINGS) {
        if (t.endsWith(e) && chars(t).length - chars(e).length >= 2) {
          t = t.slice(0, t.length - e.length);
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }
    return t;
  }

  /** 어미·조사를 뗀 2글자 이상 키워드 목록 */
  function keywords(text) {
    return tokens(text)
      .filter((t) => !ENDING_SET.has(t))
      .map(stripEnding)
      .filter((t) => chars(t).length >= 2);
  }

  /** 두 문자열에서 연속으로 같은 글자가 가장 길게 이어지는 길이 */
  function longestCommon(a, b) {
    const ca = chars(a), cb = chars(b);
    let best = 0;
    const prev = new Array(cb.length + 1).fill(0);
    for (let i = 1; i <= ca.length; i++) {
      let diag = 0;
      for (let j = 1; j <= cb.length; j++) {
        const tmp = prev[j];
        prev[j] = ca[i - 1] === cb[j - 1] ? diag + 1 : 0;
        if (prev[j] > best) best = prev[j];
        diag = tmp;
      }
    }
    return best;
  }

  /** 정답에 필요한 최소 일치 글자 수: 어미를 뗀 키워드가 4글자 이상이면 3글자, 아니면 2글자 */
  const needFor = (key) => (chars(key).length >= 4 ? 3 : 2);

  /**
   * 정답 판정 (자세히)
   * 본래 뜻(또는 추가 정답)의 키워드와 어미·조사를 뗀 답이 연속으로 겹치는 길이를 재서
   * 필요한 글자 수 이상이면 정답. 가장 길게 겹친 글자 수(len)를 함께 돌려줌.
   */
  function judgeDetail(answer, meaning) {
    // 답은 어미를 뗀 형태와 그대로의 형태를 둘 다 비교 (본래 뜻 쪽은 이미 어미가 빠져 있어 어미로 점수가 부풀지 않음)
    const rawAns = tokens(answer).filter((t) => !ENDING_SET.has(t));
    const ans = [...new Set([...keywords(answer), ...rawAns])];
    const meanings = (Array.isArray(meaning) ? meaning : [meaning]).filter(Boolean);
    const keys = meanings.flatMap((v) => keywords(v));
    if (!keys.length) {
      // 뜻이 너무 짧아 키워드가 없을 때(예: "가다"): 뜻 전체가 그대로 들어 있으면 정답
      const compact = (x) => tokens(x).join('');
      const a = compact(answer);
      for (const v of meanings) {
        const m = compact(v);
        if (m.length > 0 && a.includes(m)) return { ok: true, len: chars(m).length };
      }
      return { ok: false, len: 0 };
    }
    let best = 0;
    for (const k of keys) {
      const need = needFor(k);
      for (const a of ans) {
        const n = longestCommon(k, a);
        if (n >= need && n > best) best = n;
      }
    }
    return { ok: best > 0, len: best };
  }
  const judge = (answer, meaning) => judgeDetail(answer, meaning).ok;

  /** 맞힌 글자 수에 따른 점수: 2글자 10점, 그 뒤로 한 글자 늘 때마다 +6, +7, +8 … 점점 더 많이 */
  function letterPoints(n) {
    let p = 10;
    for (let k = 3; k <= n; k++) p += k + 3;
    return p;
  }

  return {
    LIMIT_NORMAL, LIMIT_EXTENDED, MAX_WORD_LEN, MAX_GRAMMAR_LEN, MAX_WORDS,
    ITEMS, segment, cleanDictionary, keywords, judge, judgeDetail, letterPoints, longestCommon, chars,
    isGlyph, GLYPH_START, GLYPH_END, PNG_RE
  };
});
