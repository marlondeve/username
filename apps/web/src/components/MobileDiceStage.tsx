import React from 'react';
import { useI18n } from '../i18n.js';

export type MobileDiceStatus = 'IDLE' | 'ROLLING' | 'LANDED';

export interface MobileDiceStageProps {
  status: MobileDiceStatus;
  die1: number;
  die2: number;
  spinCount: number;
  accentColor: string;
  compact?: boolean;
}

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/**
 * Target cube rotation so the requested face (1..6) faces the camera squarely.
 */
const FACE_ROTATIONS: Record<number, { rx: number; ry: number }> = {
  1: { rx: 0, ry: 0 },
  2: { rx: -90, ry: 0 },
  3: { rx: 0, ry: -90 },
  4: { rx: 0, ry: 90 },
  5: { rx: 90, ry: 0 },
  6: { rx: 0, ry: 180 },
};

/**
 * Safe, subtle synthesized dice-rattle sound using Web Audio API (no external audio files).
 */
export function playMobileDiceFeedback(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([25, 45, 35]);
    }
  } catch {
    // Ignore vibration restrictions
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const tapOffsets = [0.02, 0.22, 0.48, 0.78, 0.98];
    const now = ctx.currentTime;

    for (let i = 0; i < tapOffsets.length; i++) {
      const start = now + tapOffsets[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 260 + i * 55 + (i % 2 === 0 ? 40 : -20);
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(95, start + 0.045);

      const peak = i === tapOffsets.length - 1 ? 0.07 : 0.045;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.06);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1400);
  } catch {
    // Ignore autoplay restrictions
  }
}

const DieFace: React.FC<{ value: number; transform: string; compact?: boolean }> = ({
  value,
  transform,
  compact,
}) => {
  const activePips = PIP_LAYOUTS[value] ?? PIP_LAYOUTS[1];
  return (
    <div
      className="dice-face"
      style={{
        transform,
        padding: compact ? '5px' : '7px',
        borderRadius: compact ? '6px' : '7px',
      }}
    >
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((cell) => {
        const show = activePips.includes(cell);
        return (
          <span
            key={cell}
            className={show ? `dice-pip ${value === 1 ? 'is-accent' : ''}` : ''}
            style={
              show
                ? {
                    width: compact ? '7px' : '9px',
                    height: compact ? '7px' : '9px',
                  }
                : undefined
            }
          />
        );
      })}
    </div>
  );
};

interface SingleDie3DProps {
  value: number;
  index: 1 | 2;
  status: MobileDiceStatus;
  spinCount: number;
  sizePx: number;
  compact?: boolean;
}

