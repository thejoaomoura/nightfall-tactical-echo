/* ════════════════════════════════════════════════════════════════════
   Parte 3/3 · Animação 2.5D · FX · HUD · Minimapa · Loop · Menus
   ════════════════════════════════════════════════════════════════════ */

/* ═══════════════ EFEITOS ═══════════════ */
function pushTracer(x0, z0, x1, z1, team, life) {
  G.tracers.push({ x0, z0, x1, z1, t: 0, life, col: TEAM_COL[team % TEAM_COL.length] });
  if (G.tracers.length > 80) G.tracers.shift();
}
function pushFx(kind, x, z, ang, life, size, col) {
  G.fx.push({ kind, x, z, ang, t: 0, life, size: size || 1, col: col || 0xffffff, vx: 0, vz: 0 });
  if (G.fx.length > 220) G.fx.shift();
  if (kind === 'blood' || kind === 'spark') {
    const n = kind === 'blood' ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = ang + rand(-1.1, 1.1), s = rand(2, 7);
      G.fx.push({ kind: 'bit', x, z, ang: a, t: 0, life: rand(0.22, 0.42), size: rand(0.5, 1.2),
        col: kind === 'blood' ? 0xff3b4e : 0xffc46a, vx: Math.sin(a) * s, vz: Math.cos(a) * s });
    }
  }
}
function shake(amount) { G.shakeT = Math.min(0.26, G.shakeT + amount * 0.32); }

/* ═══════════════ ANIMAÇÃO DAS ENTIDADES (2.5D) ═══════════════
   Tudo procedural e escrito direto nas matrizes das instâncias:
   balanço de caminhada, inclinação na direção do movimento, respiração,
   recuo elástico da arma, flash de dano e queda na morte.                */
