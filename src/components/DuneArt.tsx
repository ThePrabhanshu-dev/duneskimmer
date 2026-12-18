import { useId } from 'react';
import type { Trail } from '../game/types';

/** Full-bleed desert poster used behind the main menu. */
export function MenuBackdrop() {
  return (
    <div className="menu-backdrop" aria-hidden="true">
      <svg
        className="menu-backdrop-svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMax slice"
        role="presentation"
      >
        <defs>
          <radialGradient id="mb-sun-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffd98a" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#ff8a4d" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ff6b4a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="mb-sun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff4d6" />
            <stop offset="48%" stopColor="#ffc66d" />
            <stop offset="100%" stopColor="#ff6d4a" />
          </linearGradient>
          <linearGradient id="mb-dune-a" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8f4559" />
            <stop offset="100%" stopColor="#3b1d44" />
          </linearGradient>
          <linearGradient id="mb-dune-b" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5c2b4d" />
            <stop offset="100%" stopColor="#2a1534" />
          </linearGradient>
          <linearGradient id="mb-dune-c" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2b1534" />
            <stop offset="100%" stopColor="#170e22" />
          </linearGradient>
          <radialGradient id="mb-dot-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff3df" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#ffcf7a" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#ffcf7a" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* stars */}
        <g fill="#ffe9cc">
          <circle cx="140" cy="118" r="1.6" opacity="0.7" />
          <circle cx="292" cy="72" r="1.2" opacity="0.5" />
          <circle cx="430" cy="156" r="1.5" opacity="0.6" />
          <circle cx="598" cy="90" r="1.1" opacity="0.45" />
          <circle cx="742" cy="140" r="1.7" opacity="0.65" />
          <circle cx="912" cy="70" r="1.2" opacity="0.5" />
          <circle cx="1210" cy="104" r="1.6" opacity="0.7" />
          <circle cx="1350" cy="176" r="1.2" opacity="0.5" />
          <circle cx="1130" cy="52" r="1.1" opacity="0.5" />
          <circle cx="70" cy="220" r="1.2" opacity="0.4" />
        </g>

        {/* sun */}
        <circle cx="1050" cy="330" r="380" fill="url(#mb-sun-glow)" />
        <circle cx="1050" cy="330" r="252" fill="none" stroke="#ffe9cc" strokeOpacity="0.16" strokeWidth="1.5" strokeDasharray="2 12" />
        <circle cx="1050" cy="330" r="314" fill="none" stroke="#ffe9cc" strokeOpacity="0.1" strokeWidth="1.2" />
        <circle cx="1050" cy="330" r="176" fill="url(#mb-sun)" />
        <path d="M880 372c104 26 232 26 340 0" fill="none" stroke="#ff8a5c" strokeOpacity="0.35" strokeWidth="2" />

        {/* far ridge */}
        <path
          d="M0 566 96 512 172 548 262 468 356 540 452 498 548 552 664 484 780 548 878 512 990 552 1118 486 1238 542 1348 504 1440 548V900H0Z"
          fill="#4c2454"
          opacity="0.9"
        />
        <path
          d="M0 610 160 560 300 600 470 548 660 606 860 560 1040 604 1240 556 1440 598V900H0Z"
          fill="#3a1b44"
          opacity="0.92"
        />

        {/* dunes */}
        <path
          d="M0 648C210 568 420 626 650 666 890 708 1080 594 1440 626V900H0Z"
          fill="url(#mb-dune-a)"
        />
        <path
          d="M0 742C256 668 506 768 764 756 1038 744 1210 664 1440 704V900H0Z"
          fill="url(#mb-dune-b)"
        />

        {/* glowing trail */}
        <path
          d="M420 900C560 812 760 802 920 752 1030 716 1110 676 1200 652"
          fill="none"
          stroke="#ffd166"
          strokeOpacity="0.22"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          className="backdrop-trail"
          d="M420 900C560 812 760 802 920 752 1030 716 1110 676 1200 652"
          fill="none"
          stroke="#ffe3a1"
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        {/* tiny skimmer riding the trail */}
        <g>
          <animateMotion
            dur="26s"
            repeatCount="indefinite"
            rotate="auto"
            path="M420 900C560 812 760 802 920 752 1030 716 1110 676 1200 652"
          />
          <circle r="34" fill="url(#mb-dot-glow)" />
          <path d="M-22 5 20 0 10 9-14 11Z" fill="#fff3df" />
          <path d="M-3 2 1-28 17-2Z" fill="#ff8a4d" />
          <circle cx="9" cy="-3" r="3.4" fill="#fff3df" />
        </g>

        <path
          d="M0 846C300 766 560 866 860 836 1120 810 1280 766 1440 806V900H0Z"
          fill="url(#mb-dune-c)"
        />

        {/* sunstones scattered on the sand */}
        <g fill="#ffe08a">
          <path d="m246 774 5 7-5 12-5-12Z" opacity="0.85" />
          <path d="m286 790 4 6-4 9-4-9Z" opacity="0.6" />
          <path d="m1012 782 5 7-5 11-5-11Z" opacity="0.8" />
          <path d="m1054 800 3.5 5-3.5 8-3.5-8Z" opacity="0.55" />
        </g>
      </svg>
      <div className="menu-backdrop-shade" />
    </div>
  );
}

