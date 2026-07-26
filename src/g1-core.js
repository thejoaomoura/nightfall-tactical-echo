/* ════════════════════════════════════════════════════════════════════
   NIGHTFALL — Tactical Echo
   Parte 1/3 · Config · Mapa · Áudio · Input
   ════════════════════════════════════════════════════════════════════ */

const GFX = JSON.parse(document.getElementById('gfx').textContent);
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = n => (Math.random() * n) | 0;
const pick = a => a[(Math.random() * a.length) | 0];
/* menor diferença angular com sinal, em [-PI,PI] */
const angDelta = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const damp = (cur, tgt, rate, dt) => lerp(cur, tgt, 1 - Math.exp(-rate * dt));

/* ───────────────────────── ARMAS ─────────────────────────
   dps ≈ dmg × pellets × rps.  noise = raio audível em unidades de mundo. */
const WEAPONS = {
  smg:     { name: 'SMG-9 VIPER',   icon: 'w_smg',     dmg: 9,  pellets: 1, rps: 11.5, range: 11.5, spread: 0.055, mag: 32, reload: 1.5, pen: 0.25, noise: 13, kick: 0.055, tracer: 0.10 },
  rifle:   { name: 'AR-4 SENTINEL', icon: 'w_rifle',   dmg: 16, pellets: 1, rps: 8.2,  range: 15.0, spread: 0.034, mag: 30, reload: 1.8, pen: 0.40, noise: 15, kick: 0.085, tracer: 0.11 },
  sniper:  { name: 'DMR LONGSIGHT', icon: 'w_sniper',  dmg: 64, pellets: 1, rps: 0.95, range: 22.0, spread: 0.006, mag: 5,  reload: 2.4, pen: 0.75, noise: 21, kick: 0.34,  tracer: 0.22 },
  lmg:     { name: 'LMG-7 BASTION', icon: 'w_lmg',     dmg: 12, pellets: 1, rps: 10.5, range: 13.0, spread: 0.072, mag: 60, reload: 3.2, pen: 0.35, noise: 16, kick: 0.062, tracer: 0.10 },
  shotgun: { name: 'SG-12 BREACH',  icon: 'w_shotgun', dmg: 11, pellets: 8, rps: 1.25, range: 8.0,  spread: 0.20,  mag: 6,  reload: 2.6, pen: 0.20, noise: 18, kick: 0.30,  tracer: 0.14 }
};

/* ───────────────────────── OPERADORES ───────────────────────── */
const HEROES = [
  { id: 'scout', name: 'LYNX', role: 'BATEDOR', weapon: 'smg', icon: 'a_scout',
    hp: 90, armor: 30, speed: 5.7, noiseMul: 0.72, cone: 1.36, sight: 13.0, periph: 3.6,
    ab: { key: 'teamHeal', name: 'PULSO VITAL', cd: 16, dur: 3.0, radius: 8, heal: 60, txt: 'Cura você e aliados próximos ao longo de 3s' },
    perk: 'Mais rápido e mais silencioso. Cone largo para varrer flancos.' },

  { id: 'sniper', name: 'VIGIL', role: 'ATIRADOR', weapon: 'sniper', icon: 'a_sniper',
    hp: 80, armor: 25, speed: 4.6, noiseMul: 0.82, cone: 0.72, sight: 20.0, periph: 3.0,
    ab: { key: 'bandage', name: 'BANDAGEM', cd: 14, dur: 2.5, heal: 50, quiet: 5.0, txt: 'Cura rápida e reduz seu ruído por 5s' },
    perk: 'Alcance extremo, cone estreito. Um tiro decide a troca.' },

  { id: 'trooper', name: 'ATLAS', role: 'ASSALTO', weapon: 'rifle', icon: 'a_trooper',
    hp: 115, armor: 45, speed: 5.0, noiseMul: 1.0, cone: 1.15, sight: 15.0, periph: 3.4,
    ab: { key: 'pulse', name: 'KIT DE CAMPO', cd: 17, radius: 6.5, heal: 45, txt: 'Cura instantânea em área para o esquadrão' },
    perk: 'Equilíbrio total. Nenhuma fraqueza, nenhum exagero.' },

  { id: 'tank', name: 'BULWARK', role: 'COURAÇA', weapon: 'lmg', icon: 'a_tank',
    hp: 170, armor: 95, speed: 4.05, noiseMul: 1.35, cone: 1.0, sight: 12.0, periph: 3.2,
    ab: { key: 'shield', name: 'ESCUDO BALÍSTICO', cd: 22, dur: 6.0, shield: 130, txt: 'Barreira que absorve 130 de dano por 6s' },
    perk: 'Absurdamente resistente — e absurdamente barulhento.' },

  { id: 'ambusher', name: 'REAPER', role: 'EMBOSCADOR', weapon: 'shotgun', icon: 'a_ambusher',
    hp: 100, armor: 40, speed: 5.2, noiseMul: 0.55, cone: 1.62, sight: 9.5, periph: 4.2,
    ab: { key: 'stim', name: 'ESTIMULANTE', cd: 15, dur: 4.0, heal: 35, spd: 0.6, txt: 'Cura e +60% de velocidade por 4s' },
    perk: 'Quase mudo. Devastador a queima-roupa, inútil de longe.' }
];