function renderEnts(dt) {
  POOL.torso.begin(); POOL.head.begin(); POOL.gun.begin();
  POOL.ring.begin(); POOL.blob.begin(); POOL.dome.begin();

  const p = G.player;
  for (const e of G.ents) {
    /* decaimentos de animação */
    e.recoil = damp(e.recoil, 0, 11, dt);
    e.flash = Math.max(0, e.flash - dt * 4.2);
    e.breathe += dt * 1.9;
    if (e.alive) e.bob += e.sp * dt * 2.35;
    else e.deadT += dt;

    if (!e.visible) continue;
    if (!e.alive && e.deadT > 3.2) continue;

    const yaw = Math.atan2(e.ax, e.az);
    const speedN = clamp(e.sp / 6, 0, 1);

    /* balanço vertical + agachamento visual */
    const bobY = Math.sin(e.bob * 2) * 0.052 * speedN;
    const breath = Math.sin(e.breathe) * 0.012 * (1 - speedN);
    const crouchY = (e === p && IN.crouch) ? -0.17 : 0;

    /* inclinação: componentes do vetor velocidade nos eixos locais */
    const lf = e.vx * e.ax + e.vz * e.az;
    const lr = e.vx * e.az - e.vz * e.ax;
    const pitch = clamp(-lf * 0.033, -0.24, 0.24) - e.recoil * 0.07;
    const roll = clamp(lr * 0.036, -0.26, 0.26);

    /* morte: tomba para o lado e afunda */
    let deathRoll = 0, deathY = 0, fade = 1;
    if (!e.alive) {
      const k = clamp(e.deadT / 0.5, 0, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      deathRoll = ease * (Math.PI / 2) * e.dieRoll;
      deathY = -0.42 * ease;
      fade = 1 - clamp((e.deadT - 2.2) / 1.0, 0, 1);
    }

    /* cor: cor do time, clareada no flash de dano (sem alocar por frame) */
    _c.setHex(TEAM_COL[e.team % TEAM_COL.length]);
    if (e === p) _c.offsetHSL(0, 0, 0.13);
    _cw.setRGB(1, 1, 1);
    _c2.copy(_c).lerp(_cw, e.flash * 0.85);

    const baseY = 0.62 + bobY + breath + crouchY + deathY;

    /* ── sombra de contato (vende a altura na perspectiva 2.5D) ── */
    _e.set(0, 0, 0, 'YXZ'); _q.setFromEuler(_e);
    const shScale = (1 - bobY * 1.4) * (e.alive ? 1 : 1.25);
    _m4.compose(_v.set(e.x, 0.028, e.z), _q, _s.set(shScale, 1, shScale));
    POOL.blob.add(_m4);

    /* ── anel de time no chão ── */
    _m4.compose(_v.set(e.x, 0.04, e.z), _q, _s.set(1, 1, 1));
    _c3.copy(_c2).multiplyScalar(fade * (e.alive ? 1 : 0.3));
    POOL.ring.add(_m4, _c3);

    /* ── torso ── */
    _e.set(pitch, yaw, roll + deathRoll, 'YXZ'); _q.setFromEuler(_e);
    const squash = 1 + Math.abs(bobY) * 0.9;
    _m4.compose(_v.set(e.x, baseY, e.z), _q, _s.set(1.0, squash, 1.0));
    _c3.copy(_c2).multiplyScalar(fade * (e.alive ? 0.62 : 0.34));
    POOL.torso.add(_m4, _c3);

    /* ── cabeça: contra-balanço + leve antecipação da mira ── */
    const hy = baseY + 0.60 - Math.abs(bobY) * 0.5;
    const hOff = deathRoll * 0.42;
    _e.set(pitch * 0.5, yaw + roll * 0.35, deathRoll, 'YXZ'); _q.setFromEuler(_e);
    _m4.compose(_v.set(e.x + Math.sin(yaw + Math.PI / 2) * hOff, hy, e.z + Math.cos(yaw + Math.PI / 2) * hOff), _q, _s.set(1, 1, 1));
    _c3.copy(_c2).multiplyScalar(fade * 0.95);
    POOL.head.add(_m4, _c3);

    /* ── arma: presa à direita, recua ao disparar ── */
    if (e.alive) {
      const rx = Math.sin(yaw + Math.PI / 2), rz = Math.cos(yaw + Math.PI / 2);
      const back = e.recoil * 0.22;
      const gx = e.x + rx * 0.24 + e.ax * (0.34 - back);
      const gz = e.z + rz * 0.24 + e.az * (0.34 - back);
      _e.set(pitch - e.recoil * 0.42, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(gx, baseY + 0.16, gz), _q, _s.set(1, 1, 1));
      _c3.setHex(0x39424f); _cw.setRGB(1, 0.9, 0.6);
      _c3.lerp(_cw, e.recoil * 0.5);
      POOL.gun.add(_m4, _c3);
    }

    /* ── cúpula do escudo ── */
    if (e.shield > 0) {
      const pulse = 1 + Math.sin(G.t * 7) * 0.03;
      _e.set(0, 0, 0, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(e.x, 0.85, e.z), _q, _s.set(1.15 * pulse, 1.15 * pulse, 1.15 * pulse));
      _c3.setHex(0x42e8ff);
      POOL.dome.add(_m4, _c3);
    }
  }

  POOL.torso.end(); POOL.head.end(); POOL.gun.end();
  POOL.ring.end(); POOL.blob.end(); POOL.dome.end();
}

/* ═══════════════ FX INSTANCIADOS ═══════════════ */
function renderFx(dt) {
  POOL.tracer.begin(); POOL.flash.begin(); POOL.spark.begin();
  POOL.wave.begin(); POOL.crate.begin(); POOL.nring.begin();
  const p = G.player;

  /* aura de ruído: anel compacto em volta do herói. O raio real vai no HUD —
     desenhar 12 unidades de raio em tela tomaria o ecrã inteiro. */
  p.noiseShow = damp(p.noiseShow || 0, p.alive ? (p.noiseR || 0) : 0, 9, dt);
  if (p.noiseShow > 0.4) {
    const heat = clamp(p.noiseShow / 12.5, 0, 1);
    const pulse = 1 + Math.sin(G.t * 6) * 0.05 * heat;
    const r = (0.8 + heat * 1.45) * pulse;
    _e.set(0, 0, 0, 'YXZ'); _q.setFromEuler(_e);
    _m4.compose(_v.set(p.x, 0.12, p.z), _q, _s.set(r, 1, r));
    _c.setRGB(0.25 + heat * 0.75, 0.85 - heat * 0.35, 1.0 - heat * 0.8)
      .multiplyScalar(0.35 + heat * 0.65);
    POOL.nring.add(_m4, _c);
  }

  /* rastros de tiro */
  for (let i = G.tracers.length - 1; i >= 0; i--) {
    const t = G.tracers[i]; t.t += dt;
    if (t.t >= t.life) { G.tracers.splice(i, 1); continue; }
    const k = 1 - t.t / t.life;
    const dx = t.x1 - t.x0, dz = t.z1 - t.z0, len = Math.hypot(dx, dz) || 0.01;
    _e.set(0, Math.atan2(dx, dz), 0, 'YXZ'); _q.setFromEuler(_e);
    _m4.compose(_v.set((t.x0 + t.x1) / 2, 0.78, (t.z0 + t.z1) / 2), _q, _s.set(k * 1.4 + 0.3, k * 1.4 + 0.3, len));
    POOL.tracer.add(_m4, _c.setHex(t.col).multiplyScalar(k * 1.5 + 0.2));
  }

  /* partículas e ondas */
  for (let i = G.fx.length - 1; i >= 0; i--) {
    const f = G.fx[i]; f.t += dt;
    if (f.t >= f.life) { G.fx.splice(i, 1); continue; }
    const k = 1 - f.t / f.life;

    if (f.kind === 'muzzle') {
      const sc = f.size * (0.6 + k * 2.6);
      _e.set(0, f.ang, 0, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(f.x, 0.82, f.z), _q, _s.set(sc * 0.7, 1, sc * 1.5));
      POOL.flash.add(_m4, _c.setHex(0xffd489).multiplyScalar(k * 2.2));
    } else if (f.kind === 'bit') {
      f.x += f.vx * dt; f.z += f.vz * dt; f.vx *= 0.9; f.vz *= 0.9;
      _e.set(f.t * 9, f.ang, f.t * 7, 'YXZ'); _q.setFromEuler(_e);
      const s = f.size * k;
      _m4.compose(_v.set(f.x, 0.5 + k * 0.35, f.z), _q, _s.set(s, s, s));
      POOL.spark.add(_m4, _c.setHex(f.col).multiplyScalar(k * 1.6));
    } else if (f.kind === 'dust') {
      const s = (1 - k) * 0.5 + 0.12;
      _e.set(0, 0, 0, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(f.x, 0.06, f.z), _q, _s.set(s, 1, s));
      POOL.wave.add(_m4, _c.setHex(0x8fa5b8).multiplyScalar(k * 0.28));
    } else if (f.kind === 'wave' || f.kind === 'noise') {
      const r = f.size * (1 - k) + 0.3;
      _e.set(0, 0, 0, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(f.x, 0.09, f.z), _q, _s.set(r, 1, r));
      POOL.wave.add(_m4, _c.setHex(f.col).multiplyScalar(k * (f.kind === 'noise' ? 0.5 : 1.1)));
    } else if (f.kind === 'spark' || f.kind === 'blood') {
      const s = k * 0.6 + 0.1;
      _e.set(0, f.ang, 0, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(f.x, 0.75, f.z), _q, _s.set(s, 1, s));
      POOL.flash.add(_m4, _c.setHex(f.kind === 'blood' ? 0xff2f45 : 0xffc46a).multiplyScalar(k * 1.4));
    }
  }

  /* itens no chão: cubo pulsante (o ícone vai no sprite) */
  const PC = { med: 0x5dff9b, armor: 0x42e8ff, ammo: 0xffb23f, boost: 0xff6bd5 };
  for (const it of G.pickups) {
    if (it.gone > 0 || !it.vis) continue;
    it.t += dt * 2.2;
    const y = 0.42 + Math.sin(it.t) * 0.11;
    _e.set(it.t * 0.5, it.t * 0.8, 0, 'YXZ'); _q.setFromEuler(_e);
    _m4.compose(_v.set(it.x, y, it.z), _q, _s.set(1, 1, 1));
    POOL.crate.add(_m4, _c.setHex(PC[it.kind]));
  }

  POOL.tracer.end(); POOL.flash.end(); POOL.spark.end();
  POOL.wave.end(); POOL.crate.end(); POOL.nring.end();
}

/* ═══════════════ SPRITES (brasões + ícones de item) ═══════════════ */
const SPR = { crest: [], pick: [], mats: {} };
function initSprites() {
  const L = new T.TextureLoader();
  const mat = key => {
    if (SPR.mats[key]) return SPR.mats[key];
    const t = L.load(GFX[key]); t.encoding = T.sRGBEncoding;
    return SPR.mats[key] = new T.SpriteMaterial({ map: t, transparent: true, depthTest: true, depthWrite: false });
  };
  SPR.mat = mat;
}
function renderSprites() {
  /* brasão do esquadrão sobre a cabeça (só de quem está visível) */
  let n = 0;
  for (const e of G.ents) {
    if (!e.visible || !e.alive) continue;
    let s = SPR.crest[n];
    if (!s) { s = new T.Sprite(SPR.mat(CREST[0])); s.renderOrder = 1000; scene.add(s); SPR.crest[n] = s; }
    s.material = SPR.mat(CREST[e.team % CREST.length]);
    s.position.set(e.x, 1.62, e.z);
    const sz = e === G.player ? 0.52 : 0.44;
    s.scale.set(sz, sz, 1);
    s.visible = true; n++;
  }
  for (let i = n; i < SPR.crest.length; i++) SPR.crest[i].visible = false;

  /* ícones dos itens */
  const IC = { med: 'p_med', armor: 'p_armor', ammo: 'p_ammo', boost: 'p_nade' };
  let m = 0;
  for (const it of G.pickups) {
    if (it.gone > 0 || !it.vis) continue;
    let s = SPR.pick[m];
    if (!s) { s = new T.Sprite(SPR.mat('p_med')); s.renderOrder = 1000; scene.add(s); SPR.pick[m] = s; }
    s.material = SPR.mat(IC[it.kind]);
    s.position.set(it.x, 1.05 + Math.sin(it.t) * 0.08, it.z);
    s.scale.set(0.62, 0.62, 1);
    s.visible = true; m++;
  }
  for (let i = m; i < SPR.pick.length; i++) SPR.pick[i].visible = false;
}

/* ═══════════════ CÂMERA ═══════════════ */
const PITCH = 1.14;           /* ~65° — inclinação que dá leitura 2.5D */
function updateCamera(dt) {
  const p = G.player;
  /* Enquadramento adaptativo. O aspect é travado antes da divisão: numa tela
     9:19.5 exigir 21 unidades de largura pediria 45 de altura — muito além do
     alcance da lanterna, o que encheria o ecrã de preto morto. */
  const a = clamp(cam.aspect, 0.72, 2.2);
  const needH = clamp(21 / a, 19.5, 29);
  const dist = needH / (2 * Math.tan(cam.fov * Math.PI / 360));

  /* leve antecipação na direção da mira — melhora a leitura do cone.
     Em retrato, um viés extra sobe o herói na tela: livra o painel de vitais
     e a zona dos polegares. */
  const lead = 2.2;
  const bias = cam.aspect < 0.95 ? needH * 0.13 : 0;
  const tx = p.x + p.ax * lead, tz = p.z + p.az * lead + bias;
  camTarget.x = damp(camTarget.x, tx, 6.5, dt);
  camTarget.z = damp(camTarget.z, tz, 6.5, dt);

  G.shakeT = Math.max(0, G.shakeT - dt * 1.6);
  const sk = G.shakeT * G.shakeT * 2.4;
  const sx = rand(-sk, sk), sz = rand(-sk, sk);

  cam.position.set(camTarget.x + sx, dist * Math.sin(PITCH), camTarget.z + dist * Math.cos(PITCH) + sz);
  cam.lookAt(camTarget.x, 0.6, camTarget.z);
  cam.updateMatrixWorld();
}

/* ═══════════════ HUD ═══════════════ */
const HUD = { last: 0, feed: [], dirs: [], blips: [] };
function hudInit() {
  const h = HEROES.find(x => x.id === G.heroId);
  $('heroIcon').style.backgroundImage = `url(${GFX[h.icon]})`;
  $('heroName').firstElementChild.textContent = h.name;
  $('heroRole').textContent = h.role + ' · ' + WEAPONS[h.weapon].name;
  $('wIcon').style.backgroundImage = `url(${GFX[WEAPONS[h.weapon].icon]})`;
  $('ability').style.backgroundImage = `url(${GFX[h.icon]})`;
  $('modeLbl').textContent = G.mode.name;
  $('feed').innerHTML = ''; HUD.feed.length = 0;
  $('dirs').innerHTML = ''; HUD.dirs.length = 0;
}
function hudAmmo() {
  const p = G.player;
  $('ammoT').textContent = p.ammo;
  $('ammoR').textContent = p.reserve;
}
function hudReload(on) { $('reload').hidden = !on; }
function hudHit() { const el = $('hitmark'); el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
function hudHurt(from) {
  const p = G.player;
  $('vig').style.opacity = clamp(1 - (p.hp / p.maxHp), 0.12, 0.85);
  shake(0.35);
  if (from) HUD.dirs.push({ ang: Math.atan2(from.x - p.x, from.z - p.z), t: 0, col: '#ff4d5e' });
  if (AU.ready) AU.tone(0.1, 220, 90, 'square', 0, 0, 10, false, 0.4);
}
function alertMsg(txt, col) {
  const el = $('alert');
  el.textContent = txt; el.style.color = col || '#42e8ff';
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
function onKill(from, target) {
  const fn = from ? from.name : 'ZONA';
  const fc = from ? TEAM_COL[from.team % TEAM_COL.length] : 0xff4d5e;
  const tc = TEAM_COL[target.team % TEAM_COL.length];
  addFeed(`<b style="color:#${fc.toString(16).padStart(6,'0')}">${fn}</b> ▸ <b style="color:#${tc.toString(16).padStart(6,'0')}">${target.name}</b>`);
  if (AU.ready) {
    const dx = target.x - G.player.x, dz = target.z - G.player.z;
    AU.tone(0.5, 300, 70, 'sawtooth', dx, dz, 26, false, 0.35);
  }
  if (from === G.player) { alertMsg('ABATE', '#5dff9b'); if (AU.ready) AU.tone(0.16, 900, 1500, 'square', 0, 0, 10, false, 0.4); }
  if (target === G.player) alertMsg('ELIMINADO', '#ff4d5e');

  /* controle de tickets do time */
  G.tickets[target.team]--;
  if (G.tickets[target.team] > 0) target.respawnT = 4.0;
  checkEnd();
}
function addFeed(html) {
  const el = document.createElement('div');
  el.className = 'fmsg'; el.innerHTML = html;
  $('feed').appendChild(el);
  HUD.feed.push({ el, t: 0 });
  if (HUD.feed.length > 5) { const o = HUD.feed.shift(); o.el.remove(); }
}
function updateHud(dt) {
  const p = G.player;
  $('hpF').style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`;
  $('apF').style.transform = `scaleX(${clamp((p.armor + p.shield) / Math.max(1, p.maxArmor), 0, 1)})`;
  $('hpT').textContent = Math.ceil(p.hp);
  $('apT').textContent = Math.ceil(p.armor + p.shield);

  /* habilidade */
  const ab = p.hero.ab, frac = clamp(1 - p.abCd / ab.cd, 0, 1);
  $('abCd').firstElementChild.style.strokeDashoffset = (295.3 * (1 - frac)).toFixed(1);
  $('ability').classList.toggle('cd', p.abCd > 0);
  $('abTxt').textContent = p.abCd > 0 ? Math.ceil(p.abCd) : '';

  $('vig').style.opacity = clamp(1 - p.hp / p.maxHp, 0, 1) * 0.6;

  /* medidor de ruído: raio real em que inimigos te escutam */
  const nr = p.noiseShow || 0;
  $('noiseF').style.width = clamp(nr / 21, 0, 1) * 100 + '%';
  $('noiseT').textContent = Math.round(nr) + 'm';

  /* indicadores de dano recebido */
  for (let i = HUD.dirs.length - 1; i >= 0; i--) {
    const d = HUD.dirs[i]; d.t += dt;
    if (d.t > 1.3) { if (d.el) d.el.remove(); HUD.dirs.splice(i, 1); continue; }
    if (!d.el) {
      d.el = document.createElement('div'); d.el.className = 'dind';
      d.el.innerHTML = '<i></i>'; $('dirs').appendChild(d.el);
    }
    d.el.style.transform = `rotate(${-d.ang}rad)`;
    d.el.style.opacity = (1 - d.t / 1.3).toFixed(2);
  }
  /* blips de som inimigo: direção sem posição exata (spec 2.2) */
  for (let i = HUD.blips.length - 1; i >= 0; i--) {
    const b = HUD.blips[i]; b.t += dt;
    if (b.t > 0.9) { if (b.el) b.el.remove(); HUD.blips.splice(i, 1); continue; }
    if (!b.el) {
      b.el = document.createElement('div'); b.el.className = 'dind';
      b.el.innerHTML = `<i style="--c:${b.col};height:6px;opacity:.55"></i>`;
      $('dirs').appendChild(b.el);
    }
    b.el.style.transform = `rotate(${-b.ang}rad)`;
    b.el.style.opacity = ((1 - b.t / 0.9) * 0.8).toFixed(2);
  }

  /* barra superior (texto só ~8×/s) */
  HUD.last += dt;
  if (HUD.last > 0.12) {
    HUD.last = 0;
    let alive = 0;
    for (const e of G.ents) if (e.alive) alive++;
    $('aliveLbl').textContent = alive;
    const s = ((performance.now() - G.startT) / 1000) | 0;
    $('timeLbl').textContent = `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;
    renderTeamDots();
    hudAmmo();
    hudReload(p.reloadT > 0);
  }
}
function renderTeamDots() {
  const box = $('teamDots');
  if (box.childElementCount !== G.mode.teams) {
    box.innerHTML = '';
    for (let t = 0; t < G.mode.teams; t++) {
      const d = document.createElement('div');
      d.className = 'tdot' + (t === 0 ? ' me' : '');
      d.innerHTML = `<i style="background:#${TEAM_COL[t].toString(16).padStart(6,'0')}"></i><span></span>`;
      box.appendChild(d);
    }
  }
  for (let t = 0; t < G.mode.teams; t++) {
    let alive = 0;
    for (const e of G.ents) if (e.team === t && e.alive) alive++;
    const d = box.children[t];
    d.lastElementChild.textContent = G.tickets[t] > 0 || alive ? alive : '✕';
    d.classList.toggle('dead', G.tickets[t] <= 0 && !alive);
  }
}

/* ═══════════════ MINIMAPA ═══════════════ */
const MM = { base: null, ctx: null, px: 4 };
function buildMinimapBase() {
  const c = document.createElement('canvas');
  c.width = MAP.w * MM.px; c.height = MAP.h * MM.px;
  const x = c.getContext('2d');
  x.fillStyle = '#0a121c'; x.fillRect(0, 0, c.width, c.height);
  for (let j = 0; j < MAP.h; j++) for (let i = 0; i < MAP.w; i++) {
    const t = MAP.g[idx(i, j)];
    x.fillStyle = t === 0 ? '#1c2f42' : t === 2 ? '#3d4a3a' : '#08101a';
    x.fillRect(i * MM.px, j * MM.px, MM.px, MM.px);
  }
  MM.base = c;
  MM.ctx = $('mm').getContext('2d');
}
function drawMinimap() {
  const g = MM.ctx, p = G.player, S = $('mm').width;
  const span = 34;                     /* unidades de mundo cobertas pelo minimapa */
  const k = S / span;                  /* px do minimapa por unidade de mundo */
  const f = k * TILE / MM.px;          /* px do minimapa por px do canvas base */
  g.clearRect(0, 0, S, S);
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(S / 2, S / 2);
  g.scale(f, f);
  g.drawImage(MM.base, -p.x * MM.px / TILE, -p.z * MM.px / TILE);
  g.restore();

  const W2 = (wx, wz) => [S / 2 + (wx - p.x) * k, S / 2 + (wz - p.z) * k];

  /* zona letal */
  if (G.zone.on) {
    const [zx, zy] = W2(G.zone.x, G.zone.z);
    g.strokeStyle = 'rgba(255,120,60,.8)'; g.lineWidth = 2;
    g.beginPath(); g.arc(zx, zy, G.zone.r * k, 0, TAU); g.stroke();
  }
  /* cone de visão */
  const aim = Math.atan2(p.ax, p.az);
  g.fillStyle = 'rgba(66,232,255,.14)';
  g.beginPath(); g.moveTo(S / 2, S / 2);
  g.arc(S / 2, S / 2, p.sightR * k, Math.PI / 2 - aim - p.hero.cone / 2, Math.PI / 2 - aim + p.hero.cone / 2);
  g.closePath(); g.fill();

  /* itens visíveis */
  const PC = { med: '#5dff9b', armor: '#42e8ff', ammo: '#ffb23f', boost: '#ff6bd5' };
  for (const it of G.pickups) {
    if (it.gone > 0 || !it.vis) continue;
    const [x, y] = W2(it.x, it.z);
    g.fillStyle = PC[it.kind]; g.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  /* entidades detectadas */
  for (const e of G.ents) {
    if (!e.alive || !e.visible || e === p) continue;
    const [x, y] = W2(e.x, e.z);
    g.fillStyle = '#' + TEAM_COL[e.team % TEAM_COL.length].toString(16).padStart(6, '0');
    g.beginPath(); g.arc(x, y, e.team === p.team ? 3 : 3.5, 0, TAU); g.fill();
    if (e.team !== p.team) { g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(); }
  }
  /* ecos de som recentes */
  for (const n of G.noises) {
    if (n.team === p.team || n.t > 0.5) continue;
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d > n.r) continue;
    const [x, y] = W2(n.x, n.z);
    g.strokeStyle = `rgba(255,220,140,${(1 - n.t / 0.5) * 0.75})`;
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(x, y, 3 + n.t * 14, 0, TAU); g.stroke();
  }
  /* jogador — seta desenhada apontando para +y; rotate(-aim) alinha com a mira */
  g.save(); g.translate(S / 2, S / 2); g.rotate(-aim);
  g.fillStyle = '#eafcff';
  g.beginPath(); g.moveTo(0, 6); g.lineTo(4.2, -4.5); g.lineTo(0, -2.4); g.lineTo(-4.2, -4.5); g.closePath(); g.fill();
  g.restore();
}

/* ═══════════════ FLUXO DA PARTIDA ═══════════════ */
function checkEnd() {
  if (G.over) return;
  let live = 0, lastTeam = -1;
  for (let t = 0; t < G.mode.teams; t++) {
    let any = G.tickets[t] > 0;
    if (!any) for (const e of G.ents) if (e.team === t && e.alive) { any = true; break; }
    if (any) { live++; lastTeam = t; }
  }
  G.teamsAlive = live;
  if (live <= 1) endMatch(lastTeam === 0);
}
function respawnEnt(e) {
  /* nasce no ponto mais afastado dos inimigos vivos */
  let best = MAP.spawns[0], bd = -1;
  for (const s of MAP.spawns) {
    let d = 1e9;
    for (const o of G.ents) if (o.alive && o.team !== e.team) d = Math.min(d, (o.x - s.x) ** 2 + (o.z - s.z) ** 2);
    if (d > bd) { bd = d; best = s; }
  }
  let sx = best.x, sz = best.z;
  for (let a = 0; a < 20; a++) {
    const ang = Math.random() * TAU, r = Math.random() * 3;
    const cx = best.x + Math.cos(ang) * r, cz = best.z + Math.sin(ang) * r;
    if (!circleHits(cx, cz, 0.42)) { sx = cx; sz = cz; break; }
  }
  e.x = sx; e.z = sz; e.alive = true; e.deadT = 0;
  e.hp = e.maxHp; e.armor = e.maxArmor; e.shield = 0;
  e.ammo = e.w.mag; e.reserve = Math.max(e.reserve, e.w.mag * 3);
  e.reloadT = 0; e.fireCd = 0; e.abCd = Math.min(e.abCd, 4);
  e.healT = 0; e.spdT = 0; e.quietT = 0; e.dmgBoostT = 0;
  e.respawnT = 0;
  if (e.isPlayer) { camTarget.x = e.x; camTarget.z = e.z; alertMsg('RECONECTADO', '#42e8ff'); }
}
function endMatch(won) {
  if (G.over) return;
  G.over = true; G.running = false;
  const secs = ((performance.now() - G.startT) / 1000) | 0;
  $('rTitle').textContent = won ? 'VITÓRIA' : 'DERROTA';
  $('rTitle').className = won ? 'win' : 'lose';
  $('rSub').textContent = won ? 'ESQUADRÃO SOBREVIVENTE' : 'ESQUADRÃO ELIMINADO';
  $('rK').textContent = G.kills;
  $('rD').textContent = G.dmg;
  $('rT').textContent = `${(secs / 60) | 0}:${String(secs % 60).padStart(2, '0')}`;

  const rows = G.ents.slice().sort((a, b) => b.kills - a.kills || b.dmgDone - a.dmgDone);
  $('board').innerHTML = rows.map(e =>
    `<div class="brow${e.isPlayer ? ' me' : ''}">
       <i style="background:#${TEAM_COL[e.team % TEAM_COL.length].toString(16).padStart(6,'0')}"></i>
       <u>${e.name}</u><span style="color:#7d93a8;font-size:9px">${e.hero.role}</span>
       <s>${e.kills} ab · ${Math.round(e.dmgDone)}</s>
     </div>`).join('');
  setTimeout(() => { $('results').classList.remove('hide'); }, 1100);
}

/* ═══════════════ ATUALIZAÇÃO DE ESTADO POR FRAME ═══════════════ */
function updateStatuses(e, dt) {
  if (e.abCd > 0) e.abCd -= dt;
  if (e.quietT > 0) e.quietT -= dt;
  if (e.spdT > 0) e.spdT -= dt;
  if (e.dmgBoostT > 0) e.dmgBoostT -= dt;
  if (e.shieldT > 0) { e.shieldT -= dt; if (e.shieldT <= 0) e.shield = 0; }
  if (e.healT > 0) { e.healT -= dt; e.hp = Math.min(e.maxHp, e.hp + e.healRate * dt); }
}
function updatePickups(dt) {
  const p = G.player;
  for (const it of G.pickups) {
    if (it.gone > 0) { it.gone -= dt; if (it.gone <= 0) { it.gone = 0; it.taken = false; } continue; }
    if (it.taken) continue;
    /* visível só dentro do cone/periferia — sem revelar loot no escuro */
    const dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz);
    it.vis = d < p.hero.periph ? losFree(p.x, p.z, it.x, it.z)
      : d < p.sightR && (dx * p.ax + dz * p.az) / (d || 1) >= Math.cos(p.hero.cone / 2) && losFree(p.x, p.z, it.x, it.z);

    /* coleta automática ao pisar em cima (spec 2.4) */
    for (const e of G.ents) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - it.x, e.z - it.z) > 0.75) continue;
      let got = false;
      if (it.kind === 'med' && e.hp < e.maxHp) { e.hp = Math.min(e.maxHp, e.hp + 45); got = true; }
      else if (it.kind === 'armor' && e.armor < e.maxArmor) { e.armor = Math.min(e.maxArmor, e.armor + 40); got = true; }
      else if (it.kind === 'ammo' && e.reserve < e.w.mag * 6) { e.reserve += e.w.mag * 3; got = true; }
      else if (it.kind === 'boost' && e.dmgBoostT <= 0) { e.dmgBoostT = 12; got = true; }
      if (got) {
        it.taken = true; it.gone = 22; it.vis = false;
        pushFx('wave', it.x, it.z, 0, 0.45, 1.6, 0x9ff0ff);
        if (e.isPlayer && AU.ready) { AU.tone(0.09, 700, 1000, 'sine', 0, 0, 10, false, 0.35); setTimeout(() => AU.tone(0.11, 1000, 1400, 'sine', 0, 0, 10, false, 0.3), 70); }
        break;
      }
    }
  }
}
function updateZone(dt) {
  const Z = G.zone;
  if (!Z.on) return;
  Z.next -= dt;
  if (Z.next <= 0 && Z.tr > 10) { Z.tr *= 0.62; Z.next = 26; alertMsg('ZONA ENCOLHENDO', '#ffb23f'); }
  Z.r = damp(Z.r, Z.tr, 0.35, dt);
  for (const e of G.ents) {
    if (!e.alive) continue;
    if (Math.hypot(e.x - Z.x, e.z - Z.z) > Z.r) {
      e.hp -= 9 * dt;
      if (e.hp <= 0) { e.hp = 0; e.alive = false; e.deadT = 0; e.dieRoll = 1; onKill(null, e); }
      else if (e.isPlayer) $('vig').style.opacity = 0.55;
    }
  }
}
function updateNoises(dt) {
  const p = G.player;
  for (let i = G.noises.length - 1; i >= 0; i--) {
    const n = G.noises[i];
    if (n.t === 0) {
      /* som inimigo vira só direção no HUD — sem revelar a posição exata */
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (n.team !== p.team && d < n.r)
        HUD.blips.push({ ang: Math.atan2(n.x - p.x, n.z - p.z), t: 0, col: n.kind === 'shot' ? '#ffb23f' : '#8ee6ff' });
    }
    n.t += dt;
    if (n.t > n.life) G.noises.splice(i, 1);
  }
}

