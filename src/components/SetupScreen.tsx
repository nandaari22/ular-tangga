import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowRight, Bot, CheckCircle2, Globe, Users, WifiOff } from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  DIFFICULTY_RULES,
  TOKEN_PRESETS,
  TOPIC_LABELS,
} from '../data/boardConfig';
import type { ConnectionStatus } from '../hooks/useMultiplayerRoom';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { DifficultyLevel, TopicCategory } from '../types/game';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MathText } from './MathText';
import { PlayerTokenIcon } from './PlayerTokenIcon';

export interface GameConfig {
  mode: 'bot' | 'local';
  playerCount: number;
  playerNames: string[];
  topic: TopicCategory;
  difficulty: DifficultyLevel;
  botAccuracy: number;
}

interface SetupScreenProps {
  totalQuestions?: number;
  initialRoomCode?: string;
  connectionStatus?: ConnectionStatus;
  roomError?: string | null;
  authUser?: User | null;
  authReady?: boolean;
  authLoading?: boolean;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onStartGame: (config: GameConfig) => void;
  onCreateOnlineRoom: (params: {
    playerName: string;
    topic: TopicCategory;
    difficulty: DifficultyLevel;
  }) => void;
  onJoinOnlineRoom: (params: { roomCode: string; playerName: string }) => void;
  onClearRoomError?: () => void;
  onOpenQuestionBank: () => void;
}

const TOPICS: TopicCategory[] = ['all', 'plsv', 'pangkat', 'pythagoras'];
const DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];