const MODES = [
  { id: 'solo', name: 'SOLO', teams: 15, per: 1, desc: 'Todos contra todos. 15 operadores, um sobrevivente.' },
  { id: 'tdm',  name: 'ESQUADRÃO 3v3', teams: 5, per: 3, desc: '5 esquadrões de 3. Elimine todos os rivais.' },
  { id: 'duo',  name: 'DUPLAS', teams: 6, per: 2, desc: '6 duplas numa arena apertada. Ritmo acelerado.' },
  { id: 'br',   name: 'ZONA CRÍTICA', teams: 5, per: 3, desc: 'Esquadrões + zona que encolhe. Sem lugar para se esconder.' }
];

const TEAM_COL = [0x42e8ff, 0xff4d5e, 0x5dff9b, 0xffb23f, 0xc47bff, 0xff7bd5, 0x7bffe8, 0xffe87b,
                  0x9bff5d, 0x5d9bff, 0xff9b5d, 0xd45dff, 0x5dffd4, 0xffd45d, 0xa8b4c0];
const CREST = ['c_0', 'c_1', 'c_2', 'c_3', 'c_4'];
const BOT_NAMES = ['KRAIT', 'ONYX', 'RAVEN', 'HALO', 'DRIFT', 'SABLE', 'ECHO', 'NOMAD', 'CIPHER', 'VULTURE',
  'JOLT', 'MIRAGE', 'TALON', 'HUSK', 'WRAITH', 'PYRE', 'STATIC', 'GHOST', 'FANG', 'RELIC'];

/* ───────────────────────── MAPA ─────────────────────────
   Grade de tiles.  0 = chão · 1 = parede alta · 2 = engradado (cobertura baixa)
   Ambos 1 e 2 bloqueiam movimento E linha de visão. */
const TILE = 2.0;
const MAP = { w: 0, h: 0, g: null, rooms: [], spawns: [] };

const idx = (i, j) => j * MAP.w + i;
const inBounds = (i, j) => i >= 0 && j >= 0 && i < MAP.w && j < MAP.h;
const solidIJ = (i, j) => !inBounds(i, j) || MAP.g[idx(i, j)] !== 0;
const solidXZ = (x, z) => solidIJ((x / TILE) | 0, (z / TILE) | 0);
const tileCX = i => (i + 0.5) * TILE;

