/* ════════════════════════════════════════════════════════════════════
   Parte 2/3 · Renderer · Entidades · Fog of War · Combate · IA
   ════════════════════════════════════════════════════════════════════ */

const T = THREE;
let renderer, scene, cam, camTarget = { x: 0, z: 0 };
const GRID_MAX = 200;                       /* teto de instâncias por pool */
let tex = {};                               /* texturas carregadas */
const POOL = {};                            /* InstancedMesh reutilizáveis */
let maskRT, maskScene, maskCam, fanMesh, fanPos, fanInt, fogQuad;
let quality = { dpr: 1.5, aa: false, coneSegs: 64 };

/* estado global da partida */
const G = {
  ents: [], player: null, pickups: [], noises: [], tracers: [], fx: [],
  mode: MODES[1], heroId: 'trooper', running: false, t: 0, startT: 0,
  teamsAlive: 0, kills: 0, dmg: 0, over: false,
  zone: { on: false, r: 999, tr: 999, x: 0, z: 0, next: 0 },
  shakeX: 0, shakeZ: 0, shakeT: 0
};

/* ═══════════════ BOOT GRÁFICO ═══════════════ */
function initGfx() {
  const canvas = $('gl');
  const lowEnd = IN.touch && (navigator.hardwareConcurrency || 4) <= 4;
  quality.dpr = lowEnd ? 1.0 : (IN.touch ? 1.5 : 2.0);
  quality.aa = !IN.touch;
  quality.coneSegs = lowEnd ? 40 : 64;

  renderer = new T.WebGLRenderer({ canvas, antialias: quality.aa, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality.dpr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x02040a, 1);
  renderer.outputEncoding = T.sRGBEncoding;

  scene = new T.Scene();
  scene.fog = new T.Fog(0x04070d, 26, 46);

  cam = new T.PerspectiveCamera(42, innerWidth / innerHeight, 1, 130);
  scene.add(cam);

  scene.add(new T.AmbientLight(0x5c7594, 1.05));
  const key = new T.DirectionalLight(0xdce9ff, 0.85); key.position.set(0.4, 1, 0.28); scene.add(key);
  const rim = new T.DirectionalLight(0x2f5f8a, 0.45); rim.position.set(-0.5, 0.35, -0.7); scene.add(rim);

  /* ── texturas a partir dos data-URIs embutidos ── */
  const L = new T.TextureLoader();
  const mkTex = (key, rep) => {
    const t = L.load(GFX[key]);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.encoding = T.sRGBEncoding;
    return t;
  };
  tex.floor = mkTex('t_floor', 1);
  tex.wall = mkTex('t_wall', 1);
  tex.crate = mkTex('t_crate', 1);

  buildMaskSystem();
  buildPools();
  onResize();
  addEventListener('resize', onResize);
  addEventListener('orientationchange', () => setTimeout(onResize, 260));
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, quality.dpr));
  renderer.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
}

/* ═══════════════ FOG OF WAR ═══════════════
   1) leque de visibilidade (raycast DDA) desenhado numa RenderTarget 512²
   2) quad de tela cheia reconstrói a posição no chão e escurece pelo valor da máscara
   Custo: 1 passe extra de 512² + 1 quad. Roda folgado a 60fps no celular.         */
const MASK_SIZE = 46;      /* lado, em unidades de mundo, coberto pela máscara */
const MASK_RES = 512;

