import React from 'react';
import { Award, RotateCcw } from 'lucide-react';
import { Player } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';

interface VictoryModalProps {
  winner: Player;
  players: Player[];
  onPlayAgain: () => void;
  onViewStats: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  winner,
  players,
  onPlayAgain,
  onViewStats,
}) => {
  const sorted = [...players].sort((a, b) => {
    if (b.position !== a.position) return b.position - a.position;
    return b.score - a.score;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>
          <h2 id="victory-title" className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {winner.name} Menang!
          </h2>
          <p className="text-sm text-slate-600">
            Berhasil mencapai petak 100 dengan total{' '}
            <span className="font-math font-semibold text-slate-900">{winner.score}</span> poin.
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
          {sorted.map((p, idx) => {
            const totalQ = p.correctCount + p.wrongCount;
            const acc = totalQ > 0 ? Math.round((p.correctCount / totalQ) * 100) : 0;
            return (
              <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-math text-xs font-semibold text-slate-400 w-4">
                    {idx + 1}.
                  </span>
                  <PlayerTokenIcon shape={p.shape} colorHex={p.colorHex} size={20} />
                  <span className="font-semibold text-slate-900 truncate">{p.name}</span>
                </div>
                <div className="flex items-center gap-4 text-xs font-math tabular-nums text-slate-600 shrink-0">
                  <span>Petak {p.position}</span>
                  <span>
                    {p.correctCount}/{totalQ} ({acc}%)
                  </span>
                  <span className="font-semibold text-indigo-700">{p.score} pts</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Main Lagi</span>
          </button>
          <button
            type="button"
            onClick={onViewStats}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Lihat Statistik PLSV
          </button>
        </div>
      </div>
    </div>
  );
};
