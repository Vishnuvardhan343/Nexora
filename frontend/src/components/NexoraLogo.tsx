import React, { useId } from 'react';

interface NexoraLogoProps {
  light?: boolean;
  compact?: boolean;
}

/**
 * NEXORA brand mark — Isometric Career Prism Gateway (Concept C):
 * An architectural academic gateway through which foundational curriculum
 * transforms into three ascending skill & career readiness pathways.
 */
export const NexoraLogo: React.FC<NexoraLogoProps> = ({ light = false, compact = false }) => {
  const uid = useId().replace(/:/g, '');
  const beamGradId = `nx-beam-${uid}`;

  const archPrimary = light ? '#FFFFFF' : '#0B1F3A';
  const archSecondary = light ? '#E2E8F0' : '#0B1F3A';
  const beamTopColor = light ? '#2DD4BF' : '#14B8A6';
  const beamMidColor = light ? '#14B8A6' : '#0F766E';
  const beamBottomStart = light ? '#3B82F6' : '#0B1F3A';
  const beamBottomEnd = light ? '#60A5FA' : '#1E3A8A';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 shadow-sm ${
          light
            ? 'bg-white/10 border border-white/20'
            : 'bg-[#F8FAFC] border border-slate-200/90'
        }`}
      >
        <svg
          viewBox="0 0 64 64"
          className="h-7 w-7"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={beamGradId} x1="6.5" y1="55.2" x2="57" y2="23.6" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={beamBottomStart} />
              <stop offset="100%" stopColor={beamBottomEnd} />
            </linearGradient>
          </defs>

          {/* Left Outer Side Wall & Upper Isometric Arch */}
          <polygon points="13,20.2 17.6,22.8 17.6,44.4 13,41.8" fill={archPrimary} />
          <polygon points="13.8,18.8 32,8.2 42.2,14.1 38,16.5 32,13.1 18.4,21.0" fill={archPrimary} />
          <polygon points="19.2,22.4 31.2,15.4 31.2,19.8 23.6,24.2 23.6,41.2 19.2,43.8" fill={archSecondary} />
          <polygon points="32.8,15.4 36.8,17.7 33.8,19.5 32.8,18.9" fill={archSecondary} />

          {/* Lower-Right Isometric Pillar */}
          <polygon points="39.2,42.2 44.2,39.0 44.2,55.2 39.2,52.3" fill={archSecondary} />
          <polygon points="45.6,38.1 50.4,35.1 50.4,51.6 45.6,54.4" fill={archPrimary} />

          {/* Three Parallel Ascending Spectrum Pathways */}
          <polygon points="26,28.8 57,9.4 57,14.0 26,33.4" fill={beamTopColor} />
          <polygon points="26,35.9 57,16.5 57,21.1 26,40.5" fill={beamMidColor} />
          <polygon points="6.5,55.2 57,23.6 57,28.2 13.8,55.2" fill={`url(#${beamGradId})`} />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={`text-lg font-extrabold tracking-tight ${
              light ? 'text-white' : 'text-[#0B1F3A]'
            }`}
          >
            NEXORA
          </span>
          <span
            className={`text-[10px] font-semibold uppercase tracking-widest ${
              light ? 'text-teal-300' : 'text-[#0F766E]'
            }`}
          >
            Curriculum AI
          </span>
        </div>
      )}
    </div>
  );
};