function buildMaskSystem() {
  maskRT = new T.WebGLRenderTarget(MASK_RES, MASK_RES, {
    minFilter: T.LinearFilter, magFilter: T.LinearFilter,
    format: T.RGBAFormat, depthBuffer: false, stencilBuffer: false
  });
  maskScene = new T.Scene();
  maskCam = new T.OrthographicCamera(-MASK_SIZE / 2, MASK_SIZE / 2, MASK_SIZE / 2, -MASK_SIZE / 2, 0.1, 40);
  maskCam.up.set(0, 0, -1);

  const maxTris = (96 + 40) * 3;
  fanPos = new Float32Array(maxTris * 3);
  fanInt = new Float32Array(maxTris);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(fanPos, 3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('aI', new T.BufferAttribute(fanInt, 1).setUsage(T.DynamicDrawUsage));
  g.setDrawRange(0, 0);

  fanMesh = new T.Mesh(g, new T.ShaderMaterial({
    vertexShader: `attribute float aI; varying float vI;
      void main(){ vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying float vI;
      void main(){ float i = clamp(vI,0.0,1.0); gl_FragColor = vec4(vec3(i),1.0); }`,
    blending: T.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true
  }));
  fanMesh.frustumCulled = false;
  maskScene.add(fanMesh);

  /* quad de tela cheia */
  const q = new T.BufferGeometry();
  q.setAttribute('position', new T.BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
  fogQuad = new T.Mesh(q, new T.ShaderMaterial({
    uniforms: {
      uMask: { value: maskRT.texture },
      uInvVP: { value: new T.Matrix4() },
      uMaskVP: { value: new T.Matrix4() },
      uGroundY: { value: 0.35 },
      uDark: { value: 0.982 },
      uTint: { value: new T.Color(0x030711) },
      uTime: { value: 0 }
    },
    vertexShader: `varying vec2 vNdc;
      void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vNdc;
      uniform sampler2D uMask; uniform mat4 uInvVP, uMaskVP;
      uniform float uGroundY, uDark, uTime; uniform vec3 uTint;
      void main(){
        vec4 a = uInvVP * vec4(vNdc, -1.0, 1.0); a /= a.w;
        vec4 b = uInvVP * vec4(vNdc,  1.0, 1.0); b /= b.w;
        vec3 rd = b.xyz - a.xyz;
        float t = (uGroundY - a.y) / rd.y;
        float vis = 0.0;
        if (t > 0.0) {
          vec3 w = a.xyz + rd * t;
          vec4 mp = uMaskVP * vec4(w, 1.0);
          vec2 uv = mp.xy / mp.w * 0.5 + 0.5;
          if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0)
            vis = texture2D(uMask, uv).r;
        }
        vis = clamp(vis, 0.0, 1.0);
        vis = pow(vis, 0.55);
        float alpha = (1.0 - vis) * uDark;
        /* granulado sutil pra névoa não ficar chapada */
        float n = fract(sin(dot(vNdc * 320.0 + uTime * 0.6, vec2(12.9898, 78.233))) * 43758.5453);
        alpha = clamp(alpha - n * 0.016, 0.0, 1.0);
        gl_FragColor = vec4(uTint, alpha);
      }`,
    transparent: true, depthTest: false, depthWrite: false
  }));
  fogQuad.frustumCulled = false;
  fogQuad.renderOrder = 999;
  scene.add(fogQuad);
}

/* preenche o leque de visibilidade a partir do jogador */
function updateMask(p) {
  let v = 0;
  const push = (x, z, i) => { fanPos[v * 3] = x; fanPos[v * 3 + 1] = 0; fanPos[v * 3 + 2] = z; fanInt[v] = i; v++; };

  const fan = (cx, cz, a0, a1, radius, segs, edgeSoft) => {
    const span = a1 - a0;
    let px = 0, pz = 0, pi = 0;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs, a = a0 + span * u;
      const dx = Math.sin(a), dz = Math.cos(a);
      const d = rayCast(cx, cz, dx, dz, radius);
      /* parede batida cedo continua iluminada; só a borda do alcance apaga */
      const rim = 1 - Math.max(0, (d / radius - 0.76)) / 0.24;
      let inten = clamp(rim, 0, 1);
      if (edgeSoft > 0) {
        const e = Math.min(u, 1 - u) / edgeSoft;
        inten *= clamp(e, 0, 1);
      }
      const ex = cx + dx * d, ez = cz + dz * d;
      if (s > 0) { push(cx, cz, 1); push(px, pz, pi); push(ex, ez, inten); }
      px = ex; pz = ez; pi = inten;
    }
  };

  const aim = Math.atan2(p.ax, p.az);
  const half = p.hero.cone * 0.5;
  fan(p.x, p.z, aim - half, aim + half, p.sightR, quality.coneSegs, 0.13);
  fan(p.x, p.z, 0, TAU, p.hero.periph, 26, 0);

  fanMesh.geometry.attributes.position.needsUpdate = true;
  fanMesh.geometry.attributes.aI.needsUpdate = true;
  fanMesh.geometry.setDrawRange(0, v);

  maskCam.position.set(p.x, 8, p.z);
  maskCam.lookAt(p.x, 0, p.z);
  maskCam.updateMatrixWorld();
  fogQuad.material.uniforms.uMaskVP.value
    .multiplyMatrices(maskCam.projectionMatrix, maskCam.matrixWorldInverse);
}

/* ═══════════════ POOLS INSTANCIADOS ═══════════════
   Cada pool = 1 draw call, independente de quantas entidades existem. */
class Pool {
  constructor(geo, mat, max, colored) {
    this.m = new T.InstancedMesh(geo, mat, max);
    this.m.frustumCulled = false;
    this.m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (colored) { this.m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.m.instanceColor.setUsage(T.DynamicDrawUsage); }
    this.max = max; this.n = 0; this.colored = colored;
    scene.add(this.m);
  }
  begin() { this.n = 0; }
  add(mat4, col) {
    if (this.n >= this.max) return;
    this.m.setMatrixAt(this.n, mat4);
    if (this.colored && col) this.m.setColorAt(this.n, col);
    this.n++;
  }
  end() {
    this.m.count = this.n;
    this.m.instanceMatrix.needsUpdate = true;
    if (this.colored && this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
    this.m.visible = this.n > 0;
  }
}

const _m4 = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(),
      _v = new T.Vector3(), _s = new T.Vector3(),
      _c = new T.Color(), _c2 = new T.Color(), _c3 = new T.Color(), _cw = new T.Color();

function buildPools() {
  const lam = (o) => new T.MeshLambertMaterial(o);

  POOL.torso = new Pool(new T.BoxBufferGeometry(0.58, 0.92, 0.42), lam({ color: 0xffffff }), 40, true);
  POOL.head  = new Pool(new T.SphereBufferGeometry(0.21, 10, 7),   lam({ color: 0xffffff }), 40, true);
  POOL.gun   = new Pool(new T.BoxBufferGeometry(0.09, 0.09, 0.66), lam({ color: 0x2b3440 }), 40, true);
  POOL.ring  = new Pool(new T.RingBufferGeometry(0.40, 0.50, 20).rotateX(-Math.PI / 2),
                        new T.MeshBasicMaterial({ transparent: true, opacity: 0.65, depthWrite: false }), 40, true);
  POOL.blob  = new Pool(new T.CircleBufferGeometry(0.42, 14).rotateX(-Math.PI / 2),
                        new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }), 40, false);

  POOL.tracer = new Pool(new T.BoxBufferGeometry(0.05, 0.05, 1),
                        new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 90, true);
  POOL.flash  = new Pool(new T.PlaneBufferGeometry(1, 1).rotateX(-Math.PI / 2),
                        new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9 }), 40, true);
  POOL.spark  = new Pool(new T.BoxBufferGeometry(0.07, 0.07, 0.07),
                        new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 120, true);
  POOL.wave   = new Pool(new T.RingBufferGeometry(0.86, 1.0, 30).rotateX(-Math.PI / 2),
                        new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 34, true);
  POOL.dome   = new Pool(new T.SphereBufferGeometry(1, 14, 9),
                        new T.MeshBasicMaterial({ transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), 8, true);
  POOL.crate  = new Pool(new T.BoxBufferGeometry(0.44, 0.44, 0.44),
                        new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.55 }), 30, true);

  /* anel de ruído do jogador: desenhado ACIMA da névoa, como leitura de HUD */
  POOL.nring = new Pool(new T.RingBufferGeometry(0.88, 1.0, 40).rotateX(-Math.PI / 2),
                        new T.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthTest: false, depthWrite: false }), 2, true);
  POOL.nring.m.renderOrder = 1001;
}