function genMap(w, h, roomCount) {
  MAP.w = w; MAP.h = h;
  MAP.g = new Uint8Array(w * h).fill(1);
  MAP.rooms = []; MAP.spawns = [];

  const carveRect = (x, y, rw, rh) => {
    for (let j = y; j < y + rh; j++)
      for (let i = x; i < x + rw; i++)
        if (i > 0 && j > 0 && i < w - 1 && j < h - 1) MAP.g[idx(i, j)] = 0;
  };

  /* 1 — salas retangulares sem sobreposição */
  let guard = roomCount * 30;
  while (MAP.rooms.length < roomCount && guard-- > 0) {
    const rw = 4 + randi(7), rh = 4 + randi(7);
    const x = 2 + randi(w - rw - 4), y = 2 + randi(h - rh - 4);
    let ok = true;
    for (const r of MAP.rooms)
      if (x < r.x + r.w + 2 && x + rw + 2 > r.x && y < r.y + r.h + 2 && y + rh + 2 > r.y) { ok = false; break; }
    if (!ok) continue;
    MAP.rooms.push({ x, y, w: rw, h: rh, cx: (x + rw / 2) | 0, cy: (y + rh / 2) | 0 });
    carveRect(x, y, rw, rh);
  }

  /* 2 — corredores em L de 2 tiles ligando salas em cadeia + laços extras */
  const corridor = (a, b) => {
    const horizFirst = Math.random() < 0.5;
    const hx = (x0, x1, y) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) carveRect(x, y, 1, 2); };
    const vy = (y0, y1, x) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) carveRect(x, y, 2, 1); };
    if (horizFirst) { hx(a.cx, b.cx, a.cy); vy(a.cy, b.cy, b.cx); }
    else { vy(a.cy, b.cy, a.cx); hx(a.cx, b.cx, b.cy); }
  };
  MAP.rooms.sort((p, q) => (p.cx + p.cy) - (q.cx + q.cy));
  for (let i = 1; i < MAP.rooms.length; i++) corridor(MAP.rooms[i - 1], MAP.rooms[i]);
  for (let k = 0, extra = Math.max(3, (MAP.rooms.length / 3) | 0); k < extra; k++)
    corridor(pick(MAP.rooms), pick(MAP.rooms));

  /* 3 — moldura sólida garantida */
  for (let i = 0; i < w; i++) { MAP.g[idx(i, 0)] = 1; MAP.g[idx(i, h - 1)] = 1; }
  for (let j = 0; j < h; j++) { MAP.g[idx(0, j)] = 1; MAP.g[idx(w - 1, j)] = 1; }

  /* 4 — engradados de cobertura dentro das salas (nunca vedando passagem) */
  for (const r of MAP.rooms) {
    if (r.w < 5 || r.h < 5) continue;
    const n = 1 + randi(3);
    for (let k = 0; k < n; k++) {
      const i = r.x + 1 + randi(r.w - 2), j = r.y + 1 + randi(r.h - 2);
      if (MAP.g[idx(i, j)] !== 0) continue;
      MAP.g[idx(i, j)] = 2;
      if (!floodOk()) MAP.g[idx(i, j)] = 0;   /* desfaz se partiu o mapa */
    }
  }

  /* 5 — pontos de nascimento: centros de sala mais afastados entre si */
  const cand = MAP.rooms.filter(r => MAP.g[idx(r.cx, r.cy)] === 0)
    .map(r => ({ x: tileCX(r.cx), z: tileCX(r.cy) }));
  while (cand.length && MAP.spawns.length < 24) {
    let best = 0, bd = -1;
    for (let i = 0; i < cand.length; i++) {
      let d = 1e9;
      for (const s of MAP.spawns) d = Math.min(d, (cand[i].x - s.x) ** 2 + (cand[i].z - s.z) ** 2);
      if (MAP.spawns.length === 0) d = Math.random();
      if (d > bd) { bd = d; best = i; }
    }
    MAP.spawns.push(cand.splice(best, 1)[0]);
  }
  return MAP;
}

