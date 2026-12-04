import React from 'react';

export function GraffitiTagStroke({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M6 17C48 8 118 4 212 11C165 15 92 18 28 24"
        stroke="url(#lyrify-cyan-stroke)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M158 14C160 19 159 23 159 26"
        stroke="#22D3EE"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M186 12C187 16 187 19 187 21"
        stroke="#67E8F9"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.6"
      />
      <circle cx="204" cy="21" r="1.4" fill="#22D3EE" opacity="0.7" />
      <circle cx="194" cy="24" r="1" fill="#A5F3FC" opacity="0.5" />
      <defs>
        <linearGradient
          id="lyrify-cyan-stroke"
          x1="6"
          y1="17"
          x2="212"
          y2="11"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#06B6D4" stopOpacity="0.9" />
          <stop offset="0.5" stopColor="#67E8F9" />
          <stop offset="1" stopColor="#0891B2" stopOpacity="0.2" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function GraffitiMuralBanner({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-cyan-300/20 glass-card my-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center relative z-10">
          <p className="text-xs tracking-[0.2em] uppercase text-cyan-300/80 font-mono mb-3">
            Street Art Cinema Edition
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight leading-tight text-balance">
            {title}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
            {subtitle}
          </p>
          <GraffitiTagStroke className="w-48 h-6 mt-5" />
        </div>
        <div className="lg:col-span-5 relative min-h-[200px] lg:min-h-[240px] overflow-hidden">
          <img
            src="/src/assets/images/graffiti_spray_texture_1796043161758.jpg"
            alt="Cyan spray-paint graffiti mural artwork"
            className="w-full h-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#041322] via-[#041322]/45 to-transparent lg:block hidden"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#041322] via-transparent to-transparent lg:hidden"
          />
        </div>
      </div>
    </section>
  );
}

export function GraffitiSprayDrip({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 14C28 7 58 6 112 10"
        stroke="#22D3EE"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M34 10V26M42 9V19M74 9V34M92 10V22"
        stroke="#67E8F9"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.4"
      />
      <circle cx="34" cy="31" r="1.8" fill="#22D3EE" opacity="0.5" />
      <circle cx="74" cy="40" r="2" fill="#67E8F9" opacity="0.45" />
      <circle cx="104" cy="21" r="1.4" fill="#06B6D4" opacity="0.45" />
    </svg>
  );
}
