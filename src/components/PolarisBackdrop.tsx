import React from 'react';

export const PolarisMark: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="16"
      cy="16"
      r="11.5"
      stroke="currentColor"
      strokeOpacity="0.28"
      strokeWidth="1"
    />
    <path
      d="M16 2.5L18.1 13.9L29.5 16L18.1 18.1L16 29.5L13.9 18.1L2.5 16L13.9 13.9L16 2.5Z"
      fill="currentColor"
    />
    <path
      d="M16 9.5L17.4 14.6L22.5 16L17.4 17.4L16 22.5L14.6 17.4L9.5 16L14.6 14.6L16 9.5Z"
      fill="#60A5FA"
      fillOpacity="0.65"
    />
    <circle cx="16" cy="16" r="1.6" fill="#FFFFFF" />
  </svg>
);

/**
 * Fundo celestial/náutico extremamente sutil em toda a tela:
 * céu estrelado (Polaris), rosa dos ventos, navios e tênis com logo V.
 */
export const PolarisBackdrop: React.FC = () => (
  <div
    className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
    aria-hidden="true"
  >
    <div
      className="absolute -top-40 -right-32 w-[720px] h-[720px] rounded-full"
      style={{
        background:
          'radial-gradient(circle, rgba(37, 99, 235, 0.045) 0%, rgba(15, 23, 42, 0.015) 45%, rgba(248, 250, 252, 0) 72%)',
      }}
    />

    <svg
      viewBox="0 0 1440 860"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full opacity-[0.042] text-slate-900"
    >
      {/* Céu estrelado & Estrela Polar (Superior direito) */}
      <circle cx="1220" cy="190" r="120" stroke="currentColor" strokeWidth="1" />
      <circle
        cx="1220"
        cy="190"
        r="220"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeDasharray="4 7"
      />
      <circle cx="1220" cy="190" r="350" stroke="currentColor" strokeWidth="0.8" />
      <line
        x1="1220"
        y1="-20"
        x2="1220"
        y2="460"
        stroke="currentColor"
        strokeWidth="0.8"
      />
      <line
        x1="900"
        y1="190"
        x2="1440"
        y2="190"
        stroke="currentColor"
        strokeWidth="0.8"
      />
      <path
        d="M1220 106L1231 179L1304 190L1231 201L1220 274L1209 201L1136 190L1209 179L1220 106Z"
        stroke="currentColor"
        strokeWidth="1.2"
        fill="currentColor"
        fillOpacity="0.2"
      />

      {/* Rota náutica & constelações */}
      <path
        d="M-40 740C280 620 620 660 920 470C1060 380 1150 280 1220 190"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeDasharray="5 8"
      />
      <path
        d="M140 220L210 265L305 240L380 288"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeDasharray="3 5"
      />
      <path
        d="M140 212L142 218L148 220L142 222L140 228L138 222L132 220L138 218L140 212Z"
        fill="currentColor"
        fillOpacity="0.6"
      />
      <path
        d="M305 232L307 238L313 240L307 242L305 248L303 242L297 240L303 238L305 232Z"
        fill="currentColor"
        fillOpacity="0.6"
      />
      <path
        d="M680 165L682 172L689 174L682 176L680 183L678 176L671 174L678 172L680 165Z"
        fill="currentColor"
        fillOpacity="0.55"
      />
      <circle cx="210" cy="265" r="2" fill="currentColor" fillOpacity="0.55" />
      <circle cx="380" cy="288" r="2" fill="currentColor" fillOpacity="0.55" />

      {/* Navio cargueiro discreto (Inferior esquerdo) */}
      <g transform="translate(52, 650) scale(1.1)">
        <path
          d="M28 54V32H50V54M34 32V24H44V32M39 24V16"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="56" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="80" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="104" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="66" y="30" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="90" y="30" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <path
          d="M14 54H152L138 74H24L14 54Z"
          stroke="currentColor"
          strokeWidth="1.3"
          fill="currentColor"
          fillOpacity="0.08"
          strokeLinejoin="round"
        />
        <path
          d="M4 80C18 75 30 84 44 80C58 75 70 84 84 80C98 75 110 84 124 80C138 75 150 84 164 80"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </g>

      {/* Tênis clássico com logo V discreto (Inferior direito) */}
      <g transform="translate(1160, 635) rotate(-8) scale(1.12)">
        <path
          d="M16 58C16 42 20 26 26 16C34 22 46 24 56 18C68 30 88 42 126 46C148 48 164 56 164 68V76H14V64C14 61 15 59 16 58Z"
          stroke="currentColor"
          strokeWidth="1.4"
          fill="currentColor"
          fillOpacity="0.07"
          strokeLinejoin="round"
        />
        <path d="M14 68H164M14 76H164" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M66 26L74 22M75 33L83 29M85 39L93 35"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M58 41L74 63L94 37L87 37L74 54L65 41H58Z"
          fill="currentColor"
          fillOpacity="0.42"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  </div>
);