/* verifica se todo o chão continua conectado (flood fill) */
const _flood = { seen: null };
function floodOk() {
  const n = MAP.w * MAP.h;
  if (!_flood.seen || _flood.seen.length !== n) _flood.seen = new Uint8Array(n);
  const seen = _flood.seen; seen.fill(0);
  let start = -1, total = 0;
  for (let k = 0; k < n; k++) if (MAP.g[k] === 0) { total++; if (start < 0) start = k; }
  if (start < 0) return false;
  const q = new Int32Array(n); let qh = 0, qt = 0, cnt = 0;
  q[qt++] = start; seen[start] = 1;
  while (qh < qt) {
    const c = q[qh++]; cnt++;
    const i = c % MAP.w, j = (c / MAP.w) | 0;
    if (i > 0 && MAP.g[c - 1] === 0 && !seen[c - 1]) { seen[c - 1] = 1; q[qt++] = c - 1; }
    if (i < MAP.w - 1 && MAP.g[c + 1] === 0 && !seen[c + 1]) { seen[c + 1] = 1; q[qt++] = c + 1; }
    if (j > 0 && MAP.g[c - MAP.w] === 0 && !seen[c - MAP.w]) { seen[c - MAP.w] = 1; q[qt++] = c - MAP.w; }
    if (j < MAP.h - 1 && MAP.g[c + MAP.w] === 0 && !seen[c + MAP.w]) { seen[c + MAP.w] = 1; q[qt++] = c + MAP.w; }
  }
  return cnt === total;
}

/* ── DDA: distância até o primeiro tile sólido. Retorna maxD se nada bloquear ── */
function rayCast(x, z, dx, dz, maxD) {
  let i = (x / TILE) | 0, j = (z / TILE) | 0;
  if (!inBounds(i, j)) return 0;
  if (MAP.g[idx(i, j)] !== 0) return 0;

  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  const idx_ = Math.abs(dx) < 1e-9 ? Infinity : TILE / Math.abs(dx);
  const jdx_ = Math.abs(dz) < 1e-9 ? Infinity : TILE / Math.abs(dz);
  let tx = idx_ === Infinity ? Infinity : ((dx > 0 ? (i + 1) * TILE - x : x - i * TILE) / Math.abs(dx));
  let tz = jdx_ === Infinity ? Infinity : ((dz > 0 ? (j + 1) * TILE - z : z - j * TILE) / Math.abs(dz));

  for (let s = 0; s < 256; s++) {
    let t;
    if (tx < tz) { t = tx; i += si; tx += idx_; }
    else { t = tz; j += sj; tz += jdx_; }
    if (t > maxD) return maxD;
    if (!inBounds(i, j) || MAP.g[idx(i, j)] !== 0) return t;
  }
  return maxD;
}

/* linha de visão livre entre dois pontos? */
function losFree(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return true;
  return rayCast(x0, z0, dx / d, dz / d, d) >= d - 1e-3;
}

/* colisão círculo × grade — resolve eixo a eixo (permite deslizar na parede) */
function moveCollide(p, dx, dz, r) {
  let nx = p.x + dx;
  if (!circleHits(nx, p.z, r)) p.x = nx;
  let nz = p.z + dz;
  if (!circleHits(p.x, nz, r)) p.z = nz;
}
function circleHits(x, z, r) {
  const i0 = ((x - r) / TILE) | 0, i1 = ((x + r) / TILE) | 0;
  const j0 = ((z - r) / TILE) | 0, j1 = ((z + r) / TILE) | 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!solidIJ(i, j)) continue;
    const cx = clamp(x, i * TILE, (i + 1) * TILE), cz = clamp(z, j * TILE, (j + 1) * TILE);
    const ddx = x - cx, ddz = z - cz;
    if (ddx * ddx + ddz * ddz < r * r) return true;
  }
  return false;
}