/* ═══════════════ CONSTRUÇÃO DO CENÁRIO ═══════════════ */
let worldGroup = null;
function buildWorld() {
  if (worldGroup) { disposeGroup(worldGroup); scene.remove(worldGroup); }
  worldGroup = new T.Group();
  scene.add(worldGroup);

  const W = MAP.w * TILE, H = MAP.h * TILE;

  tex.floor.repeat.set(MAP.w / 3, MAP.h / 3);
  const floor = new T.Mesh(new T.PlaneBufferGeometry(W, H).rotateX(-Math.PI / 2),
    new T.MeshLambertMaterial({ map: tex.floor, color: 0xafbdcb }));
  floor.position.set(W / 2, 0, H / 2);
  worldGroup.add(floor);

  /* paredes e engradados: 2 InstancedMesh no total */
  let nw = 0, nc = 0;
  for (let k = 0; k < MAP.g.length; k++) { if (MAP.g[k] === 1) nw++; else if (MAP.g[k] === 2) nc++; }

  tex.wall.repeat.set(1, 1);
  const wallM = new T.InstancedMesh(new T.BoxBufferGeometry(TILE, 2.7, TILE),
    new T.MeshLambertMaterial({ map: tex.wall, color: 0x94a1b0 }), Math.max(nw, 1));
  const crateM = new T.InstancedMesh(new T.BoxBufferGeometry(TILE * 0.9, 1.25, TILE * 0.9),
    new T.MeshLambertMaterial({ map: tex.crate, color: 0xc0a882 }), Math.max(nc, 1));

  let wi = 0, ci = 0;
  for (let j = 0; j < MAP.h; j++) for (let i = 0; i < MAP.w; i++) {
    const t = MAP.g[idx(i, j)];
    if (!t) continue;
    /* pula paredes internas totalmente cercadas — não aparecem nunca */
    if (t === 1 && solidIJ(i-1,j) && solidIJ(i+1,j) && solidIJ(i,j-1) && solidIJ(i,j+1)) continue;
    const h = t === 1 ? 2.7 : 1.25;
    _m4.makeTranslation(tileCX(i), h / 2, tileCX(j));
    if (t === 1) wallM.setMatrixAt(wi++, _m4); else crateM.setMatrixAt(ci++, _m4);
  }
  wallM.count = wi; crateM.count = ci;
  wallM.instanceMatrix.needsUpdate = true; crateM.instanceMatrix.needsUpdate = true;
  wallM.frustumCulled = false; crateM.frustumCulled = false;
  worldGroup.add(wallM); worldGroup.add(crateM);
}
/* libera geometrias e materiais do mapa anterior. As texturas são
   compartilhadas entre partidas e por isso NÃO são descartadas aqui. */
