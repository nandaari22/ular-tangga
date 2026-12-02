import React from 'react';
import { PlayerTokenShape } from '../types/game';

interface PlayerTokenIconProps {
  shape: PlayerTokenShape;
  colorHex: string;
  size?: number;
  className?: string;
}

export const PlayerTokenIcon: React.FC<PlayerTokenIconProps> = ({
  shape,
  colorHex,
  size = 24,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {shape === 'circle' && (
        <>
          <circle cx="16" cy="16" r="12" fill={colorHex} stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="12.5" cy="12" r="3" fill="#FFFFFF" fillOpacity="0.35" />
        </>
      )}
      {shape === 'triangle' && (
        <>
          <path
            d="M16 4L28 26H4L16 4Z"
            fill={colorHex}
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M16 10L20.5 21H11.5L16 10Z" fill="#FFFFFF" fillOpacity="0.25" />
        </>
      )}
      {shape === 'square' && (
        <>
          <rect
            x="5"
            y="5"
            width="22"
            height="22"
            rx="4"
            fill={colorHex}
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
          <rect x="9" y="9" width="6" height="6" rx="1.5" fill="#FFFFFF" fillOpacity="0.3" />
        </>
      )}
      {shape === 'diamond' && (
        <>
          <path
            d="M16 3L29 16L16 29L3 16L16 3Z"
            fill={colorHex}
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M16 9L21 16L16 23L11 16L16 9Z" fill="#FFFFFF" fillOpacity="0.28" />
        </>
      )}
      {shape === 'star' && (
        <>
          <path
            d="M16 3.5L19.7 11.1L28 12.3L22 18.1L23.4 26.4L16 22.5L8.6 26.4L10 18.1L4 12.3L12.3 11.1L16 3.5Z"
            fill={colorHex}
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="16" r="3" fill="#FFFFFF" fillOpacity="0.3" />
        </>
      )}
      {shape === 'hexagon' && (
        <>
          <path
            d="M16 3.5L27 9.8V22.2L16 28.5L5 22.2V9.8L16 3.5Z"
            fill={colorHex}
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M16 9.5L21.5 12.7V19.3L16 22.5L10.5 19.3V12.7L16 9.5Z"
            fill="#FFFFFF"
            fillOpacity="0.25"
          />
        </>
      )}
    </svg>
  );
};