/* ═══════════════ LOOP ═══════════════ */
let lastT = 0, fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!G.running && G.over) { renderOnly(); return; }
  if (!G.running) return;

  let dt = (now - lastT) / 1000;
  lastT = now;
  if (!(dt > 0)) return;
  dt = Math.min(dt, 0.05);            /* trava para não teletransportar após um stall */
  G.t += dt;

  const p = G.player;
  IN.pollKeys();

  /* ── mira do jogador ── */
  if (p.alive) {
    if (IN.touch) {
      if (IN.aimActive) {
        const l = Math.hypot(IN.aimX, IN.aimZ) || 1;
        const want = Math.atan2(IN.aimX / l, IN.aimZ / l);
        const cur = Math.atan2(p.ax, p.az);
        const na = cur + angDelta(cur, want) * clamp(16 * dt, 0, 1);
        p.ax = Math.sin(na); p.az = Math.cos(na);
      } else if (p.sp > 0.4) {              /* sem stick direito, mira segue o movimento */
        const want = Math.atan2(IN.mx, IN.mz);
        const cur = Math.atan2(p.ax, p.az);
        const na = cur + angDelta(cur, want) * clamp(6 * dt, 0, 1);
        p.ax = Math.sin(na); p.az = Math.cos(na);
      }
    } else if (IN.ndc.has) {
      /* NDC → plano do chão: intersecta o raio da câmera com y = 0.6 */
      _v.set(IN.ndc.x, IN.ndc.y, 0.5).unproject(cam);
      const dir = _v.sub(cam.position).normalize();
      if (Math.abs(dir.y) > 1e-4) {
        const t = (0.6 - cam.position.y) / dir.y;
        if (t > 0) {
          const wx = cam.position.x + dir.x * t, wz = cam.position.z + dir.z * t;
          const dx = wx - p.x, dz = wz - p.z, l = Math.hypot(dx, dz);
          if (l > 0.2) { p.ax = dx / l; p.az = dz / l; }
        }
      }
    }
    moveEnt(p, IN.mx, IN.mz, 1, dt, IN.crouch, IN.sprint);
    if (IN.abilityQ) useAbility(p);
  }
  IN.abilityQ = false;

  /* ── entidades ── */
  for (const e of G.ents) {
    updateStatuses(e, dt);
    if (!e.alive) {
      if (e.respawnT > 0) { e.respawnT -= dt; if (e.respawnT <= 0) respawnEnt(e); }
      continue;
    }
    if (e === p) { updateCombat(e, dt); continue; }
    /* bots distantes e fora de combate pensam a 12Hz para poupar CPU */
    const far = (e.x - p.x) ** 2 + (e.z - p.z) ** 2 > 2500;
    if (far && e.ai.st === 'patrol') {
      e.ai.slow = (e.ai.slow || 0) + dt;
      if (e.ai.slow < 0.083) { continue; }
      updateAI(e, e.ai.slow); e.ai.slow = 0;
    } else updateAI(e, dt);
  }

  updateNoises(dt);
  updatePickups(dt);
  updateZone(dt);
  updateVisibility(p, dt);

  /* ── render ── */
  updateCamera(dt);
  updateMask(p);
  renderEnts(dt);
  renderFx(dt);
  renderSprites();
  updateHud(dt);
  drawMinimap();

  fogQuad.material.uniforms.uInvVP.value
    .multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
  fogQuad.material.uniforms.uTime.value = G.t;

  renderer.setRenderTarget(maskRT);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(maskScene, maskCam);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x02040a, 1);
  renderer.render(scene, cam);

  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
}
function renderOnly() { renderer.render(scene, cam); }