function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
  });
}

/* ═══════════════ ENTIDADES ═══════════════ */
function makeEnt(hero, team, isPlayer, name, spawn) {
  const w = WEAPONS[hero.weapon];
  return {
    name, team, isPlayer, hero, w,
    x: spawn.x, z: spawn.z, ax: 0, az: -1,
    vx: 0, vz: 0, sp: 0,
    hp: hero.hp, maxHp: hero.hp, armor: hero.armor, maxArmor: hero.armor, shield: 0,
    ammo: w.mag, reserve: w.mag * 5, reloadT: 0, fireCd: 0,
    alive: true, deadT: 0, kills: 0, dmgDone: 0,
    sightR: hero.sight, noiseMul: hero.noiseMul,
    /* animação */
    bob: Math.random() * TAU, lean: 0, recoil: 0, flash: 0, breathe: Math.random() * TAU,
    stepAcc: 0, dropY: 0, dieRoll: 0,
    /* status */
    abCd: 0, quietT: 0, spdT: 0, healRate: 0, healT: 0, shieldT: 0, dmgBoostT: 0,
    visible: isPlayer, seenT: 0,
    /* IA */
    ai: isPlayer ? null : {
      st: 'patrol', tgt: null, seen: null, heard: null, heardT: -99,
      field: new Uint8Array(MAP.w * MAP.h), fieldT: -99, goal: null,
      hadTgt: false, reactDelay: rand(0.24, 0.5),   /* atraso humano ao avistar */
      strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0,
      aimErr: 0, aimErrT: 0, wanderT: 0
    }
  };
}

function spawnMatch(modeId, heroId) {
  const mode = MODES.find(m => m.id === modeId) || MODES[1];
  G.mode = mode; G.heroId = heroId;

  const big = mode.teams * mode.per > 8;
  genMap(big ? 42 : 34, big ? 42 : 34, big ? 13 : 10);
  buildWorld();

  G.ents.length = 0; G.pickups.length = 0; G.noises.length = 0;
  G.tracers.length = 0; G.fx.length = 0;
  G.kills = 0; G.dmg = 0; G.over = false; G.t = 0;

  const spawns = MAP.spawns.slice();
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  let ni = 0;

  for (let t = 0; t < mode.teams; t++) {
    const base = spawns[t % spawns.length] || { x: MAP.w, z: MAP.h };
    for (let k = 0; k < mode.per; k++) {
      const isPlayer = (t === 0 && k === 0);
      const hero = isPlayer ? HEROES.find(h => h.id === heroId) : pick(HEROES);
      /* espalha o esquadrão ao redor do ponto base sem entrar em parede */
      let sx = base.x, sz = base.z;
      for (let a = 0; a < 24; a++) {
        const ang = Math.random() * TAU, r = 1 + Math.random() * 3.5;
        const cx = base.x + Math.cos(ang) * r, cz = base.z + Math.sin(ang) * r;
        if (!circleHits(cx, cz, 0.42)) { sx = cx; sz = cz; break; }
      }
      const e = makeEnt(hero, t, isPlayer, isPlayer ? 'VOCÊ' : names[ni++ % names.length], { x: sx, z: sz });
      const a = Math.random() * TAU; e.ax = Math.sin(a); e.az = Math.cos(a);
      G.ents.push(e);
      if (isPlayer) G.player = e;
    }
  }

  /* loot espalhado pelas salas */
  const kinds = ['med', 'armor', 'ammo', 'boost'];
  for (const r of MAP.rooms) {
    const n = 1 + randi(2);
    for (let k = 0; k < n; k++) {
      const i = r.x + randi(r.w), j = r.y + randi(r.h);
      if (MAP.g[idx(i, j)] !== 0) continue;
      G.pickups.push({ x: tileCX(i), z: tileCX(j), kind: kinds[randi(k === 0 ? 3 : 4)], t: Math.random() * TAU, gone: 0 });
    }
  }

  /* zona letal só no modo Zona Crítica */
  const cx = MAP.w * TILE / 2, cz = MAP.h * TILE / 2;
  G.zone.on = mode.id === 'br';
  G.zone.x = cx; G.zone.z = cz;
  G.zone.r = G.zone.tr = Math.max(MAP.w, MAP.h) * TILE * 0.72;
  G.zone.next = 22;

  /* tickets = respawns do time. TDM/Duplas têm reposição; Solo e Zona não. */
  G.tickets = new Array(mode.teams).fill(0)
    .map(() => (mode.id === 'tdm' || mode.id === 'duo') ? mode.per * 3 : mode.per);
  G.teamsAlive = mode.teams;
  camTarget.x = G.player.x; camTarget.z = G.player.z;
  G.startT = performance.now();
  G.running = true;
}

