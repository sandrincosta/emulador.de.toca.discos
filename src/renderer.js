// Toca Disco — interface
'use strict';

const api = window.tocaDisco;
const $ = (id) => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';

// ---------------- geometria do toca-discos ----------------
const C = { x: 310, y: 320 };        // centro do disco
const PIVOT = { x: 640, y: 110 };    // pivô do braço
const ARM_L = 429;                   // pivô -> agulha
const R_OUT = 276;                   // primeira faixa
const R_IN = 112;                    // última faixa (antes do selo)
const RPM_DEG_PER_SEC = (100 / 3) * 360 / 60; // 33⅓ rpm = 200°/s

function tipAt(deg) {
  const r = (deg * Math.PI) / 180;
  return { x: PIVOT.x - ARM_L * Math.sin(r), y: PIVOT.y + ARM_L * Math.cos(r) };
}
function angleForRadius(radius) {
  // a distância agulha-centro diminui conforme o ângulo cresce (0°..55°)
  let lo = 0, hi = 56;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const p = tipAt(mid);
    if (Math.hypot(p.x - C.x, p.y - C.y) > radius) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
const ANGLE_REST = 0;
const ANGLE_START = angleForRadius(R_OUT);
const ANGLE_END = angleForRadius(R_IN);

function buildGrooves() {
  const g = $('grooves');
  // sulcos finos
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 104; r <= 286; r += 1.35) {
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('cx', C.x); c.setAttribute('cy', C.y); c.setAttribute('r', r.toFixed(2));
    c.setAttribute('fill', 'none');
    const light = rand() > 0.5;
    c.setAttribute('stroke', light ? '#2a2a2d' : '#000');
    c.setAttribute('stroke-opacity', (0.25 + rand() * 0.45).toFixed(2));
    c.setAttribute('stroke-width', '0.6');
    g.appendChild(c);
  }
  // espaços entre faixas (anéis mais lisos/escuros)
  [128, 156, 189, 214, 246].forEach((r) => {
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('cx', C.x); c.setAttribute('cy', C.y); c.setAttribute('r', r);
    c.setAttribute('fill', 'none'); c.setAttribute('stroke', '#050505'); c.setAttribute('stroke-width', '2.4');
    g.appendChild(c);
  });
  // área lisa (dead wax) e borda
  [[101, 6, '#0a0a0b'], [287, 3, '#121214']].forEach(([r, w, col]) => {
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('cx', C.x); c.setAttribute('cy', C.y); c.setAttribute('r', r);
    c.setAttribute('fill', 'none'); c.setAttribute('stroke', col); c.setAttribute('stroke-width', w);
    g.appendChild(c);
  });
}

function wedge(a1, a2, rr = 292) {
  const p = (a) => {
    const t = (a * Math.PI) / 180;
    return `${(C.x + rr * Math.cos(t)).toFixed(1)} ${(C.y + rr * Math.sin(t)).toFixed(1)}`;
  };
  return `M${C.x} ${C.y} L${p(a1)} A${rr} ${rr} 0 0 1 ${p(a2)} Z`;
}
function buildSheens() {
  const g = $('sheens');
  // dois reflexos largos e dois finos, como luz de estúdio batendo no vinil
  [[-158, -128, 1], [22, 52, 1], [-120, -112, 0.5], [60, 66, 0.45]].forEach(([a1, a2, op]) => {
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', wedge(a1, a2));
    path.setAttribute('fill', 'url(#sheen)');
    path.setAttribute('opacity', op);
    g.appendChild(path);
  });
}

// ---------------- estado ----------------
const state = {
  item: null,
  isPlaying: false,
  progressMs: 0,
  durationMs: 0,
  fetchedAt: 0,
  shuffle: false,
  repeat: 'off',
  volume: null,
  device: null,
  lastImage: null,
  draggingVolume: false,
};

let recordAngle = 0;
let recordSpeed = 0;      // °/s atual (com inércia)
let armAngle = ANGLE_REST;
let lastFrame = performance.now();

function currentProgress() {
  if (!state.item) return 0;
  const p = state.isPlaying ? state.progressMs + (Date.now() - state.fetchedAt) : state.progressMs;
  return Math.max(0, Math.min(p, state.durationMs));
}

