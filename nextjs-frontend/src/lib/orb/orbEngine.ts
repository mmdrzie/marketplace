'use client';

/**
 * WebGL engine for the approved glass orb.
 *
 * This is a faithful port of the reference implementation in
 * `orb-glass-fixed.html`. The GLSL lives untouched in `orbShader.ts`; this
 * module only adapts the lifecycle, theme detection and audio plumbing to the
 * marketplace app. Do not simplify the rendering math.
 */

import { ORB_FRAGMENT_SHADER, ORB_VERTEX_SHADER } from './orbShader';
import { isDarkThemeClass } from '@/lib/theme';

export type OrbVisualState = 'idle' | 'listening' | 'thinking' | 'searching' | 'speaking';

export interface OrbSettings {
  state: OrbVisualState;
  level: number;
  typing: boolean;
  detail: number;
  reduced: boolean;
}

type Rgb = [number, number, number];

interface OrbPalette {
  c: [Rgb, Rgb, Rgb];
  acc: Rgb;
  en: number;
  vo: number;
  th: number;
  se: number;
}

const PAL: Record<OrbVisualState, OrbPalette> = {
  idle: {
    c: [
      [0.78, 0.46, 0.16],
      [1, 0.8, 0.5],
      [0.3, 0.17, 0.08],
    ],
    acc: [1, 0.8, 0.45],
    en: 0.12,
    vo: 0,
    th: 0,
    se: 0,
  },
  listening: {
    c: [
      [0.9, 0.55, 0.2],
      [1, 0.86, 0.6],
      [0.32, 0.18, 0.08],
    ],
    acc: [1, 0.8, 0.45],
    en: 0.45,
    vo: 1,
    th: 0,
    se: 0,
  },
  thinking: {
    c: [
      [0.7, 0.34, 0.1],
      [0.95, 0.6, 0.3],
      [0.28, 0.13, 0.06],
    ],
    acc: [1, 0.8, 0.45],
    en: 0.3,
    vo: 0,
    th: 1,
    se: 0,
  },
  searching: {
    c: [
      [0.92, 0.56, 0.18],
      [1, 0.84, 0.54],
      [0.34, 0.19, 0.08],
    ],
    acc: [1, 0.8, 0.45],
    en: 0.35,
    vo: 0,
    th: 0,
    se: 1,
  },
  speaking: {
    c: [
      [0.95, 0.5, 0.18],
      [1, 0.82, 0.5],
      [0.34, 0.16, 0.06],
    ],
    acc: [1, 0.8, 0.45],
    en: 0.5,
    vo: 1,
    th: 0,
    se: 0,
  },
};

const UNIFORMS = [
  'uRes',
  'uPtr',
  'uWa',
  'uWb',
  'uTouch',
  'uDrag',
  'uDragV',
  'uT',
  'uSpin',
  'uSpinX',
  'uLvl',
  'uBass',
  'uMid',
  'uHigh',
  'uEn',
  'uThink',
  'uSearch',
  'uVoice',
  'uType',
  'uListen',
  'uDark',
  'uDet',
  'uC0',
  'uC1',
  'uC2',
  'uAcc',
  'uOrbit',
  'uMarker',
  'uCycle',
  'uTwist',
  'uTJ',
] as const;

type UniformName = (typeof UNIFORMS)[number];

export class OrbEngine {
  private readonly cv: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private readonly U: Record<UniformName, WebGLUniformLocation | null> = {} as Record<
    UniformName,
    WebGLUniformLocation | null
  >;

  private p: OrbSettings = {
    state: 'idle',
    level: 0,
    typing: false,
    detail: 1,
    reduced: false,
  };

  private cur = {
    c: PAL.idle.c.map((color) => [...color] as Rgb) as [Rgb, Rgb, Rgb],
    acc: [...PAL.idle.acc] as Rgb,
    en: PAL.idle.en,
    vo: PAL.idle.vo,
    th: PAL.idle.th,
    se: PAL.idle.se,
  };

  private t = 0;
  private spin = 0;
  private spinX = 0;
  private orbitPhase: [number, number, number] = [0, 0, 0];
  private markerPhase: [number, number, number] = [0, 0, 0];
  private markerCycle: [number, number, number] = [0, 0, 0];
  private twist = 0;
  private vm = 0;
  private tj: [number, number] = [0, 0];
  private tv: [number, number] = [0, 0];
  private lvl = 0;
  private en = 0;
  private type = 0;
  private listen = 0;
  private ptr: [number, number] = [0, 0];
  private ptrT: [number, number] = [0, 0];
  private tap: [number, number, number, number] = [0, 0, -10, 0];
  private dragPos: [number, number] = [0, 0];
  private dragTarget: [number, number] = [0, 0];
  private dragVel: [number, number] = [0, 0];
  private dragVelTarget: [number, number] = [0, 0];
  private dragStrength = 0;
  private dragActive = false;
  private dragPrev: [number, number] = [0, 0];
  private dragPrevAt = 0;