/* ═══════════════ RUÍDO ═══════════════ */
function emitNoise(x, z, r, team, kind) {
  if (r <= 0) return;
  G.noises.push({ x, z, r, team, kind, t: 0, life: kind === 'shot' ? 0.85 : 0.55 });
  if (G.noises.length > 90) G.noises.splice(0, G.noises.length - 90);

  /* áudio: audível através de paredes, abafado quando ocluído (pilar do design) */
  const p = G.player;
  if (!p || !AU.ready) return;
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d > r * 1.3 && kind !== 'shot') return;
  const occ = !losFree(p.x, p.z, x, z);
  const maxD = Math.max(r * 1.25, 6);
  if (kind === 'shot') AU.noise(0.14, 2400, 300, 1.2, dx, dz, maxD, occ, 0.85);
  else if (kind === 'step') AU.noise(0.055, 1500, 500, 2.6, dx, dz, maxD, occ, 0.42);
  else if (kind === 'ability') AU.tone(0.34, 420, 1250, 'triangle', dx, dz, maxD, occ, 0.55);
}

/* ═══════════════ DANO ═══════════════ */
function applyDamage(target, dmg, from, pen) {
  if (!target.alive) return 0;
  let left = dmg;
  if (target.shield > 0) { const a = Math.min(target.shield, left); target.shield -= a; left -= a; }
  if (left > 0 && target.armor > 0) {
    const soak = clamp(0.72 - pen * 0.62, 0.10, 0.72);
    const a = Math.min(target.armor, left * soak);
    target.armor -= a; left -= a;
  }
  target.hp -= left;
  target.flash = 1;

  if (from) { from.dmgDone += dmg; if (from.isPlayer) G.dmg += Math.round(dmg); }

  if (target.hp <= 0) {
    target.hp = 0; target.alive = false; target.deadT = 0;
    target.dieRoll = rand(-1, 1) < 0 ? -1 : 1;
    if (from) { from.kills++; if (from.isPlayer) G.kills++; }
    onKill(from, target);
  } else if (target.isPlayer) {
    hudHurt(from);
  }
  return dmg;
}

/* ═══════════════ VISIBILIDADE (spec 7.3) ═══════════════
   Uma entidade só existe para o jogador se estiver dentro do cone (ou da visão
   periférica) E com linha de visão livre. Fora disso, visible = false — não é
   renderizada nem aparece no minimapa. */
function updateVisibility(p, dt) {
  const cosHalf = Math.cos(p.hero.cone * 0.5);
  for (const e of G.ents) {
    if (e === p) { e.visible = true; continue; }
    if (!e.alive && e.deadT > 2.6) { e.visible = false; continue; }
    const dx = e.x - p.x, dz = e.z - p.z;
    const d2 = dx * dx + dz * dz;
    let vis = false;
    if (e.team === p.team && d2 < 900) {
      vis = true;                                    /* aliados sempre marcados */
    } else if (d2 < p.hero.periph * p.hero.periph) {
      vis = losFree(p.x, p.z, e.x, e.z);             /* silhueta muito próxima */
    } else if (d2 < p.sightR * p.sightR) {
      const d = Math.sqrt(d2);
      if ((dx * p.ax + dz * p.az) / d >= cosHalf) vis = losFree(p.x, p.z, e.x, e.z);
    }
    e.visible = vis;
    e.seenT = vis ? 0 : e.seenT + dt;
  }
}

/* mesma regra para os bots, com atraso de reação */
function botSees(b, e) {
  const dx = e.x - b.x, dz = e.z - b.z, d2 = dx * dx + dz * dz;
  if (d2 < b.hero.periph * b.hero.periph) return losFree(b.x, b.z, e.x, e.z);
  if (d2 > b.sightR * b.sightR) return false;
  const d = Math.sqrt(d2);
  if ((dx * b.ax + dz * b.az) / d < Math.cos(b.hero.cone * 0.5)) return false;
  return losFree(b.x, b.z, e.x, e.z);
}

