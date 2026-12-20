// Controlador "Textura de vinil": liga/desliga + botões de CHIADO e ESTALOS.
// O som do Spotify não passa pelo app, então a textura é gerada aqui e tocada
// junto, só enquanto a música estiver tocando.
'use strict';

(function () {
  const KEY = 'tocaDisco.vinylFx';
  const DEFAULTS = { on: true, hiss: 0.35, crackle: 0.45 };
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  const st = Object.assign({}, DEFAULTS, saved || {}, { playing: false });

  let ctx = null, node = null, gen = null, initPromise = null, suspendTimer = null;

  function save() {
    localStorage.setItem(KEY, JSON.stringify({ on: st.on, hiss: st.hiss, crackle: st.crackle }));
  }

  function ensureAudio() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      ctx = new AudioContext({ latencyHint: 'playback' });
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 22;
      const tone = ctx.createBiquadFilter();     // tira o excesso de agudo, soa mais "quente"
      tone.type = 'lowpass'; tone.frequency.value = 9000;
      hp.connect(tone).connect(ctx.destination);
      try {
        await ctx.audioWorklet.addModule('vinyl-noise-worklet.js');
        node = new AudioWorkletNode(ctx, 'vinyl-noise', { numberOfInputs: 0, outputChannelCount: [2] });
      } catch (e) {
        console.warn('AudioWorklet indisponível, usando fallback', e);
        gen = new VinylNoiseGen(ctx.sampleRate); // definido em vinyl-noise-worklet.js
        node = ctx.createScriptProcessor(2048, 0, 2);
        node.onaudioprocess = (ev) => gen.fill(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1));
      }
      node.connect(hp);
    })();
    return initPromise;
  }

  function setParam(name, value) {
    if (!node) return;
    if (gen) gen[name] = value;
    else node.parameters.get(name).setValueAtTime(value, ctx.currentTime);
  }

  async function apply() {
    const active = st.on && st.playing;
    updateUi();
    if (!active && !ctx) return;
    await ensureAudio();
    setParam('hiss', st.hiss);
    setParam('crackle', st.crackle);
    setParam('active', active ? 1 : 0);
    clearTimeout(suspendTimer);
    if (active) {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } else {
      // espera o fade terminar e pausa o áudio para não gastar CPU
      suspendTimer = setTimeout(() => { if (!(st.on && st.playing)) ctx.suspend().catch(() => {}); }, 1200);
    }
  }

  // ---------------- interface (montada aqui mesmo, no canto do toca-discos) ----------------
  function el(tag, cls, attrs, children) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    (children || []).forEach((c) => e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return e;
  }
  function knob(param, label) {
    return el('div', 'fx-knob-wrap', {}, [
      el('div', 'knob', { 'data-param': param, 'data-label': label, tabindex: '0', role: 'slider',
        'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100' },
      [el('div', 'knob-cap', {}, [el('i')])]),
      el('span', '', {}, [label.toUpperCase()]),
    ]);
  }
  const power = el('button', 'fx-power', { id: 'fxPower', 'aria-pressed': 'true', title: 'Liga/desliga a textura de vinil' },
    [el('span', 'fx-led'), el('span', 'fx-switch', {}, [el('span', 'fx-thumb')])]);
  const root = el('div', 'fx', { id: 'fx', role: 'group', 'aria-label': 'Textura de vinil' }, [
    el('div', 'fx-screw tl'), el('div', 'fx-screw tr'), el('div', 'fx-screw bl'), el('div', 'fx-screw br'),
    el('div', 'fx-head', {}, [el('span', 'fx-title', {}, ['TEXTURA VINIL']), power]),
    el('div', 'fx-knobs', {}, [knob('hiss', 'Chiado'), knob('crackle', 'Estalos')]),
  ]);
  document.querySelector('.deck').appendChild(root);
  const knobs = Array.from(root.querySelectorAll('.knob'));

  function updateUi() {
    root.classList.toggle('on', st.on);
    root.classList.toggle('live', st.on && st.playing);
    power.setAttribute('aria-pressed', String(st.on));
    knobs.forEach((k) => {
      const v = st[k.dataset.param];
      k.style.setProperty('--deg', `${(v * 270).toFixed(1)}deg`);
      k.querySelector('.knob-cap').style.transform = `rotate(${(-135 + v * 270).toFixed(1)}deg)`;
      k.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      k.title = `${k.dataset.label}: ${Math.round(v * 100)}%`;
    });
  }

  function setValue(param, v) {
    st[param] = Math.min(1, Math.max(0, v));
    save();
    updateUi();
    if (node) setParam(param, st[param]);
  }

  power.addEventListener('click', () => {
    st.on = !st.on;
    save();
    apply();
  });

  knobs.forEach((k) => {
    const param = k.dataset.param;
    let startY = 0, startV = 0, dragging = false;
    k.addEventListener('pointerdown', (e) => {
      dragging = true; startY = e.clientY; startV = st[param];
      k.setPointerCapture(e.pointerId);
      k.classList.add('grab');
    });
    k.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      setValue(param, startV + (startY - e.clientY) / 140);
    });
    const end = () => { dragging = false; k.classList.remove('grab'); };
    k.addEventListener('pointerup', end);
    k.addEventListener('pointercancel', end);
    k.addEventListener('wheel', (e) => {
      e.preventDefault();
      setValue(param, st[param] + (e.deltaY < 0 ? 0.04 : -0.04));
    }, { passive: false });
    k.addEventListener('dblclick', () => setValue(param, DEFAULTS[param]));
    k.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setValue(param, st[param] + 0.05); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setValue(param, st[param] - 0.05); }
    });
  });

  // garante que o áudio destrave no primeiro clique, caso o sistema bloqueie autoplay
  document.addEventListener('pointerdown', () => { if (ctx && ctx.state === 'suspended' && st.on && st.playing) ctx.resume().catch(() => {}); });

  window.VinylFX = {
    setPlaying(playing) {
      if (st.playing === playing) return;
      st.playing = playing;
      apply();
    },
  };

  updateUi();
})();