const fmt = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------------- animação ----------------
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  // giro do disco com inércia (acelera/freia como um prato real)
  const target = state.isPlaying && state.item ? RPM_DEG_PER_SEC : 0;
  const k = target > recordSpeed ? 1.6 : 1.1;
  recordSpeed += (target - recordSpeed) * Math.min(1, dt * k);
  if (Math.abs(recordSpeed) < 0.05 && target === 0) recordSpeed = 0;
  recordAngle = (recordAngle + recordSpeed * dt) % 360;
  $('spin').setAttribute('transform', `rotate(${recordAngle.toFixed(2)} ${C.x} ${C.y})`);

  // braço segue o progresso da faixa (de fora para dentro)
  let armTarget = ANGLE_REST;
  if (state.item) {
    const frac = state.durationMs ? currentProgress() / state.durationMs : 0;
    armTarget = ANGLE_START + (ANGLE_END - ANGLE_START) * frac;
  }
  const diff = armTarget - armAngle;
  armAngle += Math.abs(diff) > 0.6 ? diff * Math.min(1, dt * 2.2) : diff * Math.min(1, dt * 8);
  $('tonearm').setAttribute('transform', `translate(${PIVOT.x} ${PIVOT.y}) rotate(${armAngle.toFixed(3)})`);
  $('tonearm').classList.toggle('lifted', !state.isPlaying || Math.abs(diff) > 0.6);

  // barra de progresso
  const prog = currentProgress();
  const pct = state.durationMs ? (prog / state.durationMs) * 100 : 0;
  $('fill').style.width = `${pct}%`;
  $('cur').textContent = fmt(prog);
  $('rem').textContent = `-${fmt(state.durationMs - prog)}`;

  requestAnimationFrame(frame);
}

// ---------------- renderização dos dados ----------------
function setImage(url) {
  if (url === state.lastImage) return;
  state.lastImage = url;
  const cover = $('cover'), bg = $('bg'), label = $('labelArt');
  cover.classList.remove('on'); bg.classList.remove('on');
  if (!url) {
    label.setAttribute('href', '');
    $('coverEmpty').hidden = false;
    return;
  }
  const img = new Image();
  img.onload = () => {
    if (state.lastImage !== url) return;
    cover.src = url; bg.src = url;
    label.setAttribute('href', url);
    $('coverEmpty').hidden = true;
    requestAnimationFrame(() => { cover.classList.add('on'); bg.classList.add('on'); });
  };
  img.src = url;
}

function render() {
  const it = state.item;
  if (!it) {
    $('title').textContent = 'Nada tocando';
    $('artist').textContent = 'Dê play no Spotify em qualquer aparelho';
    $('album').textContent = '';
    setImage(null);
  } else {
    const isEpisode = it.type === 'episode';
    $('title').textContent = it.name || '—';
    $('artist').textContent = isEpisode
      ? (it.show && it.show.name) || ''
      : (it.artists || []).map((a) => a.name).join(', ');
    const album = isEpisode ? null : it.album;
    const year = album && album.release_date ? ` · ${album.release_date.slice(0, 4)}` : '';
    $('album').textContent = album ? `${album.name}${year}` : '';
    const images = (album && album.images) || it.images || (it.show && it.show.images) || [];
    setImage(images[0] ? images[0].url : null);
  }
  document.title = it ? `${it.name} — Toca Disco` : 'Toca Disco';

  $('icoPlay').toggleAttribute('hidden', state.isPlaying);
  $('icoPause').toggleAttribute('hidden', !state.isPlaying);
  $('shuffle').classList.toggle('active', state.shuffle);
  $('repeat').classList.toggle('active', state.repeat !== 'off');
  $('repeatOne').hidden = state.repeat !== 'track';
  $('device').textContent = state.device ? `Tocando em ${state.device.name}` : '';
  if (state.volume != null && !state.draggingVolume) setVolumeUi(state.volume);
  document.querySelector('.controls').classList.toggle('disabled', !state.device);
  if (window.VinylFX) window.VinylFX.setPlaying(Boolean(state.item && state.isPlaying));
}

function setVolumeUi(v) {
  $('vol').value = v;
  $('vol').style.setProperty('--v', `${v}%`);
}

// ---------------- Spotify ----------------
let pollTimer = null;
let backoffUntil = 0;

async function poll() {
  clearTimeout(pollTimer);
  if (Date.now() < backoffUntil) { pollTimer = setTimeout(poll, backoffUntil - Date.now()); return; }
  try {
    const res = await api.api('GET', '/me/player?additional_types=episode');
    if (res.status === 401) { showSetup('Sua sessão expirou. Conecte de novo.'); return; }
    if (res.status === 429) {
      backoffUntil = Date.now() + (res.retryAfter || 5) * 1000;
    } else if (res.status === 204 || !res.data || !res.data.device) {
      Object.assign(state, { item: null, isPlaying: false, progressMs: 0, durationMs: 0, device: null });
      render();
    } else if (res.status === 200) {
      const d = res.data;
      const prevId = state.item && state.item.id;
      state.item = d.item || null;
      state.isPlaying = Boolean(d.is_playing);
      state.progressMs = d.progress_ms || 0;
      state.durationMs = (d.item && d.item.duration_ms) || 0;
      state.fetchedAt = Date.now();
      state.shuffle = Boolean(d.shuffle_state);
      state.repeat = d.repeat_state || 'off';
      state.device = d.device || null;
      state.volume = d.device && d.device.volume_percent != null ? d.device.volume_percent : state.volume;
      if (state.item && state.item.id !== prevId) document.body.dataset.track = state.item.id || '';
      render();
    }
  } catch (e) {
    console.warn('poll falhou', e);
  }
  // mais rápido perto do fim da faixa para trocar de disco sem atraso
  const remaining = state.durationMs - currentProgress();
  const delay = state.isPlaying && remaining < 4000 ? Math.max(400, remaining + 300) : 2000;
  pollTimer = setTimeout(poll, delay);
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
}

