import React, { useMemo } from 'react';
import { Bomb, Flag } from 'lucide-react';
import {
  BOARD_LINKS,
  BONUS_TILES,
  getTileCoords,
  getVisualGridTiles,
} from '../data/boardConfig';
import { BoardLink, Player } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';
import { TreasureChestIcon } from './TreasureChestIcon';

interface GameBoardProps {
  players: Player[];
  currentPlayerIndex: number;
  bombTiles: number[];
  bonusTiles?: number[];
  boardLinks?: BoardLink[];
  shiftedLinkIds?: string[];
  highlightedTile?: number | null;
  explodingBombTile?: number | null;
}

function buildLadderGeometry(link: BoardLink) {
  const start = getTileCoords(link.from);
  const end = getTileCoords(link.to);
  const x1 = start.xPct * 10;
  const y1 = start.yPct * 10;
  const x2 = end.xPct * 10;
  const y2 = end.yPct * 10;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  // Perpendicular vector
  const px = -uy;
  const py = ux;

  const halfWidth = 15;
  // Shorten slightly at ends so numbers remain clear
  const pad = 18;
  const sx = x1 + ux * pad;
  const sy = y1 + uy * pad;
  const ex = x2 - ux * pad;
  const ey = y2 - uy * pad;

  const rail1 = {
    x1: sx + px * halfWidth,
    y1: sy + py * halfWidth,
    x2: ex + px * halfWidth,
    y2: ey + py * halfWidth,
  };
  const rail2 = {
    x1: sx - px * halfWidth,
    y1: sy - py * halfWidth,
    x2: ex - px * halfWidth,
    y2: ey - py * halfWidth,
  };

  const usableLen = Math.max(40, len - pad * 2);
  const rungCount = Math.max(3, Math.floor(usableLen / 34));
  const rungs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (let i = 1; i <= rungCount; i++) {
    const t = i / (rungCount + 1);
    const cx = sx + (ex - sx) * t;
    const cy = sy + (ey - sy) * t;
    rungs.push({
      x1: cx + px * halfWidth,
      y1: cy + py * halfWidth,
      x2: cx - px * halfWidth,
      y2: cy - py * halfWidth,
    });
  }

  return { rail1, rail2, rungs, start: { x: x1, y: y1 }, end: { x: x2, y: y2 } };
}

function buildSnakeGeometry(link: BoardLink, index: number) {
  const start = getTileCoords(link.from); // Head (higher tile)
  const end = getTileCoords(link.to); // Tail (lower tile)
  const x1 = start.xPct * 10;
  const y1 = start.yPct * 10;
  const x2 = end.xPct * 10;
  const y2 = end.yPct * 10;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const px = -dy / len;
  const py = dx / len;

  const waveAmp = Math.min(72, Math.max(36, len * 0.2));
  const dir = index % 2 === 0 ? 1 : -1;

  const c1x = x1 + dx * 0.32 + px * waveAmp * dir;
  const c1y = y1 + dy * 0.32 + py * waveAmp * dir;
  const c2x = x1 + dx * 0.68 - px * waveAmp * dir;
  const c2y = y1 + dy * 0.68 - py * waveAmp * dir;

  const path = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
  const angleDeg = (Math.atan2(c1y - y1, c1x - x1) * 180) / Math.PI;

  return {
    path,
    head: { x: x1, y: y1, angleDeg },
    tail: { x: x2, y: y2 },
  };
}

