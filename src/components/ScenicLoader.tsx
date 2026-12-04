import React from 'react';
import { GraffitiTagStroke } from './GraffitiArt';

interface ScenicLoaderProps {
  title: string;
  subtitle?: string;
  size?: 'stage' | 'overlay' | 'inline';
  className?: string;
}

function CinemaReelSvg({
  size = 44,
  fast = false,
}: {
  size?: number;
  fast?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={fast ? 'animate-lyrify-reel-fast' : 'animate-lyrify-reel'}
    >
      <circle
        cx="32"
        cy="32"
        r="28"
        stroke="rgba(103, 232, 249, 0.72)"
        strokeWidth="2.5"
        fill="rgba(4, 17, 31, 0.88)"
      />
      <circle
        cx="32"
        cy="32"
        r="22"
        stroke="rgba(34, 211, 238, 0.35)"
        strokeWidth="1.2"
        strokeDasharray="4 4"
      />
      {[0, 60, 120, 180, 240, 300].map((angle) => {
        const rad = (angle * Math.PI) / 180;
        const cx = 32 + Math.cos(rad) * 14.5;
        const cy = 32 + Math.sin(rad) * 14.5;
        return (
          <circle
            key={angle}
            cx={cx}
            cy={cy}
            r="4.5"
            fill="rgba(2, 8, 18, 0.95)"
            stroke="rgba(103, 232, 249, 0.45)"
            strokeWidth="1.2"
          />
        );
      })}
      <circle
        cx="32"
        cy="32"
        r="5.5"
        fill="rgba(34, 211, 238, 0.25)"
        stroke="#67e8f9"
        strokeWidth="1.8"
      />
      <circle cx="32" cy="32" r="2" fill="#a5f3fc" />
    </svg>
  );
}