/* ═══════════════ MENUS ═══════════════ */
let selMode = 'tdm', selHero = 'trooper';
function buildMenu() {
  const ml = $('modeList');
  ml.innerHTML = MODES.map(m =>
    `<button class="mode pe${m.id === selMode ? ' sel' : ''}" data-m="${m.id}">
       <b>${m.name}</b><span>${m.desc}</span></button>`).join('');
  ml.onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    selMode = b.dataset.m;
    [...ml.children].forEach(c => c.classList.toggle('sel', c.dataset.m === selMode));
  };

  const bar = (lbl, v) => `<div class="stat"><u>${lbl}</u><i style="--v:${Math.round(v * 100)}%"></i></div>`;
  $('heroList').innerHTML = HEROES.map(h => {
    const w = WEAPONS[h.weapon];
    const dps = w.dmg * w.pellets * w.rps;
    return `<button class="hcard pe${h.id === selHero ? ' sel' : ''}" data-h="${h.id}">
      <div class="hh"><i style="background-image:url(${GFX[w.icon]})"></i>
        <div><b>${h.name}</b><em>${h.role}</em></div></div>
      ${bar('DANO', clamp(dps / 130, .12, 1))}
      ${bar('VIDA', (h.hp + h.armor) / 265)}
      ${bar('VELOC', (h.speed - 3.7) / 2.2)}
      ${bar('ALCANCE', w.range / 22)}
      ${bar('FURTIV', 1 - (h.noiseMul - .5) / 1.0)}
      <div class="perk">${w.name}<br>${h.ab.name} — ${h.ab.txt}<br><span style="color:#7d93a8">${h.perk}</span></div>
    </button>`;
  }).join('');
  $('heroList').onclick = e => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    selHero = b.dataset.h;
    [...$('heroList').children].forEach(c => c.classList.toggle('sel', c.dataset.h === selHero));
  };
}