/**
 * Gravações em traço fino para a barra superior clara do POLARIS:
 * céu estrelado, navios cargueiros e tênis com logo V.
 */
export const TopHeaderPolarisEngravings: React.FC = () => (
  <div
    className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 1440 104"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full text-slate-900 opacity-[0.075]"
    >
      {/* Céu estrelado & constelação horizontal */}
      <path
        d="M170 28L235 48L310 24L390 42L470 20"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeDasharray="2 4"
      />
      <circle cx="170" cy="28" r="1.8" fill="currentColor" />
      <circle cx="235" cy="48" r="1.6" fill="currentColor" />
      <circle cx="310" cy="24" r="2" fill="currentColor" />
      <circle cx="390" cy="42" r="1.6" fill="currentColor" />
      <path
        d="M470 10L472.2 17.8L480 20L472.2 22.2L470 30L467.8 22.2L460 20L467.8 17.8L470 10Z"
        fill="currentColor"
        fillOpacity="0.65"
      />
      <path
        d="M915 16L917 22L923 24L917 26L915 32L913 26L907 24L913 22L915 16Z"
        fill="currentColor"
        fillOpacity="0.55"
      />
      <circle cx="760" cy="22" r="1.5" fill="currentColor" />
      <circle cx="1095" cy="30" r="1.7" fill="currentColor" />

      {/* Estrela Polar orbital sutil à direita */}
      <circle
        cx="1340"
        cy="34"
        r="44"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeDasharray="3 5"
      />
      <path
        d="M1340 4L1343.5 30.5L1370 34L1343.5 37.5L1340 64L1336.5 37.5L1310 34L1336.5 30.5L1340 4Z"
        stroke="currentColor"
        strokeWidth="1"
        fill="currentColor"
        fillOpacity="0.14"
      />

      {/* Navio cargueiro gravado no centro */}
      <g transform="translate(560, 18) scale(0.75)">
        <path
          d="M28 54V32H50V54M34 32V24H44V32M39 24V16"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="56" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="80" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="104" y="42" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="66" y="30" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <rect x="90" y="30" width="24" height="12" stroke="currentColor" strokeWidth="1.1" />
        <path
          d="M14 54H152L138 74H24L14 54Z"
          stroke="currentColor"
          strokeWidth="1.3"
          fill="currentColor"
          fillOpacity="0.08"
          strokeLinejoin="round"
        />
        <path
          d="M4 80C18 75 30 84 44 80C58 75 70 84 84 80C98 75 110 84 124 80C138 75 150 84 164 80"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </g>

      {/* Tênis clássico com logo V gravado */}
      <g transform="translate(960, 14) rotate(-6) scale(0.84)">
        <path
          d="M16 58C16 42 20 26 26 16C34 22 46 24 56 18C68 30 88 42 126 46C148 48 164 56 164 68V76H14V64C14 61 15 59 16 58Z"
          stroke="currentColor"
          strokeWidth="1.4"
          fill="currentColor"
          fillOpacity="0.08"
          strokeLinejoin="round"
        />
        <path d="M14 68H164M14 76H164" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M66 26L74 22M75 33L83 29M85 39L93 35"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M58 41L74 63L94 37L87 37L74 54L65 41H58Z"
          fill="currentColor"
          fillOpacity="0.48"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  </div>
);