/** Small procedural landscape for each trail card, tinted by the trail palette. */
export function TrailArt({ trail, className = '' }: { trail: Trail; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const p = trail.palette;
  return (
    <svg
      className={`trail-art ${className}`}
      viewBox="0 0 640 260"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.skyTop} />
          <stop offset="62%" stopColor={p.skyHorizon} />
          <stop offset="100%" stopColor={p.skyBottom} />
        </linearGradient>
        <radialGradient id={`${uid}sun`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={p.sunDisc} stopOpacity="0.95" />
          <stop offset="35%" stopColor={p.sunColor} stopOpacity="0.55" />
          <stop offset="100%" stopColor={p.sunColor} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}duneA`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.dune} />
          <stop offset="100%" stopColor={p.duneDeep} />
        </linearGradient>
        <linearGradient id={`${uid}duneB`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.duneDeep} />
          <stop offset="100%" stopColor={p.rockDeep} />
        </linearGradient>
      </defs>

      <rect width="640" height="260" fill={`url(#${uid}sky)`} />

      {p.stars > 0.2 && (
        <g fill="#fff2dd" opacity={Math.min(1, p.stars)}>
          <circle cx="62" cy="34" r="1.5" />
          <circle cx="138" cy="62" r="1.1" />
          <circle cx="212" cy="26" r="1.6" />
          <circle cx="292" cy="54" r="1" />
          <circle cx="48" cy="92" r="1" />
          <circle cx="560" cy="40" r="1.4" />
          <circle cx="606" cy="84" r="1.1" />
        </g>
      )}
      {p.aurora > 0.2 && (
        <g opacity={p.aurora} fill="none" strokeLinecap="round">
          <path d="M70 118c80-58 150-22 224-52s158-6 260 28" stroke={p.auroraA} strokeWidth="16" opacity="0.3" />
          <path d="M120 140c70-34 140-20 210-40s150 0 230 22" stroke={p.auroraB} strokeWidth="12" opacity="0.26" />
        </g>
      )}

      <circle cx="462" cy="124" r="150" fill={`url(#${uid}sun)`} />
      {p.planet && (
        <g transform="translate(126 76) rotate(-16)" opacity="0.8">
          <ellipse rx="52" ry="13" fill="none" stroke={p.mountainFar} strokeWidth="6" opacity="0.7" />
          <circle r="34" fill={p.planet.colors[1]} />
          <circle r="34" fill={p.planet.colors[0]} opacity="0.35" transform="translate(-12 -12)" />
        </g>
      )}
      <circle cx="462" cy="124" r="62" fill={p.sunDisc} />
      <path d="M398 138c40 12 90 12 130 0" fill="none" stroke={p.sunColor} strokeWidth="3" opacity="0.5" />

      <path
        d="M0 176 56 150 112 168 176 138 246 166 310 146 384 170 452 148 520 168 584 146 640 164V260H0Z"
        fill={p.mountainFar}
        opacity="0.85"
      />
      <path
        d="M0 196 80 176 150 194 240 168 330 196 420 172 520 196 600 174 640 190V260H0Z"
        fill={p.mountainNear}
        opacity="0.9"
      />

      <path d="M0 206C110 178 210 210 320 222 440 234 540 190 640 198V260H0Z" fill={`url(#${uid}duneA)`} />
      <path d="M0 238C140 212 260 240 380 242 480 244 560 222 640 228V260H0Z" fill={`url(#${uid}duneB)`} />

      {/* winding trail with stones */}
      <path
        d="M96 260C170 236 250 246 316 226 372 208 410 190 452 176"
        fill="none"
        stroke={p.rail}
        strokeOpacity="0.3"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d="M96 260C170 236 250 246 316 226 372 208 410 190 452 176"
        fill="none"
        stroke={p.rail}
        strokeWidth="3"
        strokeDasharray="3 12"
        strokeLinecap="round"
      />
      <g fill={p.crystal}>
        <path d="m252 228 5 7-5 12-5-12Z" />
        <path d="m290 224 4 6-4 10-4-10Z" />
        <path d="m334 212 5 7-5 12-5-12Z" />
        <path d="m370 200 4 6-4 10-4-10Z" opacity="0.85" />
      </g>
      <g fill={p.rockDeep} opacity="0.92">
        <path d="M418 214c10-18 24-18 34 0l6 20h-48Z" />
        <path d="M548 188c8-26 22-26 30 0l5 26h-40Z" />
      </g>
      <circle cx="478" cy="170" r="14" fill="none" stroke={p.hoop} strokeWidth="3.5" opacity="0.9" />

      <rect x="0" y="0" width="640" height="260" fill="none" />
    </svg>
  );
}