/* ── BFS: campo de distâncias a partir de um tile (para a IA navegar) ── */
const NAV = { dist: null, q: null };
function navField(ti, tj, out) {
  const n = MAP.w * MAP.h;
  if (!NAV.q || NAV.q.length !== n) NAV.q = new Int32Array(n);
  out.fill(255);
  if (!inBounds(ti, tj) || MAP.g[idx(ti, tj)] !== 0) return out;
  const q = NAV.q; let qh = 0, qt = 0;
  const s = idx(ti, tj); out[s] = 0; q[qt++] = s;
  while (qh < qt) {
    const c = q[qh++], d = out[c] + 1;
    if (d > 254) continue;
    const i = c % MAP.w, j = (c / MAP.w) | 0;
    if (i > 0        && MAP.g[c - 1] === 0      && out[c - 1] > d)      { out[c - 1] = d; q[qt++] = c - 1; }
    if (i < MAP.w - 1 && MAP.g[c + 1] === 0      && out[c + 1] > d)      { out[c + 1] = d; q[qt++] = c + 1; }
    if (j > 0        && MAP.g[c - MAP.w] === 0  && out[c - MAP.w] > d)  { out[c - MAP.w] = d; q[qt++] = c - MAP.w; }
    if (j < MAP.h - 1 && MAP.g[c + MAP.w] === 0 && out[c + MAP.w] > d)  { out[c + MAP.w] = d; q[qt++] = c + MAP.w; }
  }
  return out;
}
/* direção descendo o gradiente do campo (8 vizinhos, sem cortar quina) */
function navStep(field, x, z) {
  const i = (x / TILE) | 0, j = (z / TILE) | 0;
  if (!inBounds(i, j)) return null;
  let bd = field[idx(i, j)], bi = -1, bj = -1;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue;
    const ni = i + di, nj = j + dj;
    if (!inBounds(ni, nj) || MAP.g[idx(ni, nj)] !== 0) continue;
    if (di && dj && (solidIJ(i + di, j) || solidIJ(i, j + dj))) continue;  /* sem cortar quina */
    const d = field[idx(ni, nj)];
    if (d < bd) { bd = d; bi = ni; bj = nj; }
  }
  if (bi < 0) return null;
  const tx = tileCX(bi), tz = tileCX(bj);
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

/* ═══════════════════════ ÁUDIO (Web Audio sintetizado) ═══════════════════════
   Sem downloads: cada som é gerado. Passos/tiros atravessam paredes com
   abafamento (lowpass), que é a informação tática central do jogo. */
const AU = {
  ctx: null, master: null, ready: false, noiseBuf: null, muted: false,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    /* buffer de ruído branco reaproveitado por todos os sons percussivos */
    const len = this.ctx.sampleRate * 0.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  /* pan/ganho a partir da posição relativa ao ouvinte */
  place(node, dx, dz, maxD, occluded, vol) {
    const d = Math.hypot(dx, dz);
    if (d > maxD) return false;
    const g = this.ctx.createGain();
    const fall = Math.pow(1 - d / maxD, 1.7);
    g.gain.value = fall * vol * (occluded ? 0.55 : 1);
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { p.pan.value = clamp(dx / (maxD * 0.55), -1, 1); node.connect(g); g.connect(p); p.connect(this.master); }
    else { node.connect(g); g.connect(this.master); }
    if (occluded) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      g.disconnect(); g.connect(lp); lp.connect(p || this.master);
    }
    return true;
  },
  noise(dur, fStart, fEnd, q, dx, dz, maxD, occ, vol) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(fStart, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(60, fEnd), t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(1, t);
    env.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(bp); bp.connect(env);
    if (!this.place(env, dx, dz, maxD, occ, vol)) return;
    src.start(t); src.stop(t + dur + 0.02);
  },
  tone(dur, f0, f1, type, dx, dz, maxD, occ, vol) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + Math.min(0.012, dur * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(env);
    if (!this.place(env, dx, dz, maxD, occ, vol)) return;
    o.start(t); o.stop(t + dur + 0.02);
  }
};

/* ═══════════════════════ INPUT ═══════════════════════
   Um único objeto de estado consumido pela lógica; teclado/mouse e toque
   escrevem nele sem que o jogo saiba qual plataforma está ativa. */