const SingleDie3D: React.FC<SingleDie3DProps> = ({
  value,
  index,
  status,
  spinCount,
  sizePx,
  compact,
}) => {
  const safeVal = Math.min(6, Math.max(1, Math.round(value || 1)));
  const half = sizePx / 2;
  const target = FACE_ROTATIONS[safeVal];

  // Ensure CSS transition runs even if the component mounts directly in ROLLING state
  const [armedForSpin, setArmedForSpin] = React.useState(status !== 'ROLLING');
  React.useEffect(() => {
    if (status === 'ROLLING' && !armedForSpin) {
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setArmedForSpin(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    if (status !== 'ROLLING' && !armedForSpin) {
      setArmedForSpin(true);
    }
  }, [status, armedForSpin]);

  // Calculate 3D rotation:
  // - IDLE shows attractive isometric 3D angles so both cubes read as physical 3D dice
  // - ROLLING & LANDED use cumulative multiples of 360deg + exact target face so every roll spins forward
  let cubeTransform: string;
  if (status === 'IDLE' || !armedForSpin) {
    cubeTransform =
      index === 1
        ? 'rotateX(-24deg) rotateY(30deg)'
        : 'rotateX(-26deg) rotateY(-32deg)';
  } else {
    const spins = Math.max(1, spinCount);
    const rx = target.rx + spins * (index === 1 ? 720 : 1080);
    const ry = target.ry + spins * (index === 1 ? 720 : -720);
    const rz = spins * (index === 1 ? 360 : -360);
    cubeTransform = `rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
  }

  const bounceClass =
    status === 'ROLLING'
      ? index === 1
        ? 'is-rolling-1'
        : 'is-rolling-2'
      : status === 'IDLE'
        ? index === 1
          ? 'is-idle-1'
          : 'is-idle-2'
        : '';

  return (
    <div className="flex flex-col items-center">
      <div
        className="dice-scene flex items-center justify-center"
        style={{ width: sizePx + 14, height: sizePx + 14 }}
      >
        <div
          className={`dice-bounce-wrap ${bounceClass}`}
          style={{ width: sizePx, height: sizePx }}
        >
          <div
            data-testid={`mobile-die-cube-${index}`}
            data-die-value={safeVal}
            className="dice-cube"
            style={{
              transform: cubeTransform,
              transition:
                status === 'ROLLING' && armedForSpin
                  ? `transform ${index === 1 ? '1080ms' : '1160ms'} cubic-bezier(0.16, 1.04, 0.28, 1)`
                  : status === 'LANDED'
                    ? 'transform 260ms ease-out'
                    : 'transform 400ms ease-out',
            }}
          >
            <DieFace value={1} transform={`rotateY(0deg) translateZ(${half}px)`} compact={compact} />
            <DieFace value={6} transform={`rotateY(180deg) translateZ(${half}px)`} compact={compact} />
            <DieFace value={3} transform={`rotateY(90deg) translateZ(${half}px)`} compact={compact} />
            <DieFace value={4} transform={`rotateY(-90deg) translateZ(${half}px)`} compact={compact} />
            <DieFace value={2} transform={`rotateX(90deg) translateZ(${half}px)`} compact={compact} />
            <DieFace value={5} transform={`rotateX(-90deg) translateZ(${half}px)`} compact={compact} />
          </div>
        </div>
      </div>
      <div
        className={`dice-shadow ${status === 'ROLLING' ? 'is-rolling' : ''}`}
        style={{
          width: Math.round(sizePx * 0.88),
          height: compact ? 8 : 10,
          marginTop: compact ? 2 : 4,
        }}
      />
    </div>
  );
};

export const MobileDiceStage: React.FC<MobileDiceStageProps> = ({
  status,
  die1,
  die2,
  spinCount,
  accentColor,
  compact = false,
}) => {
  const { tr } = useI18n();
  const sizePx = compact ? 44 : 54;
  const total = die1 + die2;

  return (
    <div
      data-testid="mobile-dice-stage"
      data-dice-status={status}
      style={{
        background: `radial-gradient(circle at 50% 45%, ${accentColor}28 0%, rgba(15, 23, 42, 0.92) 68%)`,
        borderColor:
          status === 'LANDED'
            ? `${accentColor}aa`
            : status === 'ROLLING'
              ? 'rgba(56, 189, 248, 0.75)'
              : 'rgba(148, 163, 184, 0.28)',
      }}
      className={`relative flex flex-col items-center justify-center rounded-2xl border overflow-hidden transition-colors ${
        compact ? 'px-3 py-2' : 'px-4 py-3'
      }`}
    >
      {/* Subtle tech grid floor glow */}
      <div
        className="pointer-events-none absolute inset-x-6 bottom-2 h-6 rounded-full blur-md opacity-45"
        style={{ backgroundColor: accentColor }}
      />

      {/* Celebratory shockwave ring when dice land */}
      {status === 'LANDED' && (
        <div
          key={`ring-${spinCount}-${total}`}
          style={{ borderColor: accentColor }}
          className="dice-impact-ring pointer-events-none absolute h-20 w-36 rounded-full border-2"
        />
      )}

      {/* Two 3D Cubes */}
      <div className={`relative z-10 flex items-center justify-center ${compact ? 'gap-5' : 'gap-7'}`}>
        <SingleDie3D
          value={die1}
          index={1}
          status={status}
          spinCount={spinCount}
          sizePx={sizePx}
          compact={compact}
        />
        <SingleDie3D
          value={die2}
          index={2}
          status={status}
          spinCount={spinCount}
          sizePx={sizePx}
          compact={compact}
        />
      </div>

      {/* Live Dice Status Readout */}
      <div className="relative z-10 mt-1.5 flex items-center justify-center gap-2">
        {status === 'IDLE' && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            {tr('Dados 2D6 listos para lanzar', '2D6 dice ready to roll')}
          </span>
        )}
        {status === 'ROLLING' && (
          <span
            data-testid="mobile-dice-rolling-badge"
            className="animate-pulse rounded-full border border-cyan-400/60 bg-cyan-500/20 px-2.5 py-0.5 font-display text-[10px] font-black uppercase tracking-wider text-cyan-200"
          >
            🎲 {tr('Lanzando dados...', 'Rolling dice...')}
          </span>
        )}
        {status === 'LANDED' && (
          <div
            data-testid="mobile-dice-landed-badge"
            className="flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-slate-950/90 px-3 py-0.5 shadow"
          >
            <span className="font-mono-num text-[11px] font-bold text-slate-300">
              {die1} + {die2}
            </span>
            <span className="text-slate-500">=</span>
            <span className="font-mono-num text-xs font-black text-amber-300">
              +{total} {tr('CASILLAS', 'TILES')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
