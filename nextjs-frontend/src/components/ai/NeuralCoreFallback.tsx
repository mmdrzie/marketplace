'use client';

import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { m, useMotionValue, useSpring } from 'framer-motion';
import type { AiStatus, AiVoiceStatus } from '@/types/ai';
import { cn } from '@/lib/utils';
import { isDarkThemeClass } from '@/lib/theme';

type Visual = 'idle' | 'listening' | 'thinking' | 'searching' | 'speaking';
type Detail = 'hero' | 'rail' | 'avatar';

export interface NeuralCoreFallbackProps {
  state: AiStatus;
  voiceStatus?: AiVoiceStatus;
  /** Real microphone RMS (0..1). */
  level?: number;
  typing?: boolean;
  /** Each keystroke softly re-energises the existing dots â€” no new elements. */
  typingPulse?: number;
  /** Glassy, textured rendering for the foreground live-call orb. */
  glassy?: boolean;
  detail?: Detail;
  reducedMotion?: boolean;
  className?: string;
}

interface Point {
  x: number;
  y: number;
  z: number;
}
interface Projected {
  x: number;
  y: number;
  depth: number;
}

function resolveVisual(state: AiStatus, voiceStatus?: AiVoiceStatus): Visual {
  if (voiceStatus === 'speaking' || state === 'speaking') return 'speaking';
  if (
    voiceStatus === 'listening' ||
    voiceStatus === 'transcribing' ||
    state === 'listening' ||
    state === 'transcribing'
  ) return 'listening';
  if (state === 'searching') return 'searching';
  if (state === 'streaming' || state === 'thinking') return 'thinking';
  return 'idle';
}

const SPEED: Record<Visual, number> = {
  idle: 0.1,
  listening: 0.22,
  thinking: 0.25,
  searching: 0.36,
  speaking: 0.28,
};

