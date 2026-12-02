import React from 'react';
import { Bomb, Flag, LogOut, RotateCcw, Trophy } from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  TOPIC_LABELS,
  TOPIC_SHORT_LABELS,
} from '../data/boardConfig';
import { DifficultyLevel, Player, TopicCategory } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';
import { TreasureChestIcon } from './TreasureChestIcon';

interface VictoryModalProps {
  winner: Player;
  players: Player[];
  topic: TopicCategory;
  difficulty: DifficultyLevel;
  onPlayAgain: () => void;
  onViewStats: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  onLeaveRoom?: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  winner,
  players,
  topic,
  difficulty,
  onPlayAgain,
  onViewStats,
  isOnline = false,
  isHost = true,
  onLeaveRoom,
}) => {
  const sorted = [...players].sort((a, b) => {
    if (b.position !== a.position) return b.position - a.position;
    return b.score - a.score;
  });

  const statsButtonLabel =
    topic === 'all'
      ? 'Lihat Statistik Permainan'
      : `Lihat Statistik ${TOPIC_SHORT_LABELS[topic]}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-100 to-amber-200 border border-amber-300/80 text-amber-800 mx-auto flex items-center justify-center shadow-xs">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Finis Petak 100 Tercapai</span>
          </div>
          <h2
            id="victory-title"
            className="font-display text-2xl sm:text-3xl font-bold text-slate-900"
          >
            {winner.name} Menang!
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Berhasil tiba tepat di <strong className="text-slate-900">Petak 100</strong> dengan total{' '}
            <span className="font-math font-bold text-indigo-700">{winner.score} poin</span>.
          </p>
          <p className="text-xs text-slate-500">
            Materi: <span className="font-medium text-slate-700">{TOPIC_LABELS[topic]}</span>{' '}
            <span aria-hidden="true">·</span> Level{' '}
            <span className="font-medium text-slate-700">{DIFFICULTY_LABELS[difficulty]}</span>
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {sorted.map((p, idx) => {
            const totalQ = p.correctCount + p.wrongCount;
            const acc = totalQ > 0 ? Math.round((p.correctCount / totalQ) * 100) : 0;
            const isWinnerRow = p.id === winner.id;
            return (
              <div
                key={p.id}
                className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
                  isWinnerRow ? 'bg-amber-50/70' : 'bg-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-math text-xs font-bold w-5 shrink-0 ${
                      isWinnerRow ? 'text-amber-700' : 'text-slate-400'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <PlayerTokenIcon shape={p.shape} colorHex={p.colorHex} size={20} className="shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {p.name}
                      {isWinnerRow ? ' (Pemenang)' : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-math tabular-nums text-slate-500">
                      <span>
                        Benar {p.correctCount}/{totalQ} ({acc}%)
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-700">
                        <Bomb className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Bom {p.bombsHit}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <TreasureChestIcon className="w-3 h-3 shrink-0" aria-hidden={true} />
                        <span>Harta {p.treasuresHit}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2 pl-8 sm:pl-0 text-xs font-math tabular-nums shrink-0">
                  <span
                    className={`font-semibold ${
                      p.position === 100 ? 'text-amber-800' : 'text-slate-700'
                    }`}
                  >
                    Petak {p.position}/100
                  </span>
                  <span className="font-bold text-indigo-700">{p.score} pts</span>
                </div>
              </div>
            );
          })}
        </div>

        {isOnline && !isHost && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-xs text-slate-600 font-medium">
            Menunggu Host membuka lobi untuk permainan berikutnya...
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          {(!isOnline || isHost) && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isOnline ? 'Kembali ke Lobi Room' : 'Main Lagi'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onViewStats}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {statsButtonLabel}
          </button>
          {isOnline && onLeaveRoom && (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar Room</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
