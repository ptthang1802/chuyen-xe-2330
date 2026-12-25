import type * as THREE from 'three';

export type BoleroMode = 'normal' | 'eerie' | 'off';

// Slow Vietnamese Am-bolero melodic phrase (Hz) played gently through the front crackling speaker
const BOLERO_NOTES = [
  220.0, 261.63, 329.63, 293.66, 261.63, 246.94, 220.0, 0,
  164.81, 207.65, 246.94, 329.63, 293.66, 261.63, 246.94, 0,
  196.0, 246.94, 293.66, 349.23, 329.63, 293.66, 261.63, 0,
  220.0, 261.63, 246.94, 207.65, 220.0, 0, 164.81, 0
];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private wiperPanner: PannerNode | null = null;
  private crtPanner: PannerNode | null = null;
  private crtGain: GainNode | null = null;

  // Spatial 3D vintage Bolero speaker at front cockpit
  private radioPanner: PannerNode | null = null;
  private radioBusGain: GainNode | null = null;
  private boleroMode: BoleroMode = 'normal';
  private boleroTimer = 0.8;
  private boleroIdx = 0;
  private boleroSource: AudioBufferSourceNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private customBuffers = new Map<string, AudioBuffer>();
  private externalPreloaded = false;

  // Phase 4 outdoor rest stop 3D audio: restroom fluorescent ballast buzz & chase music
  private buzzPanner: PannerNode | null = null;
  private buzzGain: GainNode | null = null;
  private chaseMusicActive = false;
  private chaseBeatTimer = 0;
  private chaseBeatStep = 0;
  private chaseSource: AudioBufferSourceNode | null = null;

  // Phase 5 climax storm wind howl
  private climaxStormActive = false;
  private windHowlTimer = 0;

  private unlocked = false;
  private busMoving = true;
  private volume = 0.85;
  private wiperTimer = 1.6;
  private dropletTimer = 0.15;
  private heartbeatTimer = 0;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      // Brickwall limiter guarantees jumpscares & radio never clip or hurt ears
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -11;
      this.compressor.knee.value = 10;
      this.compressor.ratio.value = 12;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.2;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(3.0);
      this.setupAmbience();
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return;
      }
    }
    this.unlocked = true;
    this.setBusMoving(this.busMoving);
    this.setBoleroMode(this.boleroMode);
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.06 * white) / 1.06;
      data[i] = lastOut * 2.1;
    }
    return buffer;
  }

  private createVintageCurve(): Float32Array<ArrayBuffer> {
    const n = 256;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * 2.4) * 0.85;
    }
    return curve;
  }

  private setupAmbience(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    // 1. Diesel engine hum
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 130;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.12;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 40;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 80.5;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 2.4;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 1.5;
    lfo.connect(lfoGain);
    lfoGain.connect(this.engineOsc1.frequency);

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
    lfo.start();

    // 2. Continuous night rain bed
    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = this.noiseBuffer;
    rainSource.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1150;
    rainFilter.Q.value = 0.55;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.19;

    rainSource.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSource.start();

    // 3. Spatial 3D windshield wipers panner
    this.wiperPanner = this.ctx.createPanner();
    this.wiperPanner.panningModel = 'HRTF';
    this.wiperPanner.distanceModel = 'inverse';
    this.wiperPanner.refDistance = 1.5;
    this.wiperPanner.maxDistance = 16;
    this.setPannerPos(this.wiperPanner, 0, 1.55, 5.75);
    this.wiperPanner.connect(this.masterGain);

    // 4. Spatial 3D CRT TV static at front ceiling
    this.crtPanner = this.ctx.createPanner();
    this.crtPanner.panningModel = 'HRTF';
    this.crtPanner.distanceModel = 'inverse';
    this.crtPanner.refDistance = 1.1;
    this.crtPanner.maxDistance = 10;
    this.setPannerPos(this.crtPanner, 0, 2.04, 4.18);

    const crtNoise = this.ctx.createBufferSource();
    crtNoise.buffer = this.noiseBuffer;
    crtNoise.loop = true;

    const crtBand = this.ctx.createBiquadFilter();
    crtBand.type = 'highpass';
    crtBand.frequency.value = 2600;

    this.crtGain = this.ctx.createGain();
    this.crtGain.gain.value = 0.032;

    crtNoise.connect(crtBand);
    crtBand.connect(this.crtGain);
    this.crtGain.connect(this.crtPanner);
    this.crtPanner.connect(this.masterGain);
    crtNoise.start();

    // 5. Spatial 3D crackling vintage Bolero radio speaker above front windshield
    this.radioPanner = this.ctx.createPanner();
    this.radioPanner.panningModel = 'HRTF';
    this.radioPanner.distanceModel = 'inverse';
    this.radioPanner.refDistance = 1.6;
    this.radioPanner.maxDistance = 13;
    this.setPannerPos(this.radioPanner, 0, 2.08, 4.16);

    const amFilter = this.ctx.createBiquadFilter();
    amFilter.type = 'bandpass';
    amFilter.frequency.value = 1080;
    amFilter.Q.value = 0.9;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.createVintageCurve();

    this.radioBusGain = this.ctx.createGain();
    this.radioBusGain.gain.value = 0.085;

    this.radioBusGain.connect(shaper);
    shaper.connect(amFilter);
    amFilter.connect(this.radioPanner);
    this.radioPanner.connect(this.masterGain);

    // 6. Spatial 3D restroom fluorescent ballast hum (100Hz + 200Hz, active after breaker ON)
    this.buzzPanner = this.ctx.createPanner();
    this.buzzPanner.panningModel = 'HRTF';
    this.buzzPanner.distanceModel = 'inverse';
    this.buzzPanner.refDistance = 1.4;
    this.buzzPanner.maxDistance = 16;
    this.setPannerPos(this.buzzPanner, 5.5, 2.5, -5.5);

    this.buzzGain = this.ctx.createGain();
    this.buzzGain.gain.value = 0.0001;

    const buzzOsc1 = this.ctx.createOscillator();
    buzzOsc1.type = 'sawtooth';
    buzzOsc1.frequency.value = 100;

    const buzzOsc2 = this.ctx.createOscillator();
    buzzOsc2.type = 'triangle';
    buzzOsc2.frequency.value = 200;

    const buzzBand = this.ctx.createBiquadFilter();
    buzzBand.type = 'bandpass';
    buzzBand.frequency.value = 180;
    buzzBand.Q.value = 1.2;

    buzzOsc1.connect(buzzBand);
    buzzOsc2.connect(buzzBand);
    buzzBand.connect(this.buzzGain);
    this.buzzGain.connect(this.buzzPanner);
    this.buzzPanner.connect(this.masterGain);
    buzzOsc1.start();
    buzzOsc2.start();
  }

  private setPannerPos(panner: PannerNode, x: number, y: number, z: number): void {
    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = y;
      panner.positionZ.value = z;
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
  }

  /** Probes optional real .mp3/.ogg audio files inside public/assets/audio/ seamlessly */
  async preloadExternalAudio(registryAudio: Record<string, string> = {}): Promise<void> {
    if (this.externalPreloaded) return;
    this.externalPreloaded = true;

    const defaults: Record<string, string> = {
      bolero: 'bolero.mp3',
      knock: 'knock.mp3',
      jumpscare: 'jumpscare.mp3',
      brake: 'brake.mp3',
      door_slam: 'door_slam.mp3',
      phone_vibe: 'phone_vibe.mp3',
      whisper_13: 'whisper_creepy.mp3',
      curtain: 'curtain_slide.mp3',
      pickup: 'pickup_item.mp3',
      step_plastic: 'step_plastic.ogg',
      step_wet_tile: 'step_wet_tile.ogg',
      chase: 'chase.mp3',
      breaker: 'breaker.mp3',
      entity_growl: 'entity_growl.mp3',
      glass_shatter: 'glass_shatter.mp3',
      wind_howl: 'wind_howl.mp3',
      dawn_chime: 'dawn_chime.mp3',
      crash: 'crash.mp3',
      keypad_beep: 'keypad_beep.mp3'
    };

    const merged = { ...defaults, ...registryAudio };
    await Promise.all(
      Object.entries(merged).map(async ([key, file]) => {
        if (!file) return;
        await this.loadOptionalAudio(key, `./assets/audio/${file}`);
      })
    );
  }

  async loadOptionalAudio(key: string, url: string): Promise<boolean> {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      const ct = (head.headers.get('content-type') ?? '').toLowerCase();
      if (!head.ok || ct.includes('text/html')) return false;
      if (!this.ctx) return false;
      const res = await fetch(url);
      if (!res.ok) return false;
      const arr = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.customBuffers.set(key, decoded);
      if (key === 'bolero' && this.boleroMode !== 'off') {
        this.startCustomBoleroLoop();
      }
      return true;
    } catch {
      return false;
    }
  }

  private startCustomBoleroLoop(): void {
    if (!this.ctx || !this.radioBusGain) return;
    const buf = this.customBuffers.get('bolero');
    if (!buf) return;
    this.stopCustomBoleroLoop();
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = this.boleroMode === 'eerie' ? 0.86 : 1.0;
    src.connect(this.radioBusGain);
    src.start();
    this.boleroSource = src;
  }

  private stopCustomBoleroLoop(): void {
    if (this.boleroSource) {
      try {
        this.boleroSource.stop();
      } catch {
        // Ignore already stopped
      }
      this.boleroSource = null;
    }
  }

  setBoleroMode(mode: BoleroMode): void {
    this.boleroMode = mode;
    if (!this.ctx || !this.radioBusGain) return;
    const now = this.ctx.currentTime;
    if (mode === 'off') {
      this.radioBusGain.gain.setTargetAtTime(0.0001, now, 0.25);
      this.stopCustomBoleroLoop();
      return;
    }
    this.radioBusGain.gain.setTargetAtTime(mode === 'eerie' ? 0.068 : 0.09, now, 0.35);
    if (this.customBuffers.has('bolero')) {
      if (!this.boleroSource) {
        this.startCustomBoleroLoop();
      } else {
        this.boleroSource.playbackRate.setTargetAtTime(mode === 'eerie' ? 0.86 : 1.0, now, 0.4);
      }
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  setBusMoving(moving: boolean): void {
    this.busMoving = moving;
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    if (moving) {
      this.engineOsc1.frequency.setTargetAtTime(42, now, 0.45);
      this.engineOsc2.frequency.setTargetAtTime(84.5, now, 0.45);
      this.engineFilter.frequency.setTargetAtTime(145, now, 0.45);
      this.engineGain.gain.setTargetAtTime(0.14, now, 0.45);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.21, now, 0.45);
    } else {
      this.engineOsc1.frequency.setTargetAtTime(28, now, 0.6);
      this.engineOsc2.frequency.setTargetAtTime(56, now, 0.6);
      this.engineFilter.frequency.setTargetAtTime(88, now, 0.6);
      this.engineGain.gain.setTargetAtTime(0.065, now, 0.6);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.14, now, 0.6);
    }
  }

  updateListener(pos: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3): void {
    if (!this.ctx || !this.unlocked) return;
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = pos.x;
      listener.positionY.value = pos.y;
      listener.positionZ.value = pos.z;
      listener.forwardX.value = forward.x;
      listener.forwardY.value = forward.y;
      listener.forwardZ.value = forward.z;
      listener.upX.value = up.x;
      listener.upY.value = up.y;
      listener.upZ.value = up.z;
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  tick(dt: number, tension = 0): void {
    if (!this.ctx || !this.unlocked) return;

    const wiperPeriod = this.busMoving ? 2.7 : 4.1;
    this.wiperTimer -= dt;
    if (this.wiperTimer <= 0) {
      this.wiperTimer = wiperPeriod;
      this.triggerWiperSwish();
    }

    this.dropletTimer -= dt;
    if (this.dropletTimer <= 0) {
      this.dropletTimer = 0.08 + Math.random() * 0.24;
      this.triggerRainDroplet();
    }

    // Procedural vintage Bolero radio sequencer when no custom bolero.mp3 is supplied
    if (this.boleroMode !== 'off' && !this.customBuffers.has('bolero')) {
      this.boleroTimer -= dt;
      if (this.boleroTimer <= 0) {
        const beat = this.boleroMode === 'eerie' ? 0.86 : 0.62;
        this.boleroTimer = beat;
        this.triggerBoleroNote(beat);
      }
    }

    if (tension > 0.05) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = Math.max(0.42, 1.05 - tension * 0.62);
        this.playHeartbeat(tension);
      }
    }

    if (this.chaseMusicActive && !this.customBuffers.has('chase')) {
      this.chaseBeatTimer -= dt;
      if (this.chaseBeatTimer <= 0) {
        this.chaseBeatTimer = 0.24;
        this.triggerChasePulse();
      }
    }

    if (this.climaxStormActive) {
      this.windHowlTimer -= dt;
      if (this.windHowlTimer <= 0) {
        this.windHowlTimer = 2.6 + Math.random() * 1.4;
        this.triggerWindHowl();
      }
    }
  }

  setClimaxStormActive(active: boolean): void {
    this.climaxStormActive = active;
    this.windHowlTimer = 0.2;
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (active) {
      if (this.engineOsc1) this.engineOsc1.frequency.setTargetAtTime(58, now, 0.55);
      if (this.engineOsc2) this.engineOsc2.frequency.setTargetAtTime(116, now, 0.55);
      if (this.engineFilter) this.engineFilter.frequency.setTargetAtTime(210, now, 0.55);
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0.21, now, 0.55);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.32, now, 0.55);
    } else {
      this.setBusMoving(this.busMoving);
    }
  }

  private triggerWindHowl(): void {
    if (this.tryPlayCustom('wind_howl', 0.28)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 5.5;
    bp.frequency.setValueAtTime(280 + Math.random() * 120, now);
    bp.frequency.linearRampToValueAtTime(590 + Math.random() * 160, now + 1.1);
    bp.frequency.exponentialRampToValueAtTime(220, now + 2.4);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.55);
  }

  playKeypadBeep(kind: 'digit' | 'error' | 'ok'): void {
    if (kind === 'digit' && this.tryPlayCustom('keypad_beep', 0.35)) return;
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;

    if (kind === 'ok') {
      [587.33, 783.99, 1046.5].forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const g = this.ctx!.createGain();
        const t = now + i * 0.08;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.12, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.32);
      });
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = kind === 'error' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(kind === 'error' ? 185 : 980, now);
    if (kind === 'error') {
      osc.frequency.linearRampToValueAtTime(118, now + 0.24);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(kind === 'error' ? 0.14 : 0.065, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'error' ? 0.26 : 0.065));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playCountdownTick(urgent: boolean): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = urgent ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(urgent ? 1240 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 420 : 280, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(urgent ? 0.09 : 0.045, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playGlassShatter(): void {
    if (this.tryPlayCustom('glass_shatter', 0.62)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    // Initial glass burst
    const burst = this.ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.36, now + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    burst.connect(hp);
    hp.connect(bg);
    bg.connect(this.masterGain);
    burst.start(now);
    burst.stop(now + 0.7);

    // Metallic crystalline shards twinkling down
    for (let i = 0; i < 10; i++) {
      const t = now + 0.04 + Math.random() * 0.55;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const freq = 2600 + Math.random() * 3400;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.14);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(0.06, t + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(sg);
      sg.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }

  playCrashImpact(): void {
    if (this.tryPlayCustom('crash', 0.68)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    this.playBrakeScreech();
    const now = this.ctx.currentTime + 0.6;

    // Heavy low sub impact
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.85);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.42, now + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.0);

    // Metallic crunch noise
    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 920;
    bp.Q.value = 0.7;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now);
    cg.gain.linearRampToValueAtTime(0.34, now + 0.018);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    crunch.connect(bp);
    bp.connect(cg);
    cg.connect(this.masterGain);
    crunch.start(now);
    crunch.stop(now + 1.15);
  }

  /** Warm peaceful Fmaj9 sunrise pad for True Ending */
  playDawnChord(): void {
    if (this.tryPlayCustom('dawn_chime', 0.48)) return;
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.02, now, 1.8);
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0.025, now, 2.0);

    const freqs = [174.61, 220.0, 261.63, 329.63, 392.0];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      lp.frequency.linearRampToValueAtTime(1600, now + 3.2);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.068, now + 1.6);
      g.gain.setValueAtTime(0.058, now + 4.8);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 7.8);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 8.0);
    });
  }

  /** Soft pale 05:00 roadside morning breeze for Normal Ending */
  playMorningBreeze(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.01, now, 0.8);
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0.0001, now, 0.6);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(480, now);
    bp.frequency.linearRampToValueAtTime(640, now + 2.5);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 5.8);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 6.0);
  }

  private triggerChasePulse(): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const step = this.chaseBeatStep % 8;
    this.chaseBeatStep = (this.chaseBeatStep + 1) % 8;

    // Driving dark low bass thump on 0, 2, 3, 5, 6
    if (step === 0 || step === 2 || step === 3 || step === 5 || step === 6) {
      const kick = this.ctx.createOscillator();
      kick.type = 'triangle';
      const baseF = step === 3 || step === 6 ? 78 : 64;
      kick.frequency.setValueAtTime(baseF * 1.45, now);
      kick.frequency.exponentialRampToValueAtTime(34, now + 0.16);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.0001, now);
      kg.gain.linearRampToValueAtTime(step === 0 ? 0.21 : 0.14, now + 0.01);
      kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      kick.connect(kg);
      kg.connect(this.masterGain);
      kick.start(now);
      kick.stop(now + 0.22);
    }

    // Dissonant metallic screech accent
    if (step === 0 || step === 4) {
      const st = this.ctx.createOscillator();
      st.type = 'sawtooth';
      st.frequency.setValueAtTime(step === 0 ? 293.66 : 311.13, now);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 820;
      bp.Q.value = 3.2;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime(0.045, now + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      st.connect(bp);
      bp.connect(sg);
      sg.connect(this.masterGain);
      st.start(now);
      st.stop(now + 0.38);
    }
  }

  setRestroomBuzzActive(active: boolean, pos: { x: number; y: number; z: number } = { x: 5.5, y: 2.5, z: -5.5 }): void {
    if (!this.ctx || !this.buzzGain || !this.buzzPanner) return;
    this.setPannerPos(this.buzzPanner, pos.x, pos.y, pos.z);
    this.buzzGain.gain.setTargetAtTime(active ? 0.048 : 0.0001, this.ctx.currentTime, 0.2);
  }

  setChaseMusicActive(active: boolean): void {
    if (this.chaseMusicActive === active) return;
    this.chaseMusicActive = active;
    this.chaseBeatTimer = 0;
    this.chaseBeatStep = 0;

    if (!active) {
      if (this.chaseSource) {
        try {
          this.chaseSource.stop();
        } catch {
          // Ignore already stopped
        }
        this.chaseSource = null;
      }
      return;
    }

    if (this.ctx && this.masterGain && this.unlocked && this.customBuffers.has('chase')) {
      const buf = this.customBuffers.get('chase')!;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.28;
      src.connect(g);
      g.connect(this.masterGain);
      src.start();
      this.chaseSource = src;
    }
  }

  playBreakerClack(): void {
    if (this.tryPlayCustom('breaker', 0.65)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    // Heavy mechanical lever snap
    const snap = this.ctx.createOscillator();
    snap.type = 'square';
    snap.frequency.setValueAtTime(340, now);
    snap.frequency.exponentialRampToValueAtTime(62, now + 0.09);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.28, now + 0.005);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    snap.connect(sg);
    sg.connect(this.masterGain);
    snap.start(now);
    snap.stop(now + 0.16);

    // Brief electrical spark buzz
    const spark = this.ctx.createBufferSource();
    spark.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const spG = this.ctx.createGain();
    spG.gain.setValueAtTime(0.0001, now + 0.04);
    spG.gain.linearRampToValueAtTime(0.14, now + 0.06);
    spG.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    spark.connect(hp);
    hp.connect(spG);
    spG.connect(this.masterGain);
    spark.start(now + 0.04);
    spark.stop(now + 0.26);
  }

  playDoorCreak(open: boolean): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(open ? 210 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 380 : 155, now + 0.28);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 4.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  /** Spatial 3D raspy wheeze / alarm growl from Lơ Xe Không Mặt */
  playEntityGrowl(pos?: { x: number; y: number; z: number }, alarm = false): void {
    if (this.tryPlayCustom('entity_growl', alarm ? 0.55 : 0.38, pos)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const targetNode: AudioNode = (() => {
      if (!pos) return this.masterGain!;
      const p = this.ctx!.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 2.5;
      p.maxDistance = 24;
      this.setPannerPos(p, pos.x, pos.y, pos.z);
      p.connect(this.masterGain!);
      return p;
    })();

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(alarm ? 520 : 340, now);
    bp.frequency.linearRampToValueAtTime(alarm ? 190 : 140, now + 0.85);
    bp.Q.value = 3.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(alarm ? 0.34 : 0.2, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

    const low = this.ctx.createOscillator();
    low.type = 'sawtooth';
    low.frequency.setValueAtTime(alarm ? 128 : 88, now);
    low.frequency.exponentialRampToValueAtTime(alarm ? 54 : 48, now + 0.85);
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.0001, now);
    lg.gain.linearRampToValueAtTime(alarm ? 0.16 : 0.1, now + 0.06);
    lg.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);

    src.connect(bp);
    bp.connect(g);
    g.connect(targetNode);
    low.connect(lg);
    lg.connect(targetNode);
    src.start(now);
    src.stop(now + 0.95);
    low.start(now);
    low.stop(now + 0.95);
  }

  private triggerBoleroNote(beatSec: number): void {
    if (!this.ctx || !this.radioBusGain) return;
    const freq = BOLERO_NOTES[this.boleroIdx % BOLERO_NOTES.length];
    this.boleroIdx = (this.boleroIdx + 1) % BOLERO_NOTES.length;
    if (freq <= 0) return;

    const now = this.ctx.currentTime;
    const detuneFactor = this.boleroMode === 'eerie' ? 0.94 + Math.sin(this.boleroIdx * 1.7) * 0.025 : 1.0;

    // Lead guitar tremolo pluck
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * detuneFactor, now);

    const vib = this.ctx.createOscillator();
    vib.frequency.value = this.boleroMode === 'eerie' ? 3.5 : 5.4;
    const vibGain = this.ctx.createGain();
    vibGain.gain.value = freq * 0.015;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + beatSec * 1.35);

    osc.connect(g);
    g.connect(this.radioBusGain);
    osc.start(now);
    vib.start(now);
    osc.stop(now + beatSec * 1.4);
    vib.stop(now + beatSec * 1.4);

    // Subtle dusty AM vinyl crackle tick
    if (this.noiseBuffer && Math.random() > 0.35) {
      const crk = this.ctx.createBufferSource();
      crk.buffer = this.noiseBuffer;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.09, now);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      crk.connect(cg);
      cg.connect(this.radioBusGain);
      crk.start(now, Math.random() * 2.0, 0.09);
    }
  }

  private triggerWiperSwish(): void {
    if (!this.ctx || !this.noiseBuffer || !this.wiperPanner) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.35);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.68);
    filter.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.wiperPanner);
    src.start(now);
    src.stop(now + 0.75);
  }

  private triggerRainDroplet(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 1900 + Math.random() * 2400;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.045);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.009 + Math.random() * 0.01, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private tryPlayCustom(key: string, gainVal = 0.6, pos?: { x: number; y: number; z: number }): boolean {
    const buf = this.customBuffers.get(key);
    if (!buf || !this.ctx || !this.masterGain || !this.unlocked) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(gainVal, 0.75);
    src.connect(g);
    if (pos) {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      this.setPannerPos(p, pos.x, pos.y, pos.z);
      g.connect(p);
      p.connect(this.masterGain);
    } else {
      g.connect(this.masterGain);
    }
    src.start();
    return true;
  }

  playFootstep(surface: 'plastic' | 'wet_tile' = 'plastic', sprinting = false): void {
    if (this.tryPlayCustom(`step_${surface}`, sprinting ? 0.35 : 0.22)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'wet_tile' ? 1450 + Math.random() * 450 : 420 + Math.random() * 140;
    filter.Q.value = surface === 'wet_tile' ? 1.8 : 1.1;

    const gain = this.ctx.createGain();
    const peak = sprinting ? 0.16 : 0.09;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.13);
  }

  playCurtainSlide(): void {
    if (this.tryPlayCustom('curtain', 0.45)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.linearRampToValueAtTime(2100, now + 0.24);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  playPickup(): void {
    if (this.tryPlayCustom('pickup', 0.5)) return;
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    [520, 680, 910].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = this.ctx!.createGain();
      const t = now + i * 0.055;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  playSwitchClick(on: boolean): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1150 : 780, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.04);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playPowerClick(powerOn: boolean): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(powerOn ? 92 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(powerOn ? 46 : 40, now + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playLockedRattle(): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160 - i * 18, t);
      osc.frequency.exponentialRampToValueAtTime(70, t + 0.05);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  /** Spatial 3D hollow 3-tap knock (defaults to suitcase position at rear aisle) */
  playKnock(pos: { x: number; y: number; z: number } = { x: -0.22, y: 0.35, z: -3.42 }): void {
    if (this.tryPlayCustom('knock', 0.55, pos)) return;
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.refDistance = 1.4;
    panner.maxDistance = 14;
    this.setPannerPos(panner, pos.x, pos.y, pos.z);
    panner.connect(this.masterGain);

    [0, 0.24, 0.48].forEach((offset, i) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165 + i * 12, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);

      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      osc.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  /** Pneumatic bus door closure slam */
  playDoorSlam(): void {
    if (this.tryPlayCustom('door_slam', 0.6)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    // Air hiss
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hFilter = this.ctx.createBiquadFilter();
    hFilter.type = 'highpass';
    hFilter.frequency.value = 1800;
    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, now);
    hGain.gain.linearRampToValueAtTime(0.18, now + 0.08);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    hiss.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(this.masterGain);
    hiss.start(now);
    hiss.stop(now + 0.6);

    // Metallic thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(120, now + 0.36);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.62);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.0001, now + 0.36);
    tGain.gain.linearRampToValueAtTime(0.36, now + 0.37);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    thud.connect(tGain);
    tGain.connect(this.masterGain);
    thud.start(now + 0.36);
    thud.stop(now + 0.72);
  }

  /** Diesel engine surge when departing terminal */
  playEngineRev(): void {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    this.engineOsc1.frequency.setValueAtTime(28, now);
    this.engineOsc1.frequency.linearRampToValueAtTime(64, now + 1.1);
    this.engineOsc1.frequency.linearRampToValueAtTime(42, now + 2.6);
    this.engineOsc2.frequency.setValueAtTime(56, now);
    this.engineOsc2.frequency.linearRampToValueAtTime(128, now + 1.1);
    this.engineOsc2.frequency.linearRampToValueAtTime(84.5, now + 2.6);
    this.engineGain.gain.setValueAtTime(0.08, now);
    this.engineGain.gain.linearRampToValueAtTime(0.24, now + 0.9);
    this.engineGain.gain.linearRampToValueAtTime(0.14, now + 2.6);
  }

  /** Long metallic air-brake screech + door hiss at 02:15 AM arrival */
  playBrakeScreech(): void {
    if (this.tryPlayCustom('brake', 0.62)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 14;
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 1.65);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.12);
    g.gain.linearRampToValueAtTime(0.18, now + 1.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.85);

    // Pneumatic door hiss right after stopping
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2100;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.0001, now + 1.65);
    hg.gain.linearRampToValueAtTime(0.14, now + 1.78);
    hg.gain.exponentialRampToValueAtTime(0.0001, now + 2.55);
    hiss.connect(hp);
    hp.connect(hg);
    hg.connect(this.masterGain);
    hiss.start(now + 1.65);
    hiss.stop(now + 2.6);
  }

  /** Metallic iron-bridge rumble & girder clatter during blackout */
  playBridgeRumble(durationSec = 9.5): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.5);
    g.gain.setValueAtTime(0.25, now + Math.max(1, durationSec - 1.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + durationSec + 0.1);
  }

  /** Wet flip-flop drag right behind the player */
  playSlipperDrag(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    [0, 0.55].forEach((off) => {
      const t = now + off;
      const src = this.ctx!.createBufferSource();
      src.buffer = this.noiseBuffer!;
      const f = this.ctx!.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1100, t);
      f.frequency.linearRampToValueAtTime(480, t + 0.24);
      f.Q.value = 2.0;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      src.connect(f);
      f.connect(g);
      g.connect(this.masterGain!);
      src.start(t);
      src.stop(t + 0.3);
    });
  }

  playPhoneBuzz(): void {
    if (this.tryPlayCustom('phone_vibe', 0.45)) return;
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;

    [0, 0.24].forEach((off) => {
      const t = now + off;
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 142;
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 280;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.18);
    });

    // Subtle notification chime
    const chime = this.ctx.createOscillator();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(880, now + 0.12);
    chime.frequency.setValueAtTime(1174, now + 0.22);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now + 0.12);
    cg.gain.linearRampToValueAtTime(0.055, now + 0.14);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    chime.connect(cg);
    cg.connect(this.masterGain);
    chime.start(now + 0.12);
    chime.stop(now + 0.48);
  }

  playSubtitleBlip(): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 640 + Math.random() * 80;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.022, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playPadlockClick(unlocked = false): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    if (unlocked) {
      [392, 523.25, 659.25].forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const g = this.ctx!.createGain();
        const t = now + i * 0.06;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.28);
      });
      return;
    }
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Capped horror jumpscare stinger routed safely through master brickwall limiter */
  playJumpscare(intensity = 0.85): void {
    if (this.tryPlayCustom('jumpscare', Math.min(0.45, intensity * 0.45))) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const cap = Math.min(0.38, Math.max(0.12, intensity * 0.36));

    // Dissonant minor-2nd horror chord
    [220, 233.08, 466.16, 622.25].forEach((freq) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.82, now + 0.9);
      const bp = this.ctx!.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 980;
      bp.Q.value = 1.6;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(cap * 0.45, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 1.0);
    });

    // Sub impact punch
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.55);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(cap * 0.9, now + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.7);
  }

  playEerieWhisper(): void {
    if (this.tryPlayCustom('whisper_13', 0.5)) return;
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.unlocked) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 6.5;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(980, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(310, now + 1.3);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(102, now);
    sub.frequency.exponentialRampToValueAtTime(64, now + 1.2);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.14, now + 0.15);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    sub.connect(subG);
    subG.connect(this.masterGain);

    src.start(now);
    src.stop(now + 1.4);
    sub.start(now);
    sub.stop(now + 1.35);
  }

  playHeartbeat(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    [0, 0.22].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 64 : 52, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.14);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18 * intensity * (idx === 0 ? 1 : 0.75), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }
}
