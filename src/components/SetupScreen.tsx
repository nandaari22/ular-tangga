import React, { useState } from 'react';
import { ArrowRight, Bot, Users } from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  DIFFICULTY_RULES,
  TOKEN_PRESETS,
  TOPIC_LABELS,
} from '../data/boardConfig';
import { DifficultyFilter, TopicCategory } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';

export interface GameConfig {
  mode: 'bot' | 'local';
  playerCount: number;
  playerNames: string[];
  topic: TopicCategory;
  difficulty: DifficultyFilter;
  botAccuracy: number;
}

interface SetupScreenProps {
  onStartGame: (config: GameConfig) => void;
  onOpenQuestionBank: () => void;
}

const TOPICS: TopicCategory[] = ['all', 'plsv', 'pangkat', 'pythagoras'];
const DIFFICULTIES: DifficultyFilter[] = ['all', 'mudah', 'sedang', 'sulit'];

export const SetupScreen: React.FC<SetupScreenProps> = ({
  onStartGame,
  onOpenQuestionBank,
}) => {
  const [mode, setMode] = useState<'bot' | 'local'>('bot');
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [names, setNames] = useState<string[]>([
    'Pemain 1',
    'Pemain 2',
    'Pemain 3',
    'Pemain 4',
  ]);
  const [topic, setTopic] = useState<TopicCategory>('all');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('all');
  const [botAccuracy, setBotAccuracy] = useState<number>(0.75);

  const handleNameChange = (idx: number, val: string) => {
    setNames((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const activeCount = mode === 'bot' ? 2 : playerCount;
    const finalNames = Array.from({ length: activeCount }, (_, i) => {
      if (mode === 'bot' && i === 1) return 'Bot Aljabar';
      const trimmed = names[i]?.trim();
      return trimmed || `Pemain ${i + 1}`;
    });

    onStartGame({
      mode,
      playerCount: activeCount,
      playerNames: finalNames,
      topic,
      difficulty,
      botAccuracy,
    });
  };

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Editorial Intro & Visual Preview */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-slate-900 text-white rounded-2xl p-7 sm:p-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-indigo-300">
              Matematika SMP Kelas 8 · PLSV, Pangkat &amp; Pythagoras
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.15]">
              Ular Tangga Matematika Kelas 8
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Taklukkan papan 100 petak dengan ketangkasan berhitung. Jawab soal PLSV, Bilangan
              Berpangkat, atau Teorema Pythagoras untuk memanjat tangga dan hindari bom acak.
            </p>
          </div>

          {/* Clean Mini Equation Preview */}
          <div className="my-8 space-y-3 bg-slate-800/80 border border-slate-700/80 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Contoh Tantangan Tangga</span>
              <span className="font-math text-emerald-400">↑ Petak 13 ke 33</span>
            </div>
            <div className="font-math text-lg font-semibold text-white">
              2(3x - 1) = 4(x + 2) &nbsp;·&nbsp; 27^(2/3) + 16^(3/4) &nbsp;·&nbsp; c² = a² + b²
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Setiap materi memiliki 40 soal terstruktur (Mudah, Sedang, Sulit) lengkap dengan
              petunjuk pengerjaan.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800 text-xs text-slate-400">
            <span>120 Soal Terverifikasi</span>
            <button
              type="button"
              onClick={onOpenQuestionBank}
              className="text-indigo-300 hover:text-white font-medium underline underline-offset-4 transition-colors"
            >
              Bank Soal (Admin)
            </button>
          </div>
        </div>

        {/* Right: Game Setup Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Pengaturan Permainan
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Pilih mode bermain, materi Kelas 8, serta tingkat kesulitan soal.
              </p>
            </div>

            {/* Mode Segmented Control */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Mode Permainan
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMode('bot')}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    mode === 'bot'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>Lawan Komputer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('local')}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    mode === 'local'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>2–4 Pemain Lokal</span>
                </button>
              </div>
            </div>

            {/* Player Count (Local Mode) or Bot Level (Bot Mode) */}
            {mode === 'local' ? (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Jumlah Pemain
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[2, 3, 4].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayerCount(cnt)}
                      className={`min-h-[40px] rounded-lg border text-sm font-medium transition-colors ${
                        playerCount === cnt
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cnt} Pemain
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Tingkat Kemampuan Bot Aljabar
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: 0.55, label: 'Santai' },
                    { val: 0.75, label: 'Standar' },
                    { val: 0.9, label: 'Menantang' },
                  ].map((lvl) => (
                    <button
                      key={lvl.val}
                      type="button"
                      onClick={() => setBotAccuracy(lvl.val)}
                      className={`min-h-[40px] rounded-lg border text-sm font-medium transition-colors ${
                        botAccuracy === lvl.val
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Player Names */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Nama Pemain &amp; Bidak
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Array.from({ length: mode === 'bot' ? 1 : playerCount }).map((_, idx) => {
                  const preset = TOKEN_PRESETS[idx];
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus-within:border-indigo-500 focus-within:bg-white transition-colors"
                    >
                      <PlayerTokenIcon
                        shape={preset.shape}
                        colorHex={preset.colorHex}
                        size={22}
                        className="shrink-0"
                      />
                      <input
                        type="text"
                        maxLength={18}
                        value={names[idx]}
                        onChange={(e) => handleNameChange(idx, e.target.value)}
                        placeholder={`Pemain ${idx + 1}`}
                        aria-label={`Nama Pemain ${idx + 1}`}
                        className="w-full bg-transparent text-sm font-medium text-slate-900 focus:outline-none"
                      />
                    </div>
                  );
                })}
                {mode === 'bot' && (
                  <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100/70 text-slate-600">
                    <PlayerTokenIcon
                      shape={TOKEN_PRESETS[1].shape}
                      colorHex={TOKEN_PRESETS[1].colorHex}
                      size={22}
                      className="shrink-0"
                    />
                    <span className="text-sm font-medium">Bot Aljabar (Otomatis)</span>
                  </div>
                )}
              </div>
            </div>

            {/* Grade 8 Topic Filter */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Pilihan Materi Kelas 8
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TOPICS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTopic(t)}
                    className={`min-h-[40px] px-3 py-2 rounded-lg border text-left text-xs sm:text-sm font-medium transition-colors ${
                      topic === t
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {TOPIC_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>

            {/* Difficulty Filter */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Tingkat Kesulitan Soal &amp; Aturan Level
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                      difficulty === d
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {DIFFICULTY_LABELS[d]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-600 font-math tabular-nums pt-0.5 leading-relaxed">
                <span className="font-semibold text-slate-900">
                  Level {DIFFICULTY_RULES[difficulty].label}:
                </span>{' '}
                {DIFFICULTY_RULES[difficulty].summary}
              </p>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <span>Mulai Permainan</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
