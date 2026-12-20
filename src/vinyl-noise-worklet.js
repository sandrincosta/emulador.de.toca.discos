// Gerador de textura de vinil: chiado de superfície, rumble do motor e estalos.
// Este arquivo é usado de dois jeitos:
//  - como AudioWorklet (registerProcessor existe) — o caminho normal;
//  - como script comum na página, só para expor VinylNoiseGen ao fallback.

class VinylNoiseGen {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.hiss = 0.35;     // 0..1
    this.crackle = 0.45;  // 0..1
    this.active = 0;      // 0 ou 1 (com fade suave)
    this.env = 0;
    this.b0 = 0; this.b1 = 0; this.b2 = 0;
    this.lp = 0; this.rl = 0;
    this.pop = 0; this.dec = 0; this.cl = 0;
    this.t = 0;
    this.nextTick = sampleRate * 1.8;
  }

  fill(L, R) {
    const sr = this.sr;
    const hiss = this.hiss;
    const cr = this.crackle;
    const popProb = cr > 0.01 ? (0.6 + cr * cr * 28) / sr : 0;  // estalos por amostra
    const rot = (2 * Math.PI * (100 / 3 / 60)) / sr;              // 33⅓ rpm
    const envK = 6 / sr;                                         // fade ~0,17 s
    const hissGain = hiss * hiss * 0.18;

    for (let i = 0; i < L.length; i++) {
      this.env += (this.active - this.env) * envK;
      const w = Math.random() * 2 - 1;

      // ruído rosa (Paul Kellet) para o "chiado" de superfície
      this.b0 = 0.99765 * this.b0 + w * 0.0990460;
      this.b1 = 0.96300 * this.b1 + w * 0.2965164;
      this.b2 = 0.57000 * this.b2 + w * 1.0526913;
      const pink = (this.b0 + this.b1 + this.b2 + w * 0.1848) * 0.11;

      // um pouco de agudo (passa-alta simples)
      this.lp += 0.35 * (w - this.lp);
      const hp = w - this.lp;

      // o chiado "respira" a cada volta do disco
      this.t++;
      const mod = 1 + 0.18 * Math.sin(this.t * rot);
      let s = (pink * 0.5 + hp * 0.18) * hissGain * mod;

      // rumble grave do motor/prato
      this.rl += 0.0015 * (w - this.rl);
      s += this.rl * hiss * 0.5;

      // estalos aleatórios (poeira) — a maioria pequenos, alguns maiores
      if (Math.random() < popProb) {
        const a = Math.pow(Math.random(), 2.5);
        this.pop = (Math.random() < 0.5 ? -1 : 1) * a * (0.15 + 0.6 * cr);
        this.dec = Math.random() < 0.15 ? 0.93 : 0.6 + Math.random() * 0.25;
      }
      // um "tic" leve a cada volta, como um risquinho no disco
      if (--this.nextTick <= 0) {
        this.nextTick = sr * 1.8;
        if (cr > 0.2) { this.pop = (Math.random() < 0.5 ? -1 : 1) * 0.1 * cr; this.dec = 0.7; }
      }
      const c = this.pop * (0.7 + 0.3 * w);
      this.pop *= this.dec;
      this.cl += 0.5 * (c - this.cl);
      s += this.cl;

      s *= this.env;
      if (s > 0.95) s = 0.95; else if (s < -0.95) s = -0.95;
      L[i] = s;
      if (R !== L) R[i] = s;
    }
  }
}

if (typeof registerProcessor === 'function') {
  class VinylNoiseProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'hiss', defaultValue: 0.35, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'crackle', defaultValue: 0.45, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'active', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      ];
    }
    constructor() {
      super();
      this.gen = new VinylNoiseGen(sampleRate);
    }
    process(_inputs, outputs, params) {
      const out = outputs[0];
      this.gen.hiss = params.hiss[0];
      this.gen.crackle = params.crackle[0];
      this.gen.active = params.active[0];
      this.gen.fill(out[0], out[1] || out[0]);
      return true;
    }
  }
  registerProcessor('vinyl-noise', VinylNoiseProcessor);
}
