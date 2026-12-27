import type { EmoteDef } from '../../lib/arcadeState';

interface Props {
  emote: EmoteDef;
  size?: 'bubble' | 'verdict';
  decorative?: boolean;
}

function EmoteParticles({ id }: { id: string }) {
  switch (id) {
    case 'laugh-knight':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Left flying laugh tear */}
          <g className="fx-p fx-tear-l">
            <path
              d="M27 37 C22 44 19 49 23 53 C26 56 31 53 31 48 C31 44 29 40 27 37 Z"
              fill="#5ce1ff"
              stroke="#17213f"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <circle cx="25.5" cy="48" r="1.6" fill="#ffffff" />
          </g>
          {/* Right flying laugh tear */}
          <g className="fx-p fx-tear-r">
            <path
              d="M72 34 C77 41 80 46 76 50 C73 53 68 50 68 45 C68 41 70 37 72 34 Z"
              fill="#5ce1ff"
              stroke="#17213f"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <circle cx="73.5" cy="45" r="1.5" fill="#ffffff" />
          </g>
          {/* Comic laugh burst lines near open mouth */}
          <g className="fx-p fx-ha-burst">
            <path
              d="M77 25 L88 18 M81 36 L94 34 M76 47 L88 52"
              stroke="#ffbe2e"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
            <path
              d="M77 25 L88 18 M81 36 L94 34 M76 47 L88 52"
              stroke="#17213f"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case 'shock-king':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Panic sweat drops left & right */}
          <g className="fx-p fx-sweat-1">
            <path
              d="M19 36 C12 42 10 47 14 50 C18 53 23 49 22 44 C21 41 20 38 19 36 Z"
              fill="#6be4ff"
              stroke="#17213f"
              strokeWidth="2.5"
            />
            <circle cx="15.5" cy="46.5" r="1.4" fill="#ffffff" />
          </g>
          <g className="fx-p fx-sweat-2">
            <path
              d="M82 35 C89 41 91 46 87 49 C83 52 78 48 79 43 C80 40 81 37 82 35 Z"
              fill="#6be4ff"
              stroke="#17213f"
              strokeWidth="2.5"
            />
            <circle cx="85" cy="45.5" r="1.4" fill="#ffffff" />
          </g>
          <g className="fx-p fx-sweat-3">
            <path
              d="M15 56 C9 60 8 64 11 67 C14 69 18 66 17 62 C17 60 16 58 15 56 Z"
              fill="#6be4ff"
              stroke="#17213f"
              strokeWidth="2.3"
            />
          </g>
          {/* Jagged comic alarm bolts above crown */}
          <g className="fx-p fx-zap-l">
            <path
              d="M18 19 L27 25 L22 29 L31 35"
              fill="none"
              stroke="#17213f"
              strokeWidth="5.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M18 19 L27 25 L22 29 L31 35"
              fill="none"
              stroke="#ffd447"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <g className="fx-p fx-zap-r">
            <path
              d="M83 18 L74 24 L79 28 L70 34"
              fill="none"
              stroke="#17213f"
              strokeWidth="5.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M83 18 L74 24 L79 28 L70 34"
              fill="none"
              stroke="#ff5e6c"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    case 'angry-rook':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Left turret billowing steam puffs */}
          <g className="fx-p fx-steam-l1">
            <path
              d="M18 27 C12 27 9 22 12 18 C11 13 17 10 22 13 C27 10 33 15 31 20 C34 24 29 29 24 27 Z"
              fill="#ffffff"
              stroke="#17213f"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </g>
          <g className="fx-p fx-steam-l2">
            <circle
              cx="19"
              cy="20"
              r="7.5"
              fill="#f3f7ff"
              stroke="#17213f"
              strokeWidth="2.4"
            />
          </g>
          {/* Right turret billowing steam puffs */}
          <g className="fx-p fx-steam-r1">
            <path
              d="M74 27 C69 29 64 24 67 20 C65 15 71 10 76 13 C81 10 87 13 86 18 C89 22 86 27 80 27 Z"
              fill="#ffffff"
              stroke="#17213f"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </g>
          <g className="fx-p fx-steam-r2">
            <circle
              cx="81"
              cy="20"
              r="7.5"
              fill="#f3f7ff"
              stroke="#17213f"
              strokeWidth="2.4"
            />
          </g>
          {/* Throbbing cartoon anger cross-vein */}
          <g className="fx-p fx-anger">
            <path
              d="M44 10 Q48 16 42 20 M56 10 Q52 16 58 20 M44 26 Q48 20 42 16 M56 26 Q52 20 58 16"
              fill="none"
              stroke="#ff3b4e"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case 'flex-pawn':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Golden bicep gleam left */}
          <g className="fx-p fx-gleam-l">
            <path
              d="M17 33 L20 42 L29 45 L20 48 L17 57 L14 48 L5 45 L14 42 Z"
              fill="#ffe45c"
              stroke="#17213f"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>
          {/* Golden bicep gleam right */}
          <g className="fx-p fx-gleam-r">
            <path
              d="M84 31 L87 40 L96 43 L87 46 L84 55 L81 46 L72 43 L81 40 Z"
              fill="#ffe45c"
              stroke="#17213f"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>
          {/* Crown highlight sparkle */}
          <g className="fx-p fx-gleam-top">
            <path
              d="M52 4 L54.5 11.5 L62 14 L54.5 16.5 L52 24 L49.5 16.5 L42 14 L49.5 11.5 Z"
              fill="#fff8c4"
              stroke="#17213f"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    case 'love-queen':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Rising glossy cartoon hearts */}
          <g className="fx-p fx-heart-1">
            <path
              d="M21 56 C15 51 11 45 14 40 C17 36 21 38 22 41 C23 38 27 36 30 40 C33 45 29 51 21 56 Z"
              fill="#ff4d7d"
              stroke="#17213f"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <circle cx="17.5" cy="42.5" r="1.5" fill="#ffd1e0" />
          </g>
          <g className="fx-p fx-heart-2">
            <path
              d="M80 46 C73 40 69 34 72 29 C75 25 80 27 81 30 C82 27 87 25 90 29 C93 34 89 40 80 46 Z"
              fill="#ff5d8f"
              stroke="#17213f"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <circle cx="76" cy="31.5" r="1.6" fill="#ffd1e0" />
          </g>
          <g className="fx-p fx-heart-3">
            <path
              d="M51 23 C46 19 43 14 45 10 C47 7 50 9 51 11 C52 9 55 7 57 10 C59 14 56 19 51 23 Z"
              fill="#ff759f"
              stroke="#17213f"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>
          <g className="fx-p fx-heart-4">
            <path
              d="M32 32 C28 28 25 24 27 21 C29 19 31.5 20 32 22 C32.5 20 35 19 37 21 C39 24 36 28 32 32 Z"
              fill="#ff4d7d"
              stroke="#17213f"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
          </g>
          {/* Tiara gold twinkle */}
          <g className="fx-p fx-twinkle">
            <path
              d="M66 9 L68 14 L73 16 L68 18 L66 23 L64 18 L59 16 L64 14 Z"
              fill="#ffe45c"
              stroke="#17213f"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      );

    case 'smug-bishop':
      return (
        <svg className="emote-fx" viewBox="0 0 100 100" aria-hidden="true">
          {/* Eureka starburst right above raised pointing finger */}
          <g className="fx-p fx-eureka">
            <path
              d="M78 14 L81.5 23.5 L91 27 L81.5 30.5 L78 40 L74.5 30.5 L65 27 L74.5 23.5 Z"
              fill="#ffe252"
              stroke="#17213f"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <circle cx="78" cy="27" r="2.8" fill="#ffffff" />
          </g>
          {/* Secondary precision glint on mitre */}
          <g className="fx-p fx-glint-1">
            <path
              d="M30 12 L32 18 L38 20 L32 22 L30 28 L28 22 L22 20 L28 18 Z"
              fill="#72f2d4"
              stroke="#17213f"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
          {/* Radiating idea rays near finger tip */}
          <g className="fx-p fx-idea-rays">
            <path
              d="M78 7 L78 12 M92 15 L88 19 M95 29 L90 29"
              stroke="#ffbe2e"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    default:
      return null;
  }
}

export function AnimatedEmote({ emote, size = 'bubble', decorative = false }: Props) {
  return (
    <span className={`emote-stage emote-${emote.id}`} data-size={size}>
      <span className="emote-aura" aria-hidden="true" />
      <img
        className="emote-art"
        src={emote.image}
        alt={decorative ? '' : emote.label}
        draggable={false}
      />
      <EmoteParticles id={emote.id} />
    </span>
  );
}
