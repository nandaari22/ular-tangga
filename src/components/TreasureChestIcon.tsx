import React from 'react';

interface TreasureChestIconProps {
  className?: string;
  title?: string;
  'aria-label'?: string;
  'aria-hidden'?: boolean;
}

export const TreasureChestIcon: React.FC<TreasureChestIconProps> = ({
  className = 'w-4 h-4',
  title,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
}) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={ariaHidden ? undefined : 'img'}
      aria-label={ariaHidden ? undefined : ariaLabel}
      aria-hidden={ariaHidden}
    >
      {title ? <title>{title}</title> : null}
      {/* Arched Chest Lid */}
      <path
        d="M3.5 10.5C3.5 6.4 6.3 4.2 12 4.2C17.7 4.2 20.5 6.4 20.5 10.5H3.5Z"
        fill="#D97706"
        stroke="#78350F"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Chest Body */}
      <rect
        x="3.5"
        y="10.5"
        width="17"
        height="9.5"
        rx="2"
        fill="#B45309"
        stroke="#78350F"
        strokeWidth="1.6"
      />
      {/* Gold Vertical Trim Straps */}
      <rect x="6.5" y="4.9" width="2.2" height="14.9" fill="#FCD34D" />
      <rect x="15.3" y="4.9" width="2.2" height="14.9" fill="#FCD34D" />
      {/* Lid Seam Band */}
      <rect
        x="2.5"
        y="9.4"
        width="19"
        height="2.6"
        rx="1"
        fill="#FBBF24"
        stroke="#78350F"
        strokeWidth="1.3"
      />
      {/* Center Lock Clasp */}
      <rect
        x="10.1"
        y="8.7"
        width="3.8"
        height="4.8"
        rx="1"
        fill="#FEF08A"
        stroke="#78350F"
        strokeWidth="1.3"
      />
      <circle cx="12" cy="11.1" r="0.85" fill="#78350F" />
    </svg>
  );
};