function toRgb(color: string): [number, number, number] {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return [180, 83, 9];
  const raw = match[1];
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}
function mix(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)}, ${Math.round(a[1] + (b[1] - a[1]) * k)}, ${Math.round(a[2] + (b[2] - a[2]) * k)})`;
}
function rgb(c: [number, number, number]): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
function rgba(c: [number, number, number], a: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

/** Dense volumetric sphere â€” the shape that worked, kept intact. */
function buildSphere(count: number): { points: Point[]; links: [number, number][] } {
  const points: Point[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * golden;
    points.push({ x: Math.cos(phi) * radius, y, z: Math.sin(phi) * radius });
  }
  const links: [number, number][] = [];
  const threshold = count > 70 ? 0.27 : count > 40 ? 0.34 : 0.5;
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      const a = points[i];
      const b = points[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      if (dx * dx + dy * dy + dz * dz < threshold) links.push([i, j]);
    }
  }
  return { points, links };
}

/**
 * A LiDAR-style attention sphere for marketplace search: dense depth-projected
 * point cloud, three perspective orbits, a scanning sweep and a living core.
 * Rotation is integrated from eased delta time (no snapping on status change),
 * the whole canvas is tilted in 3D, and typing eases the whole field forward.
 */
export function NeuralCoreFallback({
  state,
  voiceStatus,
  level = 0,
  typing = false,
  typingPulse = 0,
  glassy = false,
  detail = 'hero',
  reducedMotion = false,
  className,
}: NeuralCoreFallbackProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const propsRef = useRef({ state, voiceStatus, level, typing, typingPulse, glassy, detail, reducedMotion });
  const pointerRef = useRef({ x: 0, y: 0 });
  const pulseRef = useRef(0);
  const lastPulseRef = useRef(typingPulse);

  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotateX = useSpring(tiltX, { stiffness: 70, damping: 20 });
  const rotateY = useSpring(tiltY, { stiffness: 70, damping: 20 });

  useEffect(() => {
    propsRef.current = { state, voiceStatus, level, typing, typingPulse, glassy, detail, reducedMotion };
    if (typingPulse !== lastPulseRef.current) {
      lastPulseRef.current = typingPulse;
      pulseRef.current = 1;
    }
    if (reducedMotion) drawRef.current?.();
  }, [state, voiceStatus, level, typing, typingPulse, glassy, detail, reducedMotion]);

  // The component itself moves: a slow 3D drift plus pointer parallax.
  // Springs keep all of it liquid; typing has no per-keystroke jump.
  useEffect(() => {
    if (reducedMotion || detail === 'avatar') return;
    let raf: number | null = null;
    let lastTiltTime = performance.now();
    let tiltEnergy = 0;
    let tiltPhase = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTiltTime) / 1000);
      lastTiltTime = now;
      // Same 1.5Ã— factor as the sphere, integrated so there is no phase jump.
      tiltEnergy += (Number(propsRef.current.typing) - tiltEnergy) * (1 - Math.exp(-dt / 0.28));
      tiltPhase += dt * (1 + 4 * tiltEnergy);
      const amplitude = 1 + 0.5 * tiltEnergy;
      tiltX.set(Math.sin(tiltPhase * 0.42) * 6 * amplitude + pointerRef.current.y * 10);
      tiltY.set(Math.cos(tiltPhase * 0.35) * 8 * amplitude + pointerRef.current.x * 12);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [tiltX, tiltY, reducedMotion, detail]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const count = detail === 'hero' ? 84 : detail === 'rail' ? 52 : 26;
    const { points, links } = buildSphere(count);
    const projected: Projected[] = points.map(() => ({ x: 0, y: 0, depth: 0 }));

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf: number | null = null;
    let running = true;

    let amber = toRgb('#b45309');
    let bright = toRgb('#f0b35f');
    let primary = toRgb('#6b3f22');
    let light = true;
    const readColors = () => {
      const style = getComputedStyle(canvas);
      const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
      amber = toRgb(read('--color-amber', '#b45309'));
      bright = toRgb(read('--color-amber-bright', '#f0b35f'));
      primary = toRgb(read('--color-primary', '#6b3f22'));
      light = !isDarkThemeClass(document.documentElement);
    };
    readColors();
    const alpha = (value: number) => Math.min(1, value * (light ? 1.6 : 1));

    const observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (propsRef.current.reducedMotion) drawRef.current?.();
    });
    observer.observe(canvas);
    const themeObserver = new MutationObserver(() => {
      readColors();
      if (propsRef.current.reducedMotion) drawRef.current?.();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    let lastTime = performance.now();
    let angleY = 0;
    let angleX = 0;
    let sweepPhase = 0;
    let speed = SPEED.idle;
    let smoothedLevel = 0;
    let smoothedEnergy = 0;
    let typingEnergy = 0;
    const waveform = new Array<number>(48).fill(0);

    const approach = (current: number, target: number, dt: number, tau: number) =>
      current + (target - current) * (1 - Math.exp(-dt / Math.max(0.001, tau)));

    const draw = () => {
      const now = performance.now();
      const dt = lastTime === now ? 0.016 : Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;
      const p = propsRef.current;
      const visual = resolveVisual(p.state, p.voiceStatus);
      const voice = visual === 'listening' || visual === 'speaking';

      const rawLevel = Math.min(1, Math.max(0, Number.isFinite(p.level) ? p.level : 0));
      smoothedLevel = approach(smoothedLevel, rawLevel, dt, rawLevel > smoothedLevel ? 0.07 : 0.3);
      typingEnergy = approach(typingEnergy, p.typing ? 1 : 0, dt, 0.28);
      // Each keystroke refreshes this calm pulse; it fades over ~1s and only
      // touches the existing dots â€” never a second set of elements.
      pulseRef.current = Math.max(0, pulseRef.current - dt * 0.9);
      const pulse = pulseRef.current;

      const breath = ((Math.sin(t * 0.8) + 1) / 2) * 0.08;
      const targetEnergy = Math.min(
        1,
        smoothedLevel * 0.55 + typingEnergy * 0.1 + pulse * 0.08 + (voice ? 0.12 : 0) + breath,
      );
      smoothedEnergy = approach(smoothedEnergy, targetEnergy, dt, 0.22);
      const energy = smoothedEnergy;

      // Typing nudges the rotation by a small, eased amount â€” never a spike.
      // Typing raises rotation to 5Ã—, eased in â€” never a jump.
      speed = approach(speed, SPEED[visual] * (1 + 4 * typingEnergy), dt, 0.35);
      angleY += speed * dt;
      angleX += speed * 0.42 * dt;
      waveform.push(smoothedLevel);
      waveform.shift();

      const cx = width / 2;
      const cy = height / 2;
      const R = Math.min(width, height) * (p.detail === 'avatar' ? 0.42 : 0.37) * (1 + energy * 0.035);
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      ctx.clearRect(0, 0, width, height);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      /* Glassy foreground orb: rim, fine deterministic grain and a specular arc. */
      if (p.glassy && p.detail !== 'avatar') {
        const rim = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.06);
        rim.addColorStop(0, rgba(bright, 0));
        rim.addColorStop(0.86, rgba(bright, 0));
        rim.addColorStop(0.96, rgba(bright, 0.085));
        rim.addColorStop(1, rgba(amber, 0));
        ctx.fillStyle = rim;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.06, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rgb(bright);
        for (let i = 0; i < 180; i += 1) {
          const noise = (seed: number) => {
            const value = Math.sin(i * seed) * 43758.5453;
            return value - Math.floor(value);
          };
          const grainAngle = noise(12.9898) * Math.PI * 2 + angleY * 0.05;
          const grainRadius = Math.sqrt(noise(78.233)) * R * 1.02;
          ctx.globalAlpha = alpha(0.04 + noise(39.346) * 0.07);
          ctx.beginPath();
          ctx.arc(
            cx + Math.cos(grainAngle) * grainRadius,
            cy + Math.sin(grainAngle) * grainRadius,
            0.4 + noise(11.1) * 0.5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.strokeStyle = rgb(bright);
        ctx.globalAlpha = alpha(0.15);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.02, -2.2 + angleY * 0.1, -0.6 + angleY * 0.1);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      /* Contained ambient bloom â€” gives depth without a page-wide glow. */
      const halo = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.32);
      halo.addColorStop(0, rgba(amber, alpha(0.16 + energy * 0.1)));
      halo.addColorStop(0.55, rgba(amber, alpha(0.06)));
      halo.addColorStop(1, rgba(amber, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.32, 0, Math.PI * 2);
      ctx.fill();

      /* Sparse polar register. */
      if (p.detail !== 'avatar') {
        ctx.strokeStyle = mix(primary, bright, 0.4);
        ctx.lineWidth = 0.6;
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * Math.PI * 2 - angleY * 0.15;
          const inner = R * 1.12;
          const outer = inner + (i % 6 === 0 ? 7 : 3);
          ctx.globalAlpha = alpha(i % 6 === 0 ? 0.3 : 0.12);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
          ctx.stroke();
        }
      }

      /* Three perspective orbits. */
      for (let ring = 0; ring < 3; ring += 1) {
        const tilt = angleY * (ring === 1 ? -0.45 : 0.55) + ring * 0.95;
        const squash = 0.17 + ring * 0.12;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.beginPath();
        ctx.ellipse(0, 0, R * (1.1 + ring * 0.1), R * squash * (1 + energy * 0.06), 0, 0, Math.PI * 2);
        ctx.strokeStyle = ring === 0 ? mix(bright, primary, 0.12) : mix(primary, bright, 0.45);
        ctx.globalAlpha = alpha((ring === 0 ? 0.42 : 0.22) + energy * 0.12);
        ctx.lineWidth = ring === 0 ? 1.1 : 0.7;
        if (ring === 2) ctx.setLineDash([3, 7]);
        ctx.stroke();
        ctx.restore();
      }
      ctx.setLineDash([]);

      /* Depth-projected lattice. */
      for (let i = 0; i < points.length; i += 1) {
        const point = points[i];
        const x1 = point.x * cosY + point.z * sinY;
        const z1 = -point.x * sinY + point.z * cosY;
        const y2 = point.y * cosX - z1 * sinX;
        const z2 = point.y * sinX + z1 * cosX;
        const scale = 1 / (1.75 - z2 * 0.55);
        const q = projected[i];
        q.x = cx + x1 * R * scale;
        q.y = cy + y2 * R * scale;
        q.depth = (z2 + 1) / 2;
      }

      ctx.lineWidth = p.detail === 'avatar' ? 0.5 : 0.7;
      for (let i = 0; i < links.length; i += 1) {
        const [a, b] = links[i];
        const pa = projected[a];
        const pb = projected[b];
        const depth = (pa.depth + pb.depth) / 2;
        ctx.strokeStyle = mix(primary, bright, depth);
        ctx.globalAlpha = alpha(0.035 + depth * 0.1 + energy * 0.04);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      /* Nodes with a real glow on the front hemisphere. */
      for (let i = 0; i < projected.length; i += 1) {
        const q = projected[i];
        // The same dots react: a slow depth wave plus a soft per-letter pulse.
        const wave =
          typingEnergy * 0.25 * (0.5 + 0.5 * Math.sin(t * 0.8 - q.depth * 3)) +
          pulse * 0.35 * (0.5 + 0.5 * Math.sin(q.depth * 5 + i * 0.4));
        const radius = 0.6 + q.depth * 1.35 + energy * 0.5 + wave * 0.6;
        ctx.fillStyle = mix(amber, bright, q.depth + wave * 0.25);
        ctx.globalAlpha = alpha(0.22 + q.depth * 0.45 + wave * 0.3);
        if (q.depth > 0.7 && p.detail !== 'avatar') {
          ctx.shadowColor = rgb(bright);
          ctx.shadowBlur = 4 + energy * 4 + wave * 3;
        }
        ctx.beginPath();
        ctx.arc(q.x, q.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      /* LiDAR sweep. */
      if (p.detail !== 'avatar') {
        const sweepSpeed = (visual === 'searching' ? 0.9 : 0.32) * (1 + 4 * typingEnergy);
        sweepPhase += dt * sweepSpeed;
        const sweep = sweepPhase % (Math.PI * 2);
        ctx.strokeStyle = rgb(bright);
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = alpha(0.18 + (visual === 'searching' ? 0.35 : 0));
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.04, sweep, sweep + 0.5);
        ctx.stroke();
      }

      /* Restrained core: one soft boundary, a small nucleus, a bright point. */
      const coreR = R * 0.13;
      const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 1.15);
      coreGlow.addColorStop(0, mix(amber, bright, 0.35));
      coreGlow.addColorStop(0.4, mix(amber, primary, 0.4));
      coreGlow.addColorStop(1, rgba(amber, 0));
      ctx.globalAlpha = alpha(0.16 + energy * 0.06);
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = dialColorSafe(primary, bright);
      ctx.globalAlpha = alpha(0.2 + energy * 0.06);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = rgb(bright);
      ctx.globalAlpha = alpha(0.7 + energy * 0.15);
      ctx.beginPath();
      ctx.arc(cx, cy, 1.5 + energy * 0.7, 0, Math.PI * 2);
      ctx.fill();

      /* Voice waveform around the core â€” real, smoothed mic history. */
      if (p.detail !== 'avatar') {
        const baseR = coreR * 1.7;
        ctx.strokeStyle = mix(bright, primary, 0.12);
        ctx.lineWidth = 1;
        for (let i = 0; i < waveform.length; i += 1) {
          const a = (i / waveform.length) * Math.PI * 2 + angleY * 0.2;
          const sample = waveform[i] ?? 0;
          const length = 1 + sample * R * 0.2;
          ctx.globalAlpha = alpha(voice ? 0.18 + sample * 0.55 : 0.08);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * baseR, cy + Math.sin(a) * baseR);
          ctx.lineTo(cx + Math.cos(a) * (baseR + length), cy + Math.sin(a) * (baseR + length));
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
    };
    drawRef.current = draw;

    const loop = () => {
      if (!running) return;
      draw();
      raf = requestAnimationFrame(loop);
    };
    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        if (raf !== null) cancelAnimationFrame(raf);
        raf = null;
      } else if (!propsRef.current.reducedMotion && !running) {
        running = true;
        lastTime = performance.now();
        loop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    if (reducedMotion) draw();
    else loop();

    return () => {
      running = false;
      if (raf !== null) cancelAnimationFrame(raf);
      observer.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      drawRef.current = null;
    };
  }, [detail, reducedMotion]);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: (event.clientX - rect.left) / rect.width - 0.5,
      y: (event.clientY - rect.top) / rect.height - 0.5,
    };
  };
  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
  };

  return (
    <m.div
      className={cn('relative h-full w-full', className)}
      style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" />
    </m.div>
  );
}

function dialColorSafe(a: [number, number, number], b: [number, number, number]): string {
  return mix(a, b, 0.45);
}

export default NeuralCoreFallback;