/* ═══════════════ MOVIMENTO ═══════════════ */
function moveEnt(e, dirX, dirZ, mult, dt, crouch, sprint) {
  const len = Math.hypot(dirX, dirZ);
  let spd = 0;
  if (len > 0.02) {
    let s = e.hero.speed * mult;
    if (sprint) s *= 1.42;
    if (crouch) s *= 0.5;
    if (e.spdT > 0) s *= 1 + (e.hero.ab.spd || 0);
    const nx = dirX / len, nz = dirZ / len;
    const step = s * Math.min(len, 1) * dt;
    moveCollide(e, nx * step, nz * step, 0.36);
    e.vx = nx * s; e.vz = nz * s;
    spd = s * Math.min(len, 1);

    /* ruído de deslocamento — o núcleo do stealth */
    let nr = crouch ? 2.6 : sprint ? 12.5 : 7.0;
    nr *= e.noiseMul * (e.quietT > 0 ? 0.3 : 1);
    e.noiseR = nr;
    e.stepAcc += spd * dt;
    const stride = crouch ? 1.5 : sprint ? 0.95 : 1.15;
    if (e.stepAcc >= stride) {
      e.stepAcc -= stride;
      emitNoise(e.x, e.z, nr, e.team, 'step');
      if (e.visible) pushFx('dust', e.x, e.z, 0, 0.26);
    }
  } else {
    e.vx = e.vz = 0; e.stepAcc = Math.max(0, e.stepAcc - dt * 0.6);
    e.noiseR = 0;
  }
  e.sp = damp(e.sp, spd, 12, dt);
  return spd;
}

/* ═══════════════ COMBATE AUTO-FIRE (spec 2.3 / 7.5) ═══════════════
   Não existe botão de tiro: se um alvo válido está no cone e no alcance,
   a arma dispara sozinha respeitando a cadência. */
function updateCombat(e, dt) {
  if (!e.alive) return;
  if (e.fireCd > 0) e.fireCd -= dt;

  if (e.reloadT > 0) {
    e.reloadT -= dt;
    if (e.reloadT <= 0) {
      const need = e.w.mag - e.ammo;
      const take = Math.min(need, e.reserve);
      e.ammo += take; e.reserve -= take;
    }
    return;
  }
  if (e.ammo <= 0) {
    if (e.reserve > 0) { e.reloadT = e.w.reload; if (e.isPlayer) hudReload(true); }
    return;
  }
  if (e.fireCd > 0) return;              /* ainda em cadência: nem procura alvo */

  /* alvo: hostil, vivo, visível, dentro do cone e no alcance da arma */
  const cosHalf = Math.cos(e.hero.cone * 0.5);
  const range = e.w.range;
  let best = null, bd = 1e9;
  for (const o of G.ents) {
    if (o === e || !o.alive || o.team === e.team) continue;
    const dx = o.x - e.x, dz = o.z - e.z, d2 = dx * dx + dz * dz;
    if (d2 > range * range || d2 > bd) continue;
    const d = Math.sqrt(d2);
    const inCone = (dx * e.ax + dz * e.az) / d >= cosHalf;
    const close = d < e.hero.periph;
    if (!inCone && !close) continue;
    if (!losFree(e.x, e.z, o.x, o.z)) continue;
    best = o; bd = d2;
  }
  if (!best) return;

  e.fireCd = 1 / e.w.rps;
  e.ammo--;
  if (e.isPlayer && e.ammo === 0) hudReload(true);

  const dmgMul = e.dmgBoostT > 0 ? 1.35 : 1;
  /* bots erram um pouco; jogador tem precisão da arma */
  const err = e.ai ? e.ai.aimErr : 0;

  for (let s = 0; s < e.w.pellets; s++) {
    const spread = (Math.random() - 0.5) * e.w.spread * 2 + err;
    const base = Math.atan2(best.x - e.x, best.z - e.z) + spread;
    const dx = Math.sin(base), dz = Math.cos(base);
    /* hitscan: para na primeira parede ou no primeiro corpo no caminho */
    const wallD = rayCast(e.x, e.z, dx, dz, e.w.range);
    let hit = null, hd = wallD;
    for (const o of G.ents) {
      if (o === e || !o.alive || o.team === e.team) continue;
      const ox = o.x - e.x, oz = o.z - e.z;
      const t = ox * dx + oz * dz;
      if (t <= 0 || t > hd) continue;
      const px = ox - dx * t, pz = oz - dz * t;
      if (px * px + pz * pz < 0.2) { hit = o; hd = t; }
    }
    const ex = e.x + dx * hd, ez = e.z + dz * hd;
    pushTracer(e.x, e.z, ex, ez, e.team, e.w.tracer);
    if (hit) { applyDamage(hit, e.w.dmg * dmgMul, e, e.w.pen); pushFx('blood', ex, ez, Math.atan2(dx, dz), 0.3); if (e.isPlayer) hudHit(); }
    else pushFx('spark', ex, ez, Math.atan2(dx, dz), 0.26);
  }

  e.recoil = Math.min(1, e.recoil + e.w.kick * 3.4);
  pushFx('muzzle', e.x + e.ax * 0.6, e.z + e.az * 0.6, Math.atan2(e.ax, e.az), 0.07);
  const shotNoise = e.w.noise * (e.quietT > 0 ? 0.75 : 1);
  emitNoise(e.x, e.z, shotNoise, e.team, 'shot');
  e.noiseR = Math.max(e.noiseR || 0, shotNoise);   /* o disparo domina a aura */
  if (e.isPlayer) { shake(e.w.kick * 0.9); hudAmmo(); }
}

