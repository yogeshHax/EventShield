import React from 'react';

interface CircularTypographyProps {
  /** Text repeated around each ring */
  text?: string;
  /** Number of concentric rings */
  rings?: number;
  size?: number;
  className?: string;
  tone?: 'light' | 'dark';
  opacity?: number;
}

/**
 * Concentric repeating typography — EVENTSHIELD's spatial simulation motif.
 * Renders pure SVG <textPath> rings. Rendered only when it adds context
 * (workspace background / empty states) so it stays cheap on low-end GPUs.
 */
export const CircularTypography: React.FC<CircularTypographyProps> = ({
  text = 'EVENT INFRASTRUCTURE · SPATIAL DEPENDENCIES · OPERATIONAL RESILIENCE · ',
  rings = 4,
  size = 620,
  className,
  tone = 'light',
  opacity = 0.16,
}) => {
  const half = size / 2;
  const color = tone === 'light' ? '#F4F0E8' : '#171918';
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      width={size}
      height={size}
      aria-hidden="true"
      style={{ color, opacity }}
    >
      {Array.from({ length: rings }).map((_, i) => {
        const r = half * 0.34 + i * (half * 0.145);
        const id = `ring-path-${i}-${tone}`;
        const fontSize = 11 + i * 2;
        return (
          <g key={i}>
            <defs>
              <path id={id} d={`M ${half},${half - r} A ${r},${r} 0 1,1 ${half - 0.01},${half - r}`} fill="none" />
            </defs>
            <circle cx={half} cy={half} r={r} fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.6" />
            <text
              fontFamily="JetBrains Mono, monospace"
              fontSize={fontSize}
              letterSpacing={fontSize * 0.35}
              fill="currentColor"
              fillOpacity={0.8}
            >
              <textPath href={`#${id}`} startOffset="0%">
                {text}
              </textPath>
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** Compact circular status seal for headers and the simulation viewport. */
export const StatusSeal: React.FC<{ label: string; sub?: string; size?: number; color?: string }> = ({
  label,
  sub,
  size = 92,
  color = '#718477',
}) => {
  const half = size / 2;
  const r = half - 6;
  const id = `seal-${label.replace(/\s+/g, '-')}`;
  const txt = `${label.toUpperCase()} · `.repeat(3);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="shrink-0" aria-label={label}>
      <defs>
        <path id={id} d={`M ${half},${half - r} A ${r},${r} 0 1,1 ${half - 0.01},${half - r}`} fill="none" />
      </defs>
      <circle cx={half} cy={half} r={r} fill="none" stroke={color} strokeOpacity="0.5" strokeWidth="1" />
      <circle cx={half} cy={half} r={r - 13} fill="none" stroke={color} strokeOpacity="0.25" strokeWidth="0.6" />
      <text fontFamily="JetBrains Mono, monospace" fontSize="6.2" letterSpacing="1.6" fill={color} fillOpacity="0.9">
        <textPath href={`#${id}`} startOffset="0%">{txt}</textPath>
      </text>
      {sub && (
        <text x={half} y={half + 2.5} textAnchor="middle" fontFamily="Instrument Serif, serif" fontSize="13" fill="#F4F0E8">
          {sub}
        </text>
      )}
    </svg>
  );
};