const IN = {
  mx: 0, mz: 0,           /* vetor de movimento normalizado */
  aimX: 0, aimZ: -1,      /* direção da mira */
  aimActive: false,       /* stick direito em uso (mobile) */
  sprint: false, crouch: false,
  abilityQ: false,        /* pulso: consumido pelo update */
  touch: false,
  keys: Object.create(null),

  init() {
    const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
    this.touch = isTouch;

    /* ── teclado ── */
    addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code === 'Space' || e.code === 'KeyQ' || e.code === 'KeyE') { this.abilityQ = true; e.preventDefault(); }
      if (e.code === 'KeyM') { AU.muted = !AU.muted; }
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    }, { passive: false });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = Object.create(null); });

    /* ── mouse: guarda posição em NDC; a conversão p/ mundo é feita no update ── */
    this.ndc = { x: 0, y: 0, has: false };
    addEventListener('mousemove', e => {
      this.ndc.x = (e.clientX / innerWidth) * 2 - 1;
      this.ndc.y = -(e.clientY / innerHeight) * 2 + 1;
      this.ndc.has = true;
    });
    addEventListener('mousedown', e => { if (e.button === 0) this.abilityQ = true; });
    addEventListener('contextmenu', e => e.preventDefault());

    if (isTouch) this.initTouch();
    this.initButtons();
  },

  initTouch() {
    const mk = (zoneEl, stickEl, onVec, onEnd) => {
      const knob = stickEl.firstElementChild;
      let id = null, ox = 0, oy = 0;
      const R = 52;
      const start = t => {
        id = t.identifier; ox = t.clientX; oy = t.clientY;
        stickEl.style.left = ''; stickEl.style.right = '';
        stickEl.style.transform = `translate(${ox - 65}px,${oy - 65}px)`;
        stickEl.style.top = '0'; stickEl.style.bottom = 'auto';
        stickEl.classList.add('on');
        knob.style.transform = 'translate(0,0)';
      };
      const move = t => {
        let dx = t.clientX - ox, dy = t.clientY - oy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        onVec(dx / R, dy / R, Math.min(d / R, 1));
      };
      const end = () => { id = null; stickEl.classList.remove('on'); onEnd(); };
      zoneEl.addEventListener('touchstart', e => {
        e.preventDefault();
        for (const t of e.changedTouches) if (id === null) { start(t); move(t); }
      }, { passive: false });
      zoneEl.addEventListener('touchmove', e => {
        e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === id) move(t);
      }, { passive: false });
      const up = e => { for (const t of e.changedTouches) if (t.identifier === id) end(); };
      zoneEl.addEventListener('touchend', up); zoneEl.addEventListener('touchcancel', up);
    };

    mk($('zoneL'), $('stickL'),
      (x, y, m) => { this.mx = x; this.mz = y; this.sprint = m > 0.86 && !this.crouch; },
      () => { this.mx = 0; this.mz = 0; this.sprint = false; });

    mk($('zoneR'), $('stickR'),
      (x, y, m) => { if (m > 0.22) { const l = Math.hypot(x, y); this.aimX = x / l; this.aimZ = y / l; this.aimActive = true; } },
      () => { this.aimActive = false; });
  },

  initButtons() {
    const tap = (el, fn) => {
      el.addEventListener('touchstart', e => { e.preventDefault(); fn(); }, { passive: false });
      el.addEventListener('click', e => { e.preventDefault(); if (!this.touch) fn(); });
    };
    tap($('ability'), () => { this.abilityQ = true; });
    tap($('crouch'), () => { this.crouch = !this.crouch; $('crouch').classList.toggle('act', this.crouch); if (this.crouch) { this.sprint = false; $('sprint').classList.remove('act'); } });
    tap($('sprint'), () => { this.sprint = !this.sprint; $('sprint').classList.toggle('act', this.sprint); if (this.sprint) { this.crouch = false; $('crouch').classList.remove('act'); } });
  },

  /* lê o teclado a cada frame (o toque escreve direto no estado) */
  pollKeys() {
    if (this.touch) return;
    const k = this.keys;
    let x = 0, z = 0;
    if (k.KeyA || k.ArrowLeft) x -= 1;
    if (k.KeyD || k.ArrowRight) x += 1;
    if (k.KeyW || k.ArrowUp) z -= 1;
    if (k.KeyS || k.ArrowDown) z += 1;
    const l = Math.hypot(x, z);
    if (l > 0) { x /= l; z /= l; }
    this.mx = x; this.mz = z;
    this.crouch = !!(k.ControlLeft || k.ControlRight || k.KeyC);
    this.sprint = !!(k.ShiftLeft || k.ShiftRight) && !this.crouch;
    $('crouch').classList.toggle('act', this.crouch);
    $('sprint').classList.toggle('act', this.sprint);
  }
};