export function ScenicLoader({
  title,
  subtitle = 'Preparing stream...',
  size = 'stage',
  className = '',
}: ScenicLoaderProps) {
  if (size === 'inline') {
    return (
      <div
        className={`glass-card rounded-2xl px-4 py-3 flex items-center gap-3.5 overflow-hidden relative ${className}`}
      >
        <div className="shrink-0">
          <CinemaReelSvg size={32} fast />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-base font-semibold text-white truncate">
              {title}
            </p>
            <span className="text-[11px] font-mono text-cyan-300/90 truncate">
              {subtitle}
            </span>
          </div>
          <div className="h-1 w-full rounded-full bg-cyan-950/80 overflow-hidden relative">
            <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent animate-lyrify-wave" />
          </div>
        </div>
      </div>
    );
  }

  const isOverlay = size === 'overlay';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative overflow-hidden flex flex-col items-center justify-center ${
        isOverlay
          ? 'absolute inset-0 z-20 bg-[#020813]/82 backdrop-blur-md'
          : 'w-full min-h-[290px] sm:min-h-[360px] rounded-2xl glass-card border border-cyan-300/20'
      } ${className}`}
    >
      {/* Subtle Photographic Night Cinema Sky Blend */}
      <img
        src="/src/assets/images/hero_graffiti_cinema_1796043159870.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-15 scale-105"
      />

      {/* Deep Horizon Atmospheric Gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#020712]/90 via-[#041426]/82 to-[#020914]/96"
      />

      {/* Scenic Starry Sky, Crescent Moon, Mist, Mountains & Harbor Reflections */}
      <svg
        viewBox="0 0 1000 420"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>
          <radialGradient id="lyrifyMoonGlow" cx="78%" cy="22%" r="28%">
            <stop offset="0%" stopColor="rgba(165, 243, 252, 0.36)" />
            <stop offset="50%" stopColor="rgba(34, 211, 238, 0.1)" />
            <stop offset="100%" stopColor="rgba(3, 8, 18, 0)" />
          </radialGradient>
          <linearGradient id="lyrifyBeamGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="rgba(103, 232, 249, 0.42)" />
            <stop offset="45%" stopColor="rgba(34, 211, 238, 0.14)" />
            <stop offset="100%" stopColor="rgba(34, 211, 238, 0.01)" />
          </linearGradient>
          <linearGradient id="lyrifyMistGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(34, 211, 238, 0)" />
            <stop offset="50%" stopColor="rgba(103, 232, 249, 0.12)" />
            <stop offset="100%" stopColor="rgba(34, 211, 238, 0)" />
          </linearGradient>
        </defs>

        {/* Moonlit Atmosphere */}
        <rect width="1000" height="420" fill="url(#lyrifyMoonGlow)" />
        <circle cx="785" cy="84" r="22" fill="rgba(224, 242, 254, 0.85)" />
        <circle cx="793" cy="79" r="20" fill="#030b17" />

        {/* Twinkling Stars */}
        {[
          [110, 48, 1.5, '0s'],
          [210, 74, 1.2, '0.6s'],
          [320, 38, 1.8, '1.1s'],
          [440, 66, 1.3, '0.3s'],
          [560, 44, 1.6, '1.5s'],
          [660, 82, 1.2, '0.8s'],
          [870, 56, 1.7, '0.4s'],
          [925, 110, 1.3, '1.3s'],
          [145, 112, 1.1, '1.7s'],
        ].map(([cx, cy, r, delay], idx) => (
          <circle
            key={idx}
            cx={Number(cx)}
            cy={Number(cy)}
            r={Number(r)}
            fill="#cffafe"
            className="animate-lyrify-star"
            style={{ animationDelay: String(delay) }}
          />
        ))}

        {/* Drifting Midnight Mist */}
        <g className="animate-lyrify-mist">
          <ellipse cx="480" cy="245" rx="420" ry="34" fill="url(#lyrifyMistGrad)" />
          <ellipse cx="620" cy="278" rx="360" ry="26" fill="url(#lyrifyMistGrad)" />
        </g>

        {/* Volumetric Projector Light Cone */}
        <g className="animate-lyrify-beam">
          <polygon
            points="160,235 920,70 920,340"
            fill="url(#lyrifyBeamGrad)"
          />
        </g>

        {/* Floating Dust Motes in Projector Light */}
        {[
          [285, 212, 2.2, '0s'],
          [365, 184, 1.7, '0.9s'],
          [455, 226, 2.4, '1.4s'],
          [540, 165, 1.8, '0.4s'],
          [625, 206, 2.1, '1.9s'],
          [710, 178, 1.5, '1.1s'],
        ].map(([cx, cy, r, delay], idx) => (
          <circle
            key={`mote-${idx}`}
            cx={Number(cx)}
            cy={Number(cy)}
            r={Number(r)}
            fill="#a5f3fc"
            className="animate-lyrify-mote"
            style={{ animationDelay: String(delay) }}
          />
        ))}

        {/* Distant Layered Mountain Silhouette */}
        <path
          d="M0 322 L120 264 L230 296 L370 240 L515 292 L650 248 L790 288 L915 245 L1000 282 L1000 420 L0 420 Z"
          fill="#030d19"
          opacity="0.88"
        />
        <path
          d="M0 344 L95 314 L185 330 L295 298 L420 335 L580 302 L715 334 L855 300 L1000 332 L1000 420 L0 420 Z"
          fill="#020812"
        />

        {/* Waterfront Harbor Reflection Ripples */}
        <g className="animate-lyrify-water">
          <rect x="690" y="362" width="170" height="2" rx="1" fill="rgba(103, 232, 249, 0.35)" />
          <rect x="720" y="372" width="120" height="1.8" rx="1" fill="rgba(34, 211, 238, 0.28)" />
          <rect x="745" y="382" width="76" height="1.5" rx="1" fill="rgba(165, 243, 252, 0.22)" />
          <rect x="260" y="368" width="130" height="1.5" rx="1" fill="rgba(34, 211, 238, 0.16)" />
        </g>
      </svg>

      {/* Center Frosted Glass Projector + Title Stage */}
      <div className="relative z-10 px-6 py-8 flex flex-col items-center text-center max-w-md w-full space-y-5">
        {/* Realistic Dual-Reel 35mm Projector Assembly */}
        <div className="relative flex items-end justify-center gap-1.5">
          <div className="relative flex flex-col items-center">
            <div className="flex items-center gap-1 -mb-1.5">
              <CinemaReelSvg size={44} />
              <CinemaReelSvg size={36} fast />
            </div>
            {/* Projector Chassis */}
            <div className="relative w-24 h-8 rounded-xl bg-[#041323]/95 border border-cyan-300/35 shadow-lg flex items-center justify-between px-3">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />
                <span className="w-6 h-1 rounded-full bg-cyan-300/35" />
              </div>
              <div className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-cyan-100 via-cyan-300 to-cyan-500 shadow-[0_0_16px_rgba(34,211,238,0.9)]" />
            </div>
          </div>
        </div>

        {/* Luxury Editorial Typography */}
        <div className="space-y-1.5">
          <h2 className="font-display italic text-2xl sm:text-3xl font-semibold text-white tracking-wide drop-shadow">
            {title}
          </h2>
          <GraffitiTagStroke className="w-28 h-3 mx-auto opacity-85" />
          <p className="text-xs sm:text-sm text-cyan-100/80 font-sans">
            {subtitle}
          </p>
        </div>

        {/* Liquid Cyan Shimmer Progress Track */}
        <div className="w-full max-w-[260px] h-1.5 rounded-full bg-cyan-950/90 border border-cyan-300/20 overflow-hidden relative">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent animate-lyrify-wave" />
        </div>
      </div>
    </div>
  );
}