async function command(method, endpoint, optimistic) {
  if (optimistic) { optimistic(); render(); }
  const res = await api.api(method, endpoint);
  if (res.status === 403) toast('O Spotify recusou o comando. Controlar a reprodução exige Spotify Premium.');
  else if (res.status === 404) toast('Nenhum aparelho ativo. Abra o Spotify e dê play em algum lugar.');
  else if (res.status >= 400) toast(`Não foi possível executar (erro ${res.status}).`);
  setTimeout(poll, 350);
}

function bindControls() {
  $('play').addEventListener('click', () => {
    if (state.isPlaying) {
      command('PUT', '/me/player/pause', () => { state.progressMs = currentProgress(); state.fetchedAt = Date.now(); state.isPlaying = false; });
    } else {
      command('PUT', '/me/player/play', () => { state.fetchedAt = Date.now(); state.isPlaying = true; });
    }
  });
  $('next').addEventListener('click', () => command('POST', '/me/player/next'));
  $('prev').addEventListener('click', () => command('POST', '/me/player/previous'));
  $('shuffle').addEventListener('click', () => {
    const v = !state.shuffle;
    command('PUT', `/me/player/shuffle?state=${v}`, () => { state.shuffle = v; });
  });
  $('repeat').addEventListener('click', () => {
    const order = ['off', 'context', 'track'];
    const v = order[(order.indexOf(state.repeat) + 1) % 3];
    command('PUT', `/me/player/repeat?state=${v}`, () => { state.repeat = v; });
  });

  $('bar').addEventListener('click', (e) => {
    if (!state.item || !state.durationMs) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const pos = Math.round(frac * state.durationMs);
    command('PUT', `/me/player/seek?position_ms=${pos}`, () => { state.progressMs = pos; state.fetchedAt = Date.now(); });
  });

  const vol = $('vol');
  let volTimer;
  vol.addEventListener('input', () => {
    state.draggingVolume = true;
    setVolumeUi(vol.value);
    clearTimeout(volTimer);
    volTimer = setTimeout(() => {
      const v = Number(vol.value);
      command('PUT', `/me/player/volume?volume_percent=${v}`, () => { state.volume = v; })
        .finally(() => { state.draggingVolume = false; });
    }, 250);
  });

  document.addEventListener('keydown', (e) => {
    if (!$('setup').hidden || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    else if (e.code === 'ArrowRight') $('next').click();
    else if (e.code === 'ArrowLeft') $('prev').click();
  });

  $('logout').addEventListener('click', async () => {
    await api.logout();
    clearTimeout(pollTimer);
    Object.assign(state, { item: null, isPlaying: false, device: null });
    render();
    showSetup('');
  });
}

// ---------------- configuração / login ----------------
async function showSetup(msg) {
  clearTimeout(pollTimer);
  const st = await api.status();
  $('clientId').value = st.clientId || '';
  $('redirectUri').textContent = st.redirectUri;
  $('setupMsg').textContent = msg || '';
  $('setup').hidden = false;
}

function bindSetup() {
  document.querySelectorAll('[data-ext]').forEach((a) =>
    a.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(a.dataset.ext); }));

  $('connect').addEventListener('click', async () => {
    const id = $('clientId').value.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) { $('setupMsg').textContent = 'O Client ID tem 32 caracteres (letras e números).'; return; }
    $('connect').disabled = true;
    $('setupMsg').style.color = 'var(--muted)';
    $('setupMsg').textContent = 'Abrindo o navegador para você autorizar…';
    const r = await api.login(id);
    $('connect').disabled = false;
    $('setupMsg').style.color = '';
    if (r.ok) { $('setup').hidden = true; poll(); }
    else $('setupMsg').textContent = r.error || 'Não foi possível conectar.';
  });
}

// ---------------- início ----------------
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = src; sc.onload = resolve; sc.onerror = reject;
    document.body.appendChild(sc);
  });
}

async function init() {
  // controlador de textura de vinil (vinyl-noise-worklet.js precisa vir antes de vinyl-fx.js)
  loadScript('vinyl-noise-worklet.js').then(() => loadScript('vinyl-fx.js')).then(render)
    .catch((e) => console.warn('textura de vinil indisponível', e));
  buildGrooves();
  buildSheens();
  bindControls();
  bindSetup();
  render();
  requestAnimationFrame(frame);
  const st = await api.status();
  if (st.loggedIn) poll(); else showSetup('');
}

init();