  private audioTarget = { level: 0, bass: 0, mid: 0, high: 0 };
  private audioSmooth = { bass: 0, mid: 0, high: 0 };
  private demoBands = { bass: 0, mid: 0, high: 0 };
  private micAnalyser: AnalyserNode | null = null;
  private speechAnalyser: AnalyserNode | null = null;
  private audioTimeData: Uint8Array<ArrayBuffer> | null = null;
  private audioFreqData: Uint8Array<ArrayBuffer> | null = null;

  private waves: [number, number][] = [
    [-9, 1],
    [-9, 1],
  ];
  private wi = 0;
  private scale = 1;
  private ema = 16;
  private cpu = 0;
  private visible = true;
  private active = true;
  private running = false;
  private last = performance.now();
  private fr = 0;
  private raf: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.cv = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL is not available in this browser.');
    this.gl = gl;

    const compile = (type: number, source: string): WebGLShader => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Unable to create a WebGL shader.');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(info || 'Unable to compile the orb shader.');
      }
      return shader;
    };

    const program = gl.createProgram();
    if (!program) throw new Error('Unable to create the orb program.');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, ORB_VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, ORB_FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(info || 'Unable to link the orb program.');
    }
    this.program = program;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('Unable to create the orb vertex buffer.');
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const attribute = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);

    for (const name of UNIFORMS) {
      this.U[name] = gl.getUniformLocation(program, name);
    }

    this.resizeObserver = new ResizeObserver(() => this.size());
    this.resizeObserver.observe(canvas);
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.visible = Boolean(entries[0]?.isIntersecting);
    });
    this.intersectionObserver.observe(canvas);
    this.size();
    this.startLoop();
  }

  set(settings: Partial<OrbSettings>): void {
    Object.assign(this.p, settings);
  }

  /** Pause all GL work while the orb is effectively invisible. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) this.startLoop();
    else this.stopLoop();
  }

  /** Live analysers: microphone input and the assistant's real TTS output. */
  setAnalysers(mic: AnalyserNode | null, speech: AnalyserNode | null): void {
    if (this.micAnalyser === mic && this.speechAnalyser === speech) return;
    this.micAnalyser = mic;
    this.speechAnalyser = speech;
    this.audioTimeData = null;
    this.audioFreqData = null;
  }

  setAudioVisual(level: number, bass = 0, mid = 0, high = 0): void {
    this.p.level = Math.max(0, Math.min(1, level));
    this.demoBands = {
      bass: Math.max(0, Math.min(1, bass)),
      mid: Math.max(0, Math.min(1, mid)),
      high: Math.max(0, Math.min(1, high)),
    };
  }

  touch(x: number, y: number): void {
    /* Match the tiny camera drift used by the fragment shader at touch time. */
    this.tap = [x - Math.sin(this.t * 0.5) * 0.008, y - Math.cos(this.t * 0.43) * 0.008, this.t, 1];
  }

  wave(dir: number): void {
    this.waves[this.wi] = [this.t, dir];
    this.wi ^= 1;
  }

  keystroke(): void {
    /* Each key gives the body a tiny push; the springs turn it into a smooth, damped wobble. */
    this.tv[0] = Math.max(-0.22, Math.min(0.22, this.tv[0] + 0.09 * (0.7 + 0.3 * Math.random())));
    this.tv[1] = Math.max(-0.22, Math.min(0.22, this.tv[1] + (Math.random() - 0.5) * 0.12));
  }

  look(x: number, y: number): void {
    this.ptrT = [x, y];
  }

  beginDrag(x: number, y: number): void {
    x -= Math.sin(this.t * 0.5) * 0.008;
    y -= Math.cos(this.t * 0.43) * 0.008;
    this.dragActive = true;
    this.dragPos = [x, y];
    this.dragTarget = [x, y];
    this.dragPrev = [x, y];
    this.dragPrevAt = performance.now();
    this.dragVel = [0, 0];
    this.dragVelTarget = [0, 0];
    this.dragStrength = 1;
  }

  moveDrag(x: number, y: number): void {
    x -= Math.sin(this.t * 0.5) * 0.008;
    y -= Math.cos(this.t * 0.43) * 0.008;
    const now = performance.now();
    const dt = Math.max(0.008, (now - this.dragPrevAt) / 1000);
    const vx = (x - this.dragPrev[0]) / dt;
    const vy = (y - this.dragPrev[1]) / dt;
    const speed = Math.hypot(vx, vy);
    const scale = Math.min(1, speed / 2.8);
    if (speed > 0.04) this.dragVelTarget = [(vx / speed) * scale, (vy / speed) * scale];
    else {
      this.dragVelTarget[0] *= 0.82;
      this.dragVelTarget[1] *= 0.82;
    }
    this.dragPrev = [x, y];
    this.dragPrevAt = now;
    this.dragTarget = [x, y];
  }

  endDrag(): void {
    this.dragActive = false;
    this.dragVelTarget[0] *= 0.45;
    this.dragVelTarget[1] *= 0.45;
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this.loop(now));
  }

  private stopLoop(): void {
    this.running = false;
    if (this.raf !== null) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  dispose(): void {
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.micAnalyser = null;
    this.speechAnalyser = null;
    this.audioTimeData = null;
    this.audioFreqData = null;
    if (this.buffer) {
      this.gl.deleteBuffer(this.buffer);
      this.buffer = null;
    }
    if (this.program) {
      this.gl.deleteProgram(this.program);
      this.program = null;
    }
  }

  private size(): void {
    const rect = this.cv.getBoundingClientRect();
    const dpr =
      Math.min(2, (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)) * this.scale;
    this.cv.width = Math.max(2, Math.floor(rect.width * dpr));
    this.cv.height = Math.max(2, Math.floor(rect.height * dpr));
    this.gl.viewport(0, 0, this.cv.width, this.cv.height);
  }

  private activeAnalyser(): AnalyserNode | null {
    // While the assistant speaks, visualise the real TTS output. Falling back
    // to the microphone here would mostly show echo-cancelled silence and can
    // bleed user audio into the speaking state.
    if (this.p.state === 'speaking') return this.speechAnalyser;
    return this.micAnalyser;
  }

  private sampleAudio(): void {
    const analyser = this.activeAnalyser();
    if (!analyser) {
      this.audioTarget = { level: 0, bass: 0, mid: 0, high: 0 };
      return;
    }

    try {
      const fftSize = analyser.fftSize || 1024;
      if (!this.audioTimeData || this.audioTimeData.length !== fftSize) {
        this.audioTimeData = new Uint8Array(fftSize);
      }
      if (!this.audioFreqData || this.audioFreqData.length !== analyser.frequencyBinCount) {
        this.audioFreqData = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteTimeDomainData(this.audioTimeData);
      analyser.getByteFrequencyData(this.audioFreqData);

      let energy = 0;
      for (let i = 0; i < this.audioTimeData.length; i += 1) {
        const x = (this.audioTimeData[i] - 128) / 128;
        energy += x * x;
      }
      const rms = Math.sqrt(energy / this.audioTimeData.length);
      const sampleRate = analyser.context.sampleRate || 48_000;
      const hz = sampleRate / fftSize;
      const band = (lo: number, hi: number): number => {
        const from = Math.max(1, Math.floor(lo / hz));
        const to = Math.min(this.audioFreqData!.length - 1, Math.ceil(hi / hz));
        let sum = 0;
        let count = 0;
        for (let i = from; i <= to; i += 1) {
          const value = this.audioFreqData![i] / 255;
          sum += value * value;
          count += 1;
        }
        const level = count ? Math.sqrt(sum / count) : 0;
        return Math.max(0, Math.min(1, (level - 0.035) * 3.2));
      };

      /* Gate the microphone noise floor, then scale speech enough to produce a visible response. */
      this.audioTarget.level = Math.max(0, Math.min(1, (rms - 0.0035) * 17));
      this.audioTarget.bass = band(55, 180);
      this.audioTarget.mid = band(180, 2400);
      this.audioTarget.high = band(2400, 7600);
    } catch {
      // A stream/context can close between React's prop update and this frame.
      // Never let that kill the animation loop.
      this.audioTarget = { level: 0, bass: 0, mid: 0, high: 0 };
    }
  }

  private loop(now: number): void {
    if (!this.running) return;
    this.raf = requestAnimationFrame((next) => this.loop(next));
    if (document.hidden || !this.visible || !this.active) {
      this.last = now;
      return;
    }
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;

    /* adaptive resolution: back off when frames get slow, recover when they are fast */
    this.ema += (dt * 1000 - this.ema) * 0.05;
    this.fr += 1;
    if (this.fr % 45 === 0) {
      if (this.ema > 22 && this.scale > 0.55) {
        this.scale = Math.max(0.55, this.scale - 0.15);
        this.size();
      } else if (this.ema < 15 && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.1);
        this.size();
      }
    } else if (this.fr % 10 === 0) {
      /* framer-motion scales the parent with transforms, which do not fire the
         ResizeObserver. Keep the backing store matched to the visible size. */
      const rect = this.cv.getBoundingClientRect();
      const dpr =
        Math.min(2, (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)) *
        this.scale;
      const width = Math.max(2, Math.floor(rect.width * dpr));
      const height = Math.max(2, Math.floor(rect.height * dpr));
      if (Math.abs(width - this.cv.width) > 2 || Math.abs(height - this.cv.height) > 2) {
        this.size();
      }
    }

    const t0 = performance.now();
    if (this.p.reduced) dt *= 0.25;
    this.t += dt;
    this.sampleAudio();

    const target = PAL[this.p.state] ?? PAL.idle;
    const k = 1 - Math.exp(-dt / 0.45);
    const c = this.cur;
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        c.c[i][j] += (target.c[i][j] - c.c[i][j]) * k;
      }
    }
    c.acc[0] += (target.acc[0] - c.acc[0]) * k;
    c.acc[1] += (target.acc[1] - c.acc[1]) * k;
    c.acc[2] += (target.acc[2] - c.acc[2]) * k;
    c.en += (target.en - c.en) * k;
    c.vo += (target.vo - c.vo) * k;
    c.th += (target.th - c.th) * k;
    c.se += (target.se - c.se) * k;

    const liveAudio = Boolean(this.activeAnalyser());
    const lv = Math.max(
      0,
      Math.min(1, liveAudio ? this.audioTarget.level : Number(this.p.level) || 0),
    );
    this.lvl += (lv - this.lvl) * (1 - Math.exp(-dt / (lv > this.lvl ? 0.055 : 0.24)));

    const bandTargets = liveAudio ? this.audioTarget : this.demoBands;
    const bandK =
      1 -
      Math.exp(
        -dt /
          (Math.max(bandTargets.bass, bandTargets.mid, bandTargets.high) >
          Math.max(this.audioSmooth.bass, this.audioSmooth.mid, this.audioSmooth.high)
            ? 0.055
            : 0.22),
      );
    this.audioSmooth.bass += (bandTargets.bass - this.audioSmooth.bass) * bandK;
    this.audioSmooth.mid += (bandTargets.mid - this.audioSmooth.mid) * bandK;
    this.audioSmooth.high += (bandTargets.high - this.audioSmooth.high) * bandK;

    /* Typing is a visible but soft silhouette response. Release eases back into the
       same uninterrupted idle loop; no phase or animation clock is reset. */
    const typeTarget = this.p.typing ? 1 : 0;
    const typeTau = typeTarget ? 0.38 : 1.25;
    this.type += (typeTarget - this.type) * (1 - Math.exp(-dt / typeTau));
    const listenTarget = this.p.state === 'listening' ? 1 : 0;
    const listenTau = listenTarget ? 0.42 : 0.72;
    this.listen += (listenTarget - this.listen) * (1 - Math.exp(-dt / listenTau));
    this.en +=
      (c.en * 0.5 + this.lvl * 0.9 + 0.05 * Math.sin(this.t * 0.8) + 0.05 - this.en) *
      (1 - Math.exp(-dt / 0.25));

    /* All angular motions advance at fixed rates, independently of typing, audio or state.
       Separate bounded phases prevent long-running float drift without resetting the loop. */
    const TAU = Math.PI * 2;
    this.spin = (this.spin + 0.18 * dt) % TAU;
    this.spinX = (this.spinX + 0.18 * 0.35 * dt) % TAU;
    const orbitRates = [0.18 * 0.72, 0.18 * 1.11, 0.18 * 1.5];
    const markerRates = [0.36, 0.48, 0.6];
    for (let i = 0; i < 3; i += 1) {
      this.orbitPhase[i] = (this.orbitPhase[i] + orbitRates[i] * dt) % (Math.PI * 2);
      this.markerPhase[i] = (this.markerPhase[i] + markerRates[i] * dt) % (Math.PI * 2);
      this.markerCycle[i] = (this.markerCycle[i] + markerRates[i] * dt) % 1;
    }
    this.twist = (this.twist + c.th * 0.18 * dt) % TAU;

    const kS = [95, 70];
    const cS = [8, 7];
    for (let i = 0; i < 2; i += 1) {
      const a = -kS[i] * this.tj[i] - cS[i] * this.tv[i];
      this.tv[i] += a * dt;
      this.tj[i] += this.tv[i] * dt;
      this.tj[i] = Math.max(-0.022, Math.min(0.022, this.tj[i]));
    }
    this.vm += ((liveAudio ? 1 : c.vo) - this.vm) * (1 - Math.exp(-dt / 0.3));
    this.ptr[0] += (this.ptrT[0] - this.ptr[0]) * (1 - Math.exp(-dt / 0.19));
    this.ptr[1] += (this.ptrT[1] - this.ptr[1]) * (1 - Math.exp(-dt / 0.19));

    if (this.dragActive) {
      const vDecay = Math.exp(-dt * 2.15);
      this.dragVelTarget[0] *= vDecay;
      this.dragVelTarget[1] *= vDecay;
    }
    const dragFollow = 1 - Math.exp(-dt / (this.dragActive ? 0.085 : 0.19));
    this.dragPos[0] += (this.dragTarget[0] - this.dragPos[0]) * dragFollow;
    this.dragPos[1] += (this.dragTarget[1] - this.dragPos[1]) * dragFollow;
    const dragFade = 1 - Math.exp(-dt / (this.dragActive ? 0.09 : 0.24));
    this.dragStrength += ((this.dragActive ? 1 : 0) - this.dragStrength) * dragFade;
    const velFollow = 1 - Math.exp(-dt / 0.12);
    this.dragVel[0] += (this.dragVelTarget[0] - this.dragVel[0]) * velFollow;
    this.dragVel[1] += (this.dragVelTarget[1] - this.dragVel[1]) * velFollow;

    const gl = this.gl;
    const U = this.U;
    const dark = isDarkThemeClass(document.documentElement);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, this.cv.width, this.cv.height);
    gl.uniform2f(U.uPtr, this.ptr[0], this.ptr[1]);
    gl.uniform4f(U.uTouch, this.tap[0], this.tap[1], this.tap[2], this.tap[3]);
    gl.uniform4f(U.uDrag, this.dragPos[0], this.dragPos[1], this.dragStrength, 0);
    gl.uniform2f(U.uDragV, this.dragVel[0], this.dragVel[1]);
    gl.uniform2f(U.uWa, (this.t - this.waves[0][0]) / 1.2, this.waves[0][1]);
    gl.uniform2f(U.uWb, (this.t - this.waves[1][0]) / 1.2, this.waves[1][1]);
    gl.uniform1f(U.uT, this.t);
    gl.uniform1f(U.uSpin, this.spin);
    gl.uniform1f(U.uSpinX, this.spinX);
    gl.uniform1f(U.uLvl, this.lvl);
    gl.uniform1f(U.uBass, this.audioSmooth.bass);
    gl.uniform1f(U.uMid, this.audioSmooth.mid);
    gl.uniform1f(U.uHigh, this.audioSmooth.high);
    gl.uniform1f(U.uEn, this.en);
    gl.uniform1f(U.uThink, c.th);
    gl.uniform1f(U.uSearch, c.se);
    gl.uniform1f(U.uVoice, this.vm);
    gl.uniform1f(U.uType, this.type);
    gl.uniform1f(U.uListen, this.listen);
    gl.uniform1f(U.uDark, dark ? 1 : 0);
    gl.uniform1f(U.uDet, this.p.detail);
    gl.uniform3f(U.uOrbit, this.orbitPhase[0], this.orbitPhase[1], this.orbitPhase[2]);
    gl.uniform3f(U.uMarker, this.markerPhase[0], this.markerPhase[1], this.markerPhase[2]);
    gl.uniform3f(U.uCycle, this.markerCycle[0], this.markerCycle[1], this.markerCycle[2]);
    gl.uniform1f(U.uTwist, this.twist);
    gl.uniform2f(U.uTJ, this.tj[0], this.tj[1]);
    gl.uniform3fv(U.uC0, c.c[0]);
    gl.uniform3fv(U.uC1, c.c[1]);
    gl.uniform3fv(U.uC2, c.c[2]);
    gl.uniform3fv(U.uAcc, c.acc);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.cpu += (performance.now() - t0 - this.cpu) * 0.05;
  }
}
