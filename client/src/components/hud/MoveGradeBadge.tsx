import { annotations, type MoveQuality } from '../../lib/moveQuality';

interface MoveGradeBadgeProps {
  grade: MoveQuality;
  variant: 'board' | 'inline';
  animated?: boolean;
  pov3d?: boolean;
}

const STICKER_STYLES: Record<MoveQuality, { bg: string; fg: string; tilt: number }> = {
  brilliant: { bg: '#0dd4be', fg: '#ffffff', tilt: -6 },
  best: { bg: '#4cc43b', fg: '#ffffff', tilt: 5 },
  excellent: { bg: '#84d43b', fg: '#ffffff', tilt: -4 },
  good: { bg: '#5a9e86', fg: '#ffffff', tilt: 3 },
  inaccuracy: { bg: '#f5b81d', fg: '#2f1c00', tilt: -5 },
  mistake: { bg: '#f27922', fg: '#ffffff', tilt: 6 },
  blunder: { bg: '#f03847', fg: '#ffffff', tilt: -7 },
};

function GradeGlyph({ grade, color }: { grade: MoveQuality; color: string }) {
  switch (grade) {
    case 'brilliant':
      return (
        <>
          <path
            d="M10.4 7.5 L12.4 7.5 L11.9 18.8 L10.9 18.8 Z"
            fill={color}
            stroke={color}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="11.4" cy="23.4" r="1.95" fill={color} />
          <path
            d="M18.6 7.5 L20.6 7.5 L20.1 18.8 L19.1 18.8 Z"
            fill={color}
            stroke={color}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="19.6" cy="23.4" r="1.95" fill={color} />
          <path
            d="M25.5 5.2 L26.2 7.3 L28.3 8 L26.2 8.7 L25.5 10.8 L24.8 8.7 L22.7 8 L24.8 7.3 Z"
            fill={color}
            opacity="0.95"
          />
        </>
      );
    case 'best':
      return (
        <path
          d="M16 6.8 L18.8 12.4 L25 13.3 L20.5 17.7 L21.6 23.9 L16 21.0 L10.4 23.9 L11.5 17.7 L7 13.3 L13.2 12.4 Z"
          fill={color}
          stroke={color}
          strokeWidth="1.0"
          strokeLinejoin="round"
        />
      );
    case 'excellent':
      return (
        <>
          <path
            d="M14.3 7.3 L17.7 7.3 L17.1 19.0 L14.9 19.0 Z"
            fill={color}
            stroke={color}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="23.5" r="2.15" fill={color} />
        </>
      );
    case 'good':
      return (
        <path
          d="M9.4 16.5 L14.0 21.2 L23.0 11.2"
          fill="none"
          stroke={color}
          strokeWidth="3.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'inaccuracy':
      return (
        <>
          <path
            d="M7.8 11.8 C7.8 9.2 9.8 7.6 12.4 7.6 C14.9 7.6 16.7 9.1 16.7 11.3 C16.7 13.0 15.6 14.0 14.0 15.0 C13.0 15.6 12.6 16.2 12.6 17.5 L12.6 18.4"
            fill="none"
            stroke={color}
            strokeWidth="3.0"
            strokeLinecap="round"
          />
          <circle cx="12.6" cy="23.1" r="1.9" fill={color} />
          <rect x="20.4" y="7.5" width="3.3" height="11.3" rx="1.65" fill={color} />
          <circle cx="22.05" cy="23.1" r="1.9" fill={color} />
        </>
      );
    case 'mistake':
      return (
        <>
          <path
            d="M10.9 11.8 C10.9 9.0 13.1 7.4 16.0 7.4 C18.9 7.4 21.0 9.0 21.0 11.5 C21.0 13.4 19.8 14.6 17.9 15.7 C16.6 16.4 16.0 17.1 16.0 18.5 L16.0 19.1"
            fill="none"
            stroke={color}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <circle cx="16.0" cy="23.6" r="2.1" fill={color} />
        </>
      );
    case 'blunder':
      return (
        <>
          <path
            d="M6.8 11.9 C6.8 9.4 8.6 7.8 11.0 7.8 C13.3 7.8 14.9 9.2 14.9 11.3 C14.9 12.9 13.9 13.9 12.4 14.9 C11.5 15.5 11.1 16.1 11.1 17.4 L11.1 18.2"
            fill="none"
            stroke={color}
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          <circle cx="11.1" cy="23.0" r="1.85" fill={color} />
          <path
            d="M17.3 11.9 C17.3 9.4 19.1 7.8 21.5 7.8 C23.8 7.8 25.4 9.2 25.4 11.3 C25.4 12.9 24.4 13.9 22.9 14.9 C22.0 15.5 21.6 16.1 21.6 17.4 L21.6 18.2"
            fill="none"
            stroke={color}
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          <circle cx="21.6" cy="23.0" r="1.85" fill={color} />
        </>
      );
  }
}

export function MoveGradeBadge({
  grade,
  variant,
  animated = true,
  pov3d = false,
}: MoveGradeBadgeProps) {
  const { bg, fg, tilt } = STICKER_STYLES[grade];
  const label = annotations[grade].label;
  const rot = variant === 'board' ? tilt : 0;

  if (variant === 'board') {
    return (
      <span
        className={`square-grade ${grade}`}
        style={
          pov3d
            ? { transform: 'rotateX(-21deg) translateY(18px)', transformOrigin: 'center center' }
            : undefined
        }
        role="img"
        aria-label={label}
        title={label}
      >
        <span className={`square-grade-pop${animated ? ' is-animated' : ''}`}>
          <svg viewBox="0 0 40 40" className="grade-sticker-svg" aria-hidden="true">
            <g transform={`rotate(${rot} 20 20)`}>
              <rect x="3" y="3" width="34" height="34" rx="11.5" fill="#ffffff" />
              <rect x="6" y="6" width="28" height="28" rx="8.8" fill={bg} />
              <g transform="translate(4, 4)">
                <GradeGlyph grade={grade} color={fg} />
              </g>
            </g>
          </svg>
        </span>
      </span>
    );
  }

  return (
    <span
      className={`move-grade ${grade}${animated ? ' is-animated' : ''}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 40 40" className="grade-sticker-svg" aria-hidden="true">
        <rect x="3" y="3" width="34" height="34" rx="11.5" fill="#ffffff" />
        <rect x="6" y="6" width="28" height="28" rx="8.8" fill={bg} />
        <g transform="translate(4, 4)">
          <GradeGlyph grade={grade} color={fg} />
        </g>
      </svg>
    </span>
  );
}