function startMatch() {
  AU.init(); AU.resume();
  $('menu').classList.add('hide');
  $('results').classList.add('hide');
  $('vig').style.opacity = 0;

  spawnMatch(selMode, selHero);
  G.tickets = new Array(G.mode.teams).fill(0)
    .map(() => (G.mode.id === 'tdm' || G.mode.id === 'duo') ? G.mode.per * 3 : G.mode.per);

  buildMinimapBase();
  hudInit();
  hudAmmo();
  alertMsg(G.mode.name, '#42e8ff');
  lastT = performance.now();
}

/* ═══════════════ BOOT ═══════════════ */
function boot() {
  IN.init();
  initGfx();
  initSprites();
  buildMenu();

  $('playBtn').onclick = () => { AU.init(); AU.resume(); startMatch(); };
  $('againBtn').onclick = () => startMatch();
  $('menuBtn').onclick = () => { $('results').classList.add('hide'); $('menu').classList.remove('hide'); };
  addEventListener('pointerdown', () => AU.resume(), { once: true });
  addEventListener('touchstart', () => AU.resume(), { once: true });

  /* hook de inspeção — só com ?debug na URL */
  if (location.search.includes('debug'))
    window.NF = { G, POOL, MAP, scene, cam, renderer, IN, AU, maskRT, fogQuad,
                  applyDamage, useAbility, checkEnd, endMatch, spawnMatch };

  /* cena vazia até a primeira partida — mantém o loop vivo */
  genMap(30, 30, 8); buildWorld();
  requestAnimationFrame(t => { lastT = t; frame(t); });
  setTimeout(() => $('load').classList.add('gone'), 240);
}
boot();