/* ═══════════════ HABILIDADES ═══════════════ */
function useAbility(e) {
  if (!e.alive || e.abCd > 0) return false;
  const ab = e.hero.ab;
  e.abCd = ab.cd;
  emitNoise(e.x, e.z, 7 * e.noiseMul, e.team, 'ability');

  switch (ab.key) {
    case 'teamHeal':
      for (const o of G.ents)
        if (o.alive && o.team === e.team && Math.hypot(o.x - e.x, o.z - e.z) < ab.radius) {
          o.healRate = ab.heal / ab.dur; o.healT = ab.dur;
        }
      pushFx('wave', e.x, e.z, 0, 0.9, ab.radius, 0x5dff9b);
      break;
    case 'bandage':
      e.healRate = ab.heal / ab.dur; e.healT = ab.dur; e.quietT = ab.quiet;
      pushFx('wave', e.x, e.z, 0, 0.7, 3.5, 0x8ee6ff);
      break;
    case 'pulse':
      for (const o of G.ents)
        if (o.alive && o.team === e.team && Math.hypot(o.x - e.x, o.z - e.z) < ab.radius) {
          o.hp = Math.min(o.maxHp, o.hp + ab.heal);
        }
      pushFx('wave', e.x, e.z, 0, 0.6, ab.radius, 0x5dff9b);
      break;
    case 'shield':
      e.shield = ab.shield; e.shieldT = ab.dur;
      pushFx('wave', e.x, e.z, 0, 0.5, 2.4, 0x42e8ff);
      break;
    case 'stim':
      e.hp = Math.min(e.maxHp, e.hp + ab.heal); e.spdT = ab.dur;
      pushFx('wave', e.x, e.z, 0, 0.5, 2.8, 0xffb23f);
      break;
  }
  if (e.isPlayer && AU.ready) AU.tone(0.4, 320, 1400, 'triangle', 0, 0, 10, false, 0.5);
  return true;
}

