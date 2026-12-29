// Crisp custom SVG badges & arcade emblems for Chess Arcade (consistent stroke weight, zero raw emoji)

export function ChessArcadeLogo() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      {/* Crowned Cartoon Pawn Mascot */}
      <svg
        width="38"
        height="40"
        viewBox="0 0 42 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
        aria-hidden="true"
      >
        {/* Sparkles */}
        <path d="M5 10L6.5 13L9.5 14.5L6.5 16L5 19L3.5 16L0.5 14.5L3.5 13L5 10Z" fill="#FFE066" />
        <path d="M37 15L38 17L40 18L38 19L37 21L36 19L34 18L36 17L37 15Z" fill="#52C8FA" />
        <circle cx="34" cy="7" r="1.5" fill="#FFE066" />

        {/* Gold Crown */}
        <path
          d="M13 13L11.5 5.5L17 9L21 3.5L25 9L30.5 5.5L29 13H13Z"
          fill="#F9C63E"
          stroke="#141E2E"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="21" cy="10.2" r="1.5" fill="#E53C38" />

        {/* Pawn Head */}
        <circle
          cx="21"
          cy="19"
          r="6.2"
          fill="#F7EED8"
          stroke="#141E2E"
          strokeWidth="2.2"
        />
        {/* Cute eyes */}
        <circle cx="19" cy="18.6" r="1.1" fill="#141E2E" />
        <circle cx="23" cy="18.6" r="1.1" fill="#141E2E" />
        <path d="M19.4 21.4C20.3 22.3 21.7 22.3 22.6 21.4" stroke="#141E2E" strokeWidth="1.5" strokeLinecap="round" />

        {/* Pawn Collar */}
        <rect
          x="14.5"
          y="24.5"
          width="13"
          height="3.4"
          rx="1.7"
          fill="#F2E2BF"
          stroke="#141E2E"
          strokeWidth="2"
        />

        {/* Pawn Body & Base */}
        <path
          d="M15.8 28L12.5 36.5H29.5L26.2 28H15.8Z"
          fill="#F7EED8"
          stroke="#141E2E"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <rect
          x="10.5"
          y="36"
          width="21"
          height="4.5"
          rx="2.2"
          fill="#EBD8B2"
          stroke="#141E2E"
          strokeWidth="2.2"
        />
      </svg>

      <span>Chess <b>Larpers</b></span>
    </div>
  );
}

export function GoldCoinIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#F5A623" stroke="#7A4806" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="7.4" fill="#FFD449" stroke="#D98213" strokeWidth="1.2" />
      <path
        d="M12 7.5V16.5M9.5 10.2C9.5 9.1 10.6 8.5 12 8.5C13.4 8.5 14.4 9.1 14.4 10.1C14.4 11.1 13.4 11.6 12 11.9C10.6 12.2 9.5 12.8 9.5 13.9C9.5 15 10.6 15.6 12 15.6C13.4 15.6 14.5 15 14.5 13.9"
        stroke="#A45E08"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BlueGemIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.5 4.5H17.5L22 9.8L12 20.5L2 9.8L6.5 4.5Z"
        fill="#39B9F8"
        stroke="#0D4B7A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M6.5 4.5L9 9.8L12 20.5L15 9.8L17.5 4.5" stroke="#9BE2FF" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M2 9.8H22" stroke="#9BE2FF" strokeWidth="1.2" />
      <path d="M9 9.8L12 4.5L15 9.8H9Z" fill="#A6E6FF" fillOpacity="0.65" />
    </svg>
  );
}

export function GoldCrownIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 22L2.5 8L11.5 14L18 4L24.5 14L33.5 8L32 22H4Z"
        fill="url(#crownGold)"
        stroke="#5E3704"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect x="4" y="21.5" width="28" height="4.5" rx="2" fill="#D98B15" stroke="#5E3704" strokeWidth="2" />
      <circle cx="18" cy="16.5" r="2.1" fill="#FFF3B0" />
      <circle cx="10.5" cy="17.5" r="1.4" fill="#FFE07D" />
      <circle cx="25.5" cy="17.5" r="1.4" fill="#FFE07D" />
      <defs>
        <linearGradient id="crownGold" x1="18" y1="4" x2="18" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE56E" />
          <stop offset="1" stopColor="#EE9B1B" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function GoldRankCrest({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L19.5 5.5V12C19.5 16.5 16.3 19.9 12 21.5C7.7 19.9 4.5 16.5 4.5 12V5.5L12 2.5Z"
        fill="#F5B82E"
        stroke="#6B4205"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M12 6.5L13.5 9.8L17 10.2L14.4 12.6L15.1 16L12 14.3L8.9 16L9.6 12.6L7 10.2L10.5 9.8L12 6.5Z"
        fill="#FFF3B0"
      />
    </svg>
  );
}

export function IronShieldCrest({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L19.5 5.5V12C19.5 16.5 16.3 19.9 12 21.5C7.7 19.9 4.5 16.5 4.5 12V5.5L12 2.5Z"
        fill="#8A9BB0"
        stroke="#273549"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 5V19" stroke="#C5D2E0" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7.5 10H16.5" stroke="#C5D2E0" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function WinStreakFlameIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.5 2.5C12.5 2.5 17.5 6.8 17.5 12.4C17.5 16.4 14.9 19.8 11.8 20.5C8.1 20.2 5.5 17.2 5.5 13.4C5.5 10.2 7.3 7.7 9 6.2C8.7 8.4 9.7 9.6 10.6 10.2C10.1 7.4 11 4.4 12.5 2.5Z"
        fill="#FF8C24"
        stroke="#6B2804"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 11.2C12.2 11.2 14.5 13.2 14.5 15.6C14.5 17.4 13.3 18.8 11.8 19C10.1 18.8 9 17.5 9 15.8C9 14.2 10.2 12.6 12.2 11.2Z"
        fill="#FFE059"
      />
    </svg>
  );
}