export const GameBoard: React.FC<GameBoardProps> = ({
  players,
  currentPlayerIndex,
  bombTiles,
  bonusTiles = BONUS_TILES,
  boardLinks = BOARD_LINKS,
  shiftedLinkIds = [],
  highlightedTile,
  explodingBombTile,
}) => {
  const tiles = useMemo(() => getVisualGridTiles(), []);
  const ladders = useMemo(
    () =>
      boardLinks
        .filter((l) => l.type === 'ladder')
        .map((l) => ({
          link: l,
          geom: buildLadderGeometry(l),
        })),
    [boardLinks]
  );
  const snakes = useMemo(
    () =>
      boardLinks
        .filter((l) => l.type === 'snake')
        .map((l, idx) => ({
          link: l,
          geom: buildSnakeGeometry(l, idx),
        })),
    [boardLinks]
  );

  // Group players by tile so overlapping tokens offset neatly
  const playersByTile = useMemo(() => {
    const map = new Map<number, Array<{ player: Player; idx: number }>>();
    players.forEach((p, idx) => {
      const list = map.get(p.position) || [];
      list.push({ player: p, idx });
      map.set(p.position, list);
    });
    return map;
  }, [players]);

  const explodingCoord = explodingBombTile ? getTileCoords(explodingBombTile) : null;

  return (
    <div
      className={`relative w-full max-w-[660px] mx-auto aspect-square bg-slate-900 p-2 sm:p-3 rounded-2xl shadow-md border border-slate-800 select-none ${
        explodingBombTile ? 'animate-board-shake' : ''
      }`}
    >
      <div className="relative w-full h-full rounded-xl overflow-hidden bg-white border border-slate-300">
        {/* 10x10 Tile Grid */}
        <div className="grid grid-cols-10 grid-rows-10 w-full h-full">
          {tiles.map((cell) => {
            const isCheckerAlt = (cell.row + cell.col) % 2 === 1;
            const linkStart = boardLinks.find((l) => l.from === cell.tile);
            const isBonus = bonusTiles.includes(cell.tile);
            const isBomb = bombTiles.includes(cell.tile);
            const isStart = cell.tile === 1;
            const isFinish = cell.tile === 100;
            const isHighlighted = highlightedTile === cell.tile;

            let bgClass = isCheckerAlt ? 'bg-slate-100/90' : 'bg-white';
            if (isStart) bgClass = 'bg-sky-50';
            if (isFinish) bgClass = 'bg-gradient-to-br from-amber-50 to-amber-100/90';
            if (isBonus) bgClass = 'bg-indigo-50/70';
            if (isBomb) bgClass = 'bg-rose-50/85';

            return (
              <div
                key={cell.tile}
                className={`relative border-[0.5px] border-slate-200/90 flex flex-col justify-between p-0.5 sm:p-1 transition-colors duration-150 ${bgClass} ${
                  isHighlighted
                    ? isBomb
                      ? 'ring-2 ring-inset ring-rose-600 bg-rose-100'
                      : 'ring-2 ring-inset ring-indigo-500 bg-indigo-100/80'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-0.5">
                  <span
                    className={`font-math text-[10px] sm:text-xs font-semibold leading-none tabular-nums ${
                      isFinish
                        ? 'text-amber-800'
                        : isStart
                          ? 'text-sky-800'
                          : isBomb
                            ? 'text-rose-900'
                            : 'text-slate-700'
                    }`}
                  >
                    {cell.tile}
                  </span>

                  {linkStart?.type === 'ladder' && (
                    <span
                      className="text-[9px] sm:text-[10px] font-bold leading-none text-emerald-700"
                      title={`Tangga ke petak ${linkStart.to}`}
                    >
                      ↑{linkStart.to}
                    </span>
                  )}
                  {linkStart?.type === 'snake' && (
                    <span
                      className="text-[9px] sm:text-[10px] font-bold leading-none text-red-700"
                      title={`Ular ke petak ${linkStart.to}`}
                    >
                      ↓{linkStart.to}
                    </span>
                  )}
                  {isBonus && (
                    <TreasureChestIcon
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                      title="Kotak Harta Karun (Tantangan Soal)"
                      aria-label="Kotak Harta Karun"
                    />
                  )}
                  {isBomb && (
                    <Bomb
                      className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-700 shrink-0"
                      aria-label="Petak Bom"
                    />
                  )}
                  {isFinish && (
                    <Flag
                      className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-700 shrink-0"
                      aria-label="Petak Finis 100"
                    />
                  )}
                </div>

                {isStart && (
                  <span className="text-[8px] sm:text-[9px] font-semibold uppercase tracking-tight text-sky-700 leading-none">
                    Mulai
                  </span>
                )}
                {isFinish && (
                  <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-tight text-amber-800 leading-none">
                    Finis
                  </span>
                )}
                {isBomb && (
                  <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-tight text-rose-800 leading-none">
                    Bom
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Exploding Bomb Overlay (1s duration) */}
        {explodingCoord && (
          <div
            key={explodingBombTile}
            style={{
              left: `${explodingCoord.xPct}%`,
              top: `${explodingCoord.yPct}%`,
            }}
            className="animate-bomb-burst absolute z-40 pointer-events-none flex flex-col items-center justify-center"
            role="status"
            aria-label={`Bom meledak di petak ${explodingBombTile}`}
          >
            <svg
              viewBox="0 0 80 80"
              className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-md"
              aria-hidden="true"
            >
              {/* Outer shockwave */}
              <circle cx="40" cy="40" r="34" fill="#FEF2F2" fillOpacity="0.85" stroke="#DC2626" strokeWidth="2.5" strokeDasharray="6 4" />
              {/* Starburst explosion rays */}
              <polygon
                points="40,4 47,22 65,12 56,30 76,36 58,45 70,63 50,56 44,76 35,57 17,67 25,48 5,42 23,33 12,15 31,23"
                fill="#F59E0B"
                stroke="#B91C1C"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Inner fiery core */}
              <polygon
                points="40,16 45,29 58,24 51,36 63,42 50,46 54,59 42,51 35,62 32,48 19,52 27,40 16,32 29,30 25,18 36,27"
                fill="#DC2626"
              />
              <circle cx="40" cy="40" r="9" fill="#FEF08A" />
            </svg>
          </div>
        )}

        {/* Precision SVG Overlay for Ladders & Snakes */}
        <svg
          viewBox="0 0 1000 1000"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <filter id="board-shadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0F172A" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Ladders */}
          {ladders.map(({ link, geom }) => {
            const isShifted = shiftedLinkIds.includes(link.id);
            return (
              <g key={link.id} filter="url(#board-shadow)" opacity={isShifted ? 1 : 0.88}>
                {isShifted && (
                  <>
                    <line
                      x1={geom.rail1.x1}
                      y1={geom.rail1.y1}
                      x2={geom.rail1.x2}
                      y2={geom.rail1.y2}
                      stroke="#F59E0B"
                      strokeWidth="13"
                      strokeLinecap="round"
                      opacity="0.55"
                    />
                    <line
                      x1={geom.rail2.x1}
                      y1={geom.rail2.y1}
                      x2={geom.rail2.x2}
                      y2={geom.rail2.y2}
                      stroke="#F59E0B"
                      strokeWidth="13"
                      strokeLinecap="round"
                      opacity="0.55"
                    />
                  </>
                )}
                {/* Rungs */}
                {geom.rungs.map((r, i) => (
                  <line
                    key={i}
                    x1={r.x1}
                    y1={r.y1}
                    x2={r.x2}
                    y2={r.y2}
                    stroke="#059669"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                ))}
                {/* Outer Rails */}
                <line
                  x1={geom.rail1.x1}
                  y1={geom.rail1.y1}
                  x2={geom.rail1.x2}
                  y2={geom.rail1.y2}
                  stroke="#047857"
                  strokeWidth="7.5"
                  strokeLinecap="round"
                />
                <line
                  x1={geom.rail2.x1}
                  y1={geom.rail2.y1}
                  x2={geom.rail2.x2}
                  y2={geom.rail2.y2}
                  stroke="#047857"
                  strokeWidth="7.5"
                  strokeLinecap="round"
                />
                {/* Subtle highlight on rails */}
                <line
                  x1={geom.rail1.x1}
                  y1={geom.rail1.y1}
                  x2={geom.rail1.x2}
                  y2={geom.rail1.y2}
                  stroke="#A7F3D0"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <line
                  x1={geom.rail2.x1}
                  y1={geom.rail2.y1}
                  x2={geom.rail2.x2}
                  y2={geom.rail2.y2}
                  stroke="#A7F3D0"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* Snakes */}
          {snakes.map(({ link, geom }) => {
            const isShifted = shiftedLinkIds.includes(link.id);
            return (
              <g key={link.id} filter="url(#board-shadow)" opacity={isShifted ? 1 : 0.88}>
                {isShifted && (
                  <path
                    d={geom.path}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="24"
                    strokeLinecap="round"
                    opacity="0.55"
                  />
                )}
                {/* Snake Outer Body */}
                <path
                  d={geom.path}
                  fill="none"
                  stroke="#991B1B"
                  strokeWidth="17"
                  strokeLinecap="round"
                />
                {/* Snake Inner Pattern */}
                <path
                  d={geom.path}
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="11"
                  strokeLinecap="round"
                />
                <path
                  d={geom.path}
                  fill="none"
                  stroke="#FCA5A5"
                  strokeWidth="4"
                  strokeDasharray="10 14"
                  strokeLinecap="round"
                />
                {/* Tail tip */}
                <circle cx={geom.tail.x} cy={geom.tail.y} r="6" fill="#991B1B" />
                {/* Snake Head */}
                <g
                  transform={`translate(${geom.head.x}, ${geom.head.y}) rotate(${geom.head.angleDeg})`}
                >
                  {/* Forked tongue */}
                  <path
                    d="M -14 0 L -23 -3 M -14 0 L -23 3"
                    stroke="#DC2626"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <ellipse cx="0" cy="0" rx="14" ry="11" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="2" />
                  <circle cx="-4" cy="-5" r="3" fill="#FFFFFF" />
                  <circle cx="-4" cy="5" r="3" fill="#FFFFFF" />
                  <circle cx="-5" cy="-5" r="1.4" fill="#0F172A" />
                  <circle cx="-5" cy="5" r="1.4" fill="#0F172A" />
                </g>
              </g>
            );
          })}
        </svg>

        {/* Player Tokens Layer */}
        <div className="absolute inset-0 pointer-events-none">
          {players.map((player, idx) => {
            const coord = getTileCoords(player.position);
            const tileOccupants = playersByTile.get(player.position) || [];
            const slotIdx = tileOccupants.findIndex((o) => o.idx === idx);
            const count = tileOccupants.length;

            // Offset cleanly when multiple tokens (up to 10) share a tile
            let offsetX = 0;
            let offsetY = 0;
            if (count === 2) {
              offsetX = slotIdx === 0 ? -1.8 : 1.8;
            } else if (count >= 3 && count <= 4) {
              const colSlot = slotIdx % 2 === 0 ? -1.8 : 1.8;
              const rowSlot = slotIdx < 2 ? -1.8 : 1.8;
              offsetX = colSlot;
              offsetY = rowSlot;
            } else if (count >= 5) {
              const angle = (2 * Math.PI * slotIdx) / count - Math.PI / 2;
              const radius = count >= 8 ? 2.75 : 2.35;
              offsetX = Number((Math.cos(angle) * radius).toFixed(2));
              offsetY = Number((Math.sin(angle) * radius).toFixed(2));
            }

            const isCurrent = idx === currentPlayerIndex;
            const tokenSize = count >= 5 ? 17 : count > 1 ? 22 : 28;

            return (
              <div
                key={player.id}
                style={{
                  left: `${coord.xPct + offsetX}%`,
                  top: `${coord.yPct + offsetY}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute transition-all duration-200 ease-out flex items-center justify-center ${
                  isCurrent ? 'z-30 scale-115' : 'z-20 scale-95'
                }`}
              >
                {isCurrent && (
                  <span
                    className="absolute -inset-1 rounded-full border-2 border-slate-900/75 bg-white/40"
                    aria-hidden="true"
                  />
                )}
                <PlayerTokenIcon
                  shape={player.shape}
                  colorHex={player.colorHex}
                  size={tokenSize}
                  className="drop-shadow-sm"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