export const SetupScreen: React.FC<SetupScreenProps> = ({
  totalQuestions = 360,
  initialRoomCode = '',
  connectionStatus = 'idle',
  roomError = null,
  authUser = null,
  authReady = true,
  authLoading = false,
  onSignInGoogle,
  onSignOutGoogle,
  onStartGame,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onClearRoomError,
  onOpenQuestionBank,
}) => {
  const isOnline = useOnlineStatus();
  const [mode, setMode] = useState<'bot' | 'local' | 'online'>(
    initialRoomCode ? 'online' : 'bot'
  );
  const [onlineAction, setOnlineAction] = useState<'create' | 'join'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [onlineName, setOnlineName] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ulartangga_online_nickname') || '';
    } catch {
      return '';
    }
  });
  const [joinCode, setJoinCode] = useState<string>(initialRoomCode);
  const hasInitializedNameRef = useRef(false);

  useEffect(() => {
    if (!authUser) {
      hasInitializedNameRef.current = false;
      return;
    }
    if (!hasInitializedNameRef.current) {
      hasInitializedNameRef.current = true;
      setOnlineName((prev) => {
        if (prev.trim().length > 0) return prev;
        try {
          const saved = window.localStorage.getItem('ulartangga_online_nickname');
          if (saved !== null) return saved;
        } catch {
          // Ignore storage errors
        }
        return authUser.displayName ? authUser.displayName.slice(0, 24) : '';
      });
    }
  }, [authUser]);

  const [playerCount, setPlayerCount] = useState<number>(2);
  const [names, setNames] = useState<string[]>([
    'Pemain 1',
    'Pemain 2',
    'Pemain 3',
    'Pemain 4',
  ]);
  const [topic, setTopic] = useState<TopicCategory>('all');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('mudah');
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

    if (mode === 'online') {
      const cleanName =
        onlineName.trim() ||
        (onlineAction === 'create' ? 'Pemain 1' : 'Pemain Baru');
      try {
        window.localStorage.setItem('ulartangga_online_nickname', onlineName.trim());
      } catch {
        // Ignore storage errors
      }
      if (onlineAction === 'create') {
        onCreateOnlineRoom({
          playerName: cleanName,
          topic,
          difficulty,
        });
      } else {
        onJoinOnlineRoom({
          roomCode: joinCode.trim().toUpperCase(),
          playerName: cleanName,
        });
      }
      return;
    }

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

  const isConnecting =
    connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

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
              Taklukkan papan 100 petak sendiri, lokal bersama teman, atau buat Room Online untuk bermain 1–10 perangkat sekaligus secara real-time.
            </p>
          </div>

          {/* Clean Mini Equation Preview */}
          <div className="my-8 space-y-3 bg-slate-800/80 border border-slate-700/80 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Contoh Tantangan Tangga</span>
              <span className="font-math text-emerald-400">↑ Petak 13 ke 33</span>
            </div>
            <div className="font-math text-lg font-semibold text-white">
              <MathText text="2(3x - 1) = 4(x + 2)  ·  27^(2/3) + 16^(3/4)  ·  c² = a² + b²" />
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Setiap materi memiliki 120 soal acak terstruktur (40 Mudah, 40 Sedang, 40 Sulit
              termasuk 20 soal cerita) lengkap dengan petunjuk pengerjaan. Mode Lokal &amp; Harta Karun dapat dimainkan tanpa internet.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800 text-xs text-slate-400">
            <span>{totalQuestions} Soal Terverifikasi</span>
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
                Pilih mode bermain (Komputer, Lokal, atau Room Online 1–10 Perangkat).
              </p>
            </div>

            {/* Mode Segmented Control */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Mode Permainan
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMode('bot');
                    onClearRoomError?.();
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    mode === 'bot'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>Lawan Komputer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('local');
                    onClearRoomError?.();
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    mode === 'local'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span>2–4 Lokal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('online');
                    onClearRoomError?.();
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    mode === 'online'
                      ? 'bg-white text-indigo-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>Online (1–10 HP)</span>
                </button>
              </div>
            </div>

            {mode === 'online' ? (
              <div className="space-y-4">
                {roomError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-800"
                  >
                    {roomError}
                  </div>
                )}

                {!isOnline ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:p-5 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <WifiOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-slate-900">
                          Sedang Dalam Mode Tanpa Internet
                        </p>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          Room Online (1–10 HP) memerlukan koneksi internet. Gunakan mode{' '}
                          <strong>2–4 Lokal</strong>, <strong>Lawan Komputer</strong>, atau permainan{' '}
                          <strong>Harta Karun</strong> untuk bermain tanpa internet dengan aturan dan soal yang sama persis.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('local');
                        onClearRoomError?.();
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Users className="w-4 h-4" />
                      <span>Pindah ke Mode 2–4 Lokal</span>
                    </button>
                  </div>
                ) : !authReady ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-xs sm:text-sm text-slate-600">
                    Memeriksa sesi akun Google...
                  </div>
                ) : !authUser ? (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5 space-y-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        Masuk untuk Bermain Antar Perangkat (Internet)
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Masuk dengan akun Google agar setiap perangkat (1–10 HP/laptop) dapat membuat dan bergabung ke room secara real-time melalui jaringan internet.
                      </p>
                    </div>
                    {onSignInGoogle && (
                      <GoogleSignInButton
                        onClick={onSignInGoogle}
                        disabled={authLoading}
                        label={
                          authLoading ? 'Menghubungkan...' : 'Sign in with Google'
                        }
                      />
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-900 font-medium truncate">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">
                          Terhubung: {authUser.displayName || authUser.email}
                        </span>
                      </span>
                      {onSignOutGoogle && (
                        <button
                          type="button"
                          onClick={onSignOutGoogle}
                          className="text-slate-600 hover:text-slate-900 font-semibold underline underline-offset-2 shrink-0"
                        >
                          Ganti Akun
                        </button>
                      )}
                    </div>

                    {/* Create vs Join Sub-toggle */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineAction('create');
                          onClearRoomError?.();
                        }}
                        className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                          onlineAction === 'create'
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Buat Room Baru
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlineAction('join');
                          onClearRoomError?.();
                        }}
                        className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                          onlineAction === 'join'
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Gabung Pakai Kode
                      </button>
                    </div>

                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        onlineAction === 'join' ? 'sm:grid-cols-2' : ''
                      }`}
                    >
                      <div className="space-y-1.5">
                        <label
                          htmlFor="online-player-name"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Nama Pemain di Room (Bebas Diganti)
                        </label>
                        <input
                          id="online-player-name"
                          type="text"
                          maxLength={24}
                          value={onlineName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOnlineName(val);
                            try {
                              window.localStorage.setItem(
                                'ulartangga_online_nickname',
                                val
                              );
                            } catch {
                              // Ignore storage errors
                            }
                          }}
                          placeholder="Tulis nama bebas (tidak harus sama dengan Google)"
                          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none text-sm font-medium text-slate-900"
                        />
                      </div>

                      {onlineAction === 'join' && (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="online-room-code"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Kode Room (6 Karakter)
                          </label>
                          <input
                            id="online-room-code"
                            type="text"
                            maxLength={8}
                            value={joinCode}
                            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                            placeholder="Contoh: K7M4P2"
                            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none font-math text-sm font-bold uppercase tracking-widest text-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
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
              </>
            )}

            {/* Topic & Difficulty (Shown for Local, Bot, and authenticated Create Online Room) */}
            {(mode !== 'online' || (isOnline && Boolean(authUser) && onlineAction === 'create')) && (
              <>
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

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Tingkat Kesulitan Soal &amp; Aturan Level
                  </label>
                  <div className="grid grid-cols-3 gap-2">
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
              </>
            )}
          </div>

          {(mode !== 'online' || (isOnline && Boolean(authUser))) && (
            <button
              type="submit"
              disabled={isConnecting}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 active:scale-[0.99] text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <span>
                {mode === 'online'
                  ? isConnecting
                    ? 'Menghubungkan ke Room...'
                    : onlineAction === 'create'
                      ? 'Buat Room (1–10 Perangkat)'
                      : 'Gabung ke Room'
                  : 'Mulai Permainan'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
