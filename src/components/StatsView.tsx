import React from 'react';
import { DIFFICULTY_LABELS, TOPIC_SHORT_LABELS } from '../data/boardConfig';
import { DifficultyLevel, Player, QuestionTopic } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';

interface StatsViewProps {
  players: Player[];
  hasStarted: boolean;
  onGoToGame: () => void;
}

const TOPICS: QuestionTopic[] = ['plsv', 'pangkat', 'pythagoras'];
const DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];

export const StatsView: React.FC<StatsViewProps> = ({
  players,
  hasStarted,
  onGoToGame,
}) => {
  if (!hasStarted || players.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Statistik Kemampuan Matematika
        </h1>
        <p className="text-sm text-slate-600">
          Mulai permainan terlebih dahulu untuk melihat akurasi jawaban tiap pemain pada materi PLSV, Bilangan Pangkat, dan Teorema Pythagoras.
        </p>
        <button
          type="button"
          onClick={onGoToGame}
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
        >
          Ke Halaman Permainan
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-4 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Statistik &amp; Evaluasi Kelas 8
        </h1>
        <p className="text-sm sm:text-base text-slate-600">
          Pantau posisi bidak, akurasi per materi (PLSV, Pangkat, Pythagoras), dan ketepatan berdasarkan tingkat kesulitan.
        </p>
      </div>

      {/* Player Summary Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
              <th className="py-3.5 px-5">Pemain</th>
              <th className="py-3.5 px-4">Petak</th>
              <th className="py-3.5 px-4">Poin</th>
              <th className="py-3.5 px-4">Akurasi</th>
              <th className="py-3.5 px-4">Tangga Naik</th>
              <th className="py-3.5 px-4">Terkena Ular</th>
              <th className="py-3.5 px-4">Terkena Bom</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {players.map((p) => {
              const total = p.correctCount + p.wrongCount;
              const pct = total > 0 ? Math.round((p.correctCount / total) * 100) : 0;
              return (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-2.5">
                      <PlayerTokenIcon shape={p.shape} colorHex={p.colorHex} size={20} />
                      <span className="font-semibold text-slate-900">{p.name}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums text-slate-800">
                    {p.position}/100
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums font-semibold text-indigo-700">
                    {p.score}
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums text-slate-700">
                    {total > 0 ? `${p.correctCount}/${total} (${pct}%)` : 'Belum ada soal'}
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums text-emerald-700">
                    {p.laddersClimbed}
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums text-red-700">
                    {p.snakesBitten}
                  </td>
                  <td className="py-3.5 px-4 font-math tabular-nums text-rose-700">
                    {p.bombsHit}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Topic Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <h2 className="font-display font-bold text-lg text-slate-900">
          Rincian Ketepatan Per Materi
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {TOPICS.map((topic) => {
            const agg = players.reduce(
              (acc, p) => ({
                correct: acc.correct + p.topicStats[topic].correct,
                total: acc.total + p.topicStats[topic].total,
              }),
              { correct: 0, total: 0 }
            );
            const pct = agg.total > 0 ? Math.round((agg.correct / agg.total) * 100) : 0;

            return (
              <div
                key={topic}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {TOPIC_SHORT_LABELS[topic]}
                  </span>
                  <span className="font-math text-xs font-semibold tabular-nums text-slate-600">
                    {agg.total > 0 ? `${agg.correct}/${agg.total} (${pct}%)` : '0 soal'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Difficulty Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <h2 className="font-display font-bold text-lg text-slate-900">
          Rincian Per Tingkat Kesulitan
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {DIFFICULTIES.map((diff) => {
            const agg = players.reduce(
              (acc, p) => ({
                correct: acc.correct + p.difficultyStats[diff].correct,
                total: acc.total + p.difficultyStats[diff].total,
              }),
              { correct: 0, total: 0 }
            );
            const pct = agg.total > 0 ? Math.round((agg.correct / agg.total) * 100) : 0;

            return (
              <div
                key={diff}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Tingkat {DIFFICULTY_LABELS[diff]}
                  </span>
                  <span className="font-math text-xs font-semibold tabular-nums text-slate-600">
                    {agg.total > 0 ? `${agg.correct}/${agg.total} (${pct}%)` : '0 soal'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
