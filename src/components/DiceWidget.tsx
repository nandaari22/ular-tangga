import React, { useEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';

interface DiceWidgetProps {
  value: number;
  isRolling: boolean;
  disabled: boolean;
  playerName: string;
  isBotTurn: boolean;
  waitingMessage?: string;
  onRoll: () => void;
}

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 25],
    [72, 25],
    [28, 50],
    [72, 50],
    [28, 75],
    [72, 75],
  ],
};

// Target cube rotation (deg) so each face (1..6) faces straight toward the viewer
const FACE_ROTATIONS: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

const CUBE_FACES: Array<{ face: number; transform: string }> = [
  { face: 1, transform: 'rotateY(0deg) translateZ(30px)' },
  { face: 6, transform: 'rotateY(180deg) translateZ(30px)' },
  { face: 2, transform: 'rotateY(90deg) translateZ(30px)' },
  { face: 5, transform: 'rotateY(-90deg) translateZ(30px)' },
  { face: 3, transform: 'rotateX(90deg) translateZ(30px)' },
  { face: 4, transform: 'rotateX(-90deg) translateZ(30px)' },
];

export const DiceWidget: React.FC<DiceWidgetProps> = ({
  value,
  isRolling,
  disabled,
  playerName,
  isBotTurn,
  waitingMessage,
  onRoll,
}) => {
  const safeVal = value >= 1 && value <= 6 ? value : 1;
  const [rotation, setRotation] = useState<{ x: number; y: number; z: number }>(() => ({
    ...FACE_ROTATIONS[safeVal],
    z: 0,
  }));
  const [tossKey, setTossKey] = useState<number>(0);
  const prevRollingRef = useRef<boolean>(false);

  useEffect(() => {
    const target = FACE_ROTATIONS[safeVal] || FACE_ROTATIONS[1];
    const startedRolling = isRolling && !prevRollingRef.current;

    if (startedRolling) {
      setTossKey((k) => k + 1);
      setRotation((prev) => {
        const spinsX = (2 + Math.floor(Math.random() * 2)) * 360;
        const spinsY = (2 + Math.floor(Math.random() * 2)) * 360;
        const nextX = Math.ceil((prev.x - target.x) / 360) * 360 + target.x + spinsX;
        const nextY = Math.ceil((prev.y - target.y) / 360) * 360 + target.y + spinsY;
        const nextZ = prev.z + 360;
        return { x: nextX, y: nextY, z: nextZ };
      });
    } else if (!isRolling && !prevRollingRef.current) {
      // Sync cleanly on external reset without wild spin
      setRotation((prev) => ({
        x: Math.round((prev.x - target.x) / 360) * 360 + target.x,
        y: Math.round((prev.y - target.y) / 360) * 360 + target.y,
        z: prev.z,
      }));
    }

    prevRollingRef.current = isRolling;
  }, [isRolling, safeVal]);

  return (
    <div className="flex items-center gap-4">
      {/* 3D Perspective Dice Stage */}
      <div
        className="relative w-20 h-20 shrink-0 flex items-center justify-center select-none"
        style={{ perspective: '420px' }}
        aria-label={
          isRolling ? 'Dadu sedang dilempar' : `Dadu menunjukkan angka ${safeVal}`
        }
      >
        {/* Dynamic Ground Shadow */}
        <div
          key={`shadow-${tossKey}`}
          className={`absolute bottom-1 w-12 h-2.5 rounded-full bg-slate-900/30 blur-[3px] pointer-events-none ${
            isRolling ? 'animate-dice-shadow-toss' : 'opacity-25 scale-100'
          }`}
          aria-hidden="true"
        />

        {/* Toss Arc Wrapper */}
        <div
          key={`toss-${tossKey}`}
          className={isRolling ? 'animate-dice-toss' : ''}
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* 3D Cube */}
          <div
            className="relative w-[60px] h-[60px]"
            style={{
              transformStyle: 'preserve-3d',
              transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg) rotateZ(${rotation.z}deg)`,
              transition: isRolling
                ? 'transform 640ms cubic-bezier(0.16, 0.88, 0.28, 1)'
                : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* Internal Solid Core Planes so rounded corners never look hollow */}
            <div
              className="absolute inset-[2px] rounded-lg bg-slate-200 pointer-events-none"
              style={{ transform: 'rotateY(0deg)' }}
              aria-hidden="true"
            />
            <div
              className="absolute inset-[2px] rounded-lg bg-slate-300 pointer-events-none"
              style={{ transform: 'rotateY(90deg)' }}
              aria-hidden="true"
            />
            <div
              className="absolute inset-[2px] rounded-lg bg-slate-300 pointer-events-none"
              style={{ transform: 'rotateX(90deg)' }}
              aria-hidden="true"
            />

            {/* 6 Pip Faces */}
            {CUBE_FACES.map(({ face, transform }) => {
              const pips = PIP_POSITIONS[face];
              return (
                <div
                  key={face}
                  className="absolute inset-0 rounded-[11px] bg-gradient-to-br from-white via-slate-50 to-slate-100 border border-slate-300/90 shadow-[inset_0_1px_4px_rgba(15,23,42,0.08)] flex items-center justify-center"
                  style={{
                    transform,
                    backfaceVisibility: 'hidden',
                  }}
                >
                  <svg viewBox="0 0 100 100" className="w-full h-full">
                    {pips.map(([cx, cy], idx) => (
                      <circle
                        key={idx}
                        cx={cx}
                        cy={cy}
                        r={face === 1 ? 11.5 : 8.5}
                        fill={face === 1 ? '#DC2626' : '#0F172A'}
                      />
                    ))}
                  </svg>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={onRoll}
          disabled={disabled}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap"
        >
          <Dices className="w-4 h-4 shrink-0" />
          <span>
            {isBotTurn
              ? `${playerName} sedang bermain...`
              : isRolling
                ? 'Mengocok dadu...'
                : 'Lempar Dadu'}
          </span>
        </button>
        <p className="mt-1.5 text-xs text-slate-500 truncate">
          {isBotTurn
            ? waitingMessage || 'Giliran komputer berjalan otomatis'
            : 'Tekan tombol atau Spasi untuk melempar'}
        </p>
      </div>
    </div>
  );
};