/* ═══════════════ IA DOS BOTS ═══════════════ */
function updateAI(b, dt) {
  const A = b.ai;
  if (A.aimErrT <= 0) { A.aimErrT = rand(0.25, 0.7); A.aimErr = rand(-0.1, 0.1); }
  A.aimErrT -= dt;
  if (A.strafeT <= 0) { A.strafeT = rand(0.8, 2.0); A.strafe = -A.strafe; }
  A.strafeT -= dt;

  /* 1 — percepção: visão */
  let seen = null, sd = 1e9;
  for (const o of G.ents) {
    if (o === b || !o.alive || o.team === b.team) continue;
    const d2 = (o.x - b.x) ** 2 + (o.z - b.z) ** 2;
    if (d2 > sd) continue;
    if (botSees(b, o)) { seen = o; sd = d2; }
  }
  if (seen) {
    /* ao avistar do zero, o bot "hesita" antes do primeiro tiro — sem isso a
       troca de tiros vira reflexo instantâneo e o jogador nunca reage a tempo */
    if (!A.hadTgt) b.fireCd = Math.max(b.fireCd, A.reactDelay);
    A.hadTgt = true;
    A.tgt = seen; A.seen = { x: seen.x, z: seen.z };
  } else {
    A.hadTgt = false;
    if (A.tgt && !A.tgt.alive) A.tgt = null;
  }

  /* 2 — percepção: audição (spec 2.2) */
  for (let i = G.noises.length - 1; i >= 0; i--) {
    const n = G.noises[i];
    if (n.team === b.team || n.t > 0.12) continue;
    const d = Math.hypot(n.x - b.x, n.z - b.z);
    if (d < n.r) { A.heard = { x: n.x + rand(-1.5, 1.5), z: n.z + rand(-1.5, 1.5) }; A.heardT = G.t; break; }
  }

  /* 3 — decisão de estado */
  const lowHp = (b.hp + b.armor) / (b.maxHp + b.maxArmor) < 0.36;
  if (lowHp && b.abCd <= 0 && b.hero.ab.key !== 'shield') A.st = 'heal';
  else if (seen) A.st = 'engage';
  else if (A.seen && b.seenT < 4.5) A.st = 'hunt';
  else if (A.heard && G.t - A.heardT < 7) A.st = 'investigate';
  else A.st = 'patrol';

  /* 4 — alvo de navegação */
  let goal = null, wantDist = b.w.range * 0.62;
  if (A.st === 'engage') goal = A.seen;
  else if (A.st === 'hunt') goal = A.seen;
  else if (A.st === 'investigate') goal = A.heard;
  else if (A.st === 'heal') { useAbility(b); goal = A.seen ? { x: b.x * 2 - A.seen.x, z: b.z * 2 - A.seen.z } : null; }
  if (!goal) {
    if (!A.goal || A.wanderT <= 0 || Math.hypot(A.goal.x - b.x, A.goal.z - b.z) < 2) {
      const r = pick(MAP.rooms);
      A.goal = { x: tileCX(r.cx), z: tileCX(r.cy) }; A.wanderT = rand(7, 14); A.fieldT = -99;
    }
    A.wanderT -= dt;
    goal = A.goal;
  }

  /* 5 — navegação (BFS recalculado no máximo ~2×/s por bot) */
  let dirX = 0, dirZ = 0;
  if (goal) {
    const gi = (goal.x / TILE) | 0, gj = (goal.z / TILE) | 0;
    if (G.t - A.fieldT > 0.55 || A.fi !== gi || A.fj !== gj) {
      navField(gi, gj, A.field); A.fieldT = G.t; A.fi = gi; A.fj = gj;
    }
    const dist = Math.hypot(goal.x - b.x, goal.z - b.z);
    /* em combate: mantém distância ideal e circunda o alvo */
    if (A.st === 'engage' && dist < wantDist * 0.8) {
      const bx = (b.x - goal.x) / (dist || 1), bz = (b.z - goal.z) / (dist || 1);
      dirX = bx - bz * A.strafe * 0.9;   /* recua girando (perpendicular = (-z, x)) */
      dirZ = bz + bx * A.strafe * 0.9;
    } else if (A.st === 'engage' && dist < wantDist * 1.25) {
      dirX = -(goal.z - b.z) / (dist || 1) * A.strafe;
      dirZ = (goal.x - b.x) / (dist || 1) * A.strafe;
    } else {
      const s = navStep(A.field, b.x, b.z);
      if (s) { dirX = s.x; dirZ = s.z; }
      else { dirX = (goal.x - b.x) / (dist || 1); dirZ = (goal.z - b.z) / (dist || 1); }
    }
  }

  /* fuga da zona letal tem prioridade sobre tudo */
  if (G.zone.on) {
    const dz = Math.hypot(b.x - G.zone.x, b.z - G.zone.z);
    if (dz > G.zone.r - 4) {
      dirX = (G.zone.x - b.x) / (dz || 1); dirZ = (G.zone.z - b.z) / (dz || 1);
      A.st = 'flee';
    }
  }

  const sprint = (A.st === 'patrol' || A.st === 'investigate' || A.st === 'flee') && !seen;
  const crouch = A.st === 'hunt' && b.hero.noiseMul < 1;
  moveEnt(b, dirX, dirZ, 0.94, dt, crouch, sprint);

  /* 6 — mira: acompanha o alvo, senão o objetivo, senão a direção do passo */
  let tx = null, tz = null;
  if (A.st === 'engage' && A.tgt) { tx = A.tgt.x; tz = A.tgt.z; }
  else if (goal) { tx = goal.x; tz = goal.z; }
  else if (b.sp > 0.1) { tx = b.x + b.vx; tz = b.z + b.vz; }
  if (tx !== null) {
    const want = Math.atan2(tx - b.x, tz - b.z);
    const cur = Math.atan2(b.ax, b.az);
    const rate = A.st === 'engage' ? 7.5 : 3.6;
    const na = cur + angDelta(cur, want) * clamp(rate * dt, 0, 1);
    b.ax = Math.sin(na); b.az = Math.cos(na);
  }

  /* 7 — habilidade ofensiva quando engajado */
  if (A.st === 'engage' && b.abCd <= 0 && (b.hero.ab.key === 'shield' || b.hero.ab.key === 'stim') && Math.random() < dt * 1.6)
    useAbility(b);

  updateCombat(b, dt);
}
