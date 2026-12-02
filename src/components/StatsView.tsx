import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Bomb,
  Eye,
  LogOut,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  DIFFICULTY_RULES,
  TOPIC_LABELS,
  TOPIC_SHORT_LABELS,
} from '../data/boardConfig';
import type { ConnectionStatus } from '../hooks/useMultiplayerRoom';
import {
  DifficultyLevel,
  Player,
  QuestionTopic,
  RoomPublicState,
  TopicCategory,
} from '../types/game';
import { DiceWidget } from './DiceWidget';
import { GameBoard } from './GameBoard';
import { GoogleSheetsPanel } from './GoogleSheetsPanel';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MathText } from './MathText';
import { PlayerTokenIcon } from './PlayerTokenIcon';
import { TreasureChestIcon } from './TreasureChestIcon';

interface StatsViewProps {
  players: Player[];
  hasStarted: boolean;
  selectedTopic: TopicCategory;
  selectedDifficulty: DifficultyLevel;
  onGoToGame: () => void;
  authUser: User | null;
  authReady: boolean;
  authLoading: boolean;
  onSignInGoogle: () => void;
  activeRoomCodes: string[];
  spectatedRoom: RoomPublicState | null;
  spectatorStatus: ConnectionStatus;
  spectatorError: string | null;
  onStartSpectating: (roomCode: string) => void;
  onStopSpectating: () => void;
  onClearSpectatorError: () => void;
}

const TOPICS: QuestionTopic[] = ['plsv', 'pangkat', 'pythagoras'];

export const StatsView: React.FC<StatsViewProps> = ({
  players,
  hasStarted,
  selectedTopic,
  selectedDifficulty,
  onGoToGame,
  authUser,
  authReady,
  authLoading,
  onSignInGoogle,
  activeRoomCodes,
  spectatedRoom,
  spectatorStatus,
  spectatorError,
  onStartSpectating,
  onStopSpectating,
  onClearSpectatorError,
}) => {
  const [roomCodeInput, setRoomCodeInput] = useState<string>('');

  const handleSpectateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartSpectating(roomCodeInput);
  };

  const isConnectingSpectator =
    spectatorStatus === 'connecting' || spectatorStatus === 'reconnecting';

  const displayPlayers: Player[] = spectatedRoom ? spectatedRoom.players : players;
  const displayTopic: TopicCategory = spectatedRoom
    ? spectatedRoom.topic
    : selectedTopic;
  const displayDifficulty: DifficultyLevel = spectatedRoom
    ? spectatedRoom.difficulty
    : selectedDifficulty;

  const visibleTopics: QuestionTopic[] =
    displayTopic === 'all' ? TOPICS : [displayTopic];
  const isSingleTopic = displayTopic !== 'all';

  const diffAgg = displayPlayers.reduce(
    (acc, p) => ({
      correct: acc.correct + p.difficultyStats[displayDifficulty].correct,
      total: acc.total + p.difficultyStats[displayDifficulty].total,
    }),
    { correct: 0, total: 0 }
  );
  const diffPct =
    diffAgg.total > 0 ? Math.round((diffAgg.correct / diffAgg.total) * 100) : 0;

  const spectatedCurrentPlayer = spectatedRoom
    ? spectatedRoom.players[spectatedRoom.currentPlayerIndex]
    : undefined;
  const spectatedWinner =
    spectatedRoom && spectatedRoom.winnerId
      ? spectatedRoom.players.find((p) => p.id === spectatedRoom.winnerId) || null
      : null;
  const spectatedConnectedCount = spectatedRoom
    ? spectatedRoom.players.filter((p) => p.connected).length
    : 0;

  const showStatsSection = spectatedRoom
    ? spectatedRoom.phase !== 'LOBBY' && spectatedRoom.players.length > 0
    : hasStarted && players.length > 0;

  return (
    <div
      className={`mx-auto py-4 space-y-6 ${
        spectatedRoom ? 'max-w-7xl' : 'max-w-4xl'
      }`}
    >
      {/* Online Room Spectator Entry / Active Banner */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        {!spectatedRoom ? (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-indigo-700 font-display font-bold text-base">
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>Pantau Room Online (Live)</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600">
                  Masukkan kode gabung atau pilih kode room yang sedang bermain untuk melihat permainan secara langsung.
                </p>
              </div>

              {authReady && authUser ? (
                <form
                  onSubmit={handleSpectateSubmit}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0"
                >
                  <input
                    type="text"
                    value={roomCodeInput}
                    onChange={(e) => {
                      setRoomCodeInput(e.target.value.toUpperCase());
                      if (spectatorError) onClearSpectatorError();
                    }}
                    placeholder="Kode Room (mis. AB12CD)"
                    maxLength={12}
                    aria-label="Kode Room Online"
                    className="min-h-[42px] w-full sm:w-48 px-3.5 py-2 rounded-lg border border-slate-300 bg-white font-math text-sm font-bold tracking-widest uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={isConnectingSpectator}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4" />
                    <span>
                      {isConnectingSpectator
                        ? 'Menghubungkan...'
                        : 'Lihat Permainan'}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="shrink-0">
                  {authReady && (
                    <GoogleSignInButton
                      onClick={onSignInGoogle}
                      disabled={authLoading}
                      label={
                        authLoading
                          ? 'Menghubungkan...'
                          : 'Masuk Google untuk Pantau Room'
                      }
                    />
                  )}
                </div>
              )}
            </div>

            {authReady && authUser && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-slate-600">
                  Room Sedang Bermain ({activeRoomCodes.length})
                </p>
                {activeRoomCodes.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Belum ada room online yang sedang bermain saat ini.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {activeRoomCodes.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onStartSpectating(code)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-900 font-math text-xs sm:text-sm font-bold tracking-widest uppercase transition-colors"
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                    {spectatorStatus === 'reconnecting' ? (
                      <WifiOff className="w-4 h-4 text-amber-600" />
                    ) : (
                      <Wifi className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>Memantau Room</span>
                    <span className="font-math tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-900">
                      {spectatedRoom.code}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-medium text-slate-700">
                    {spectatedRoom.phase === 'LOBBY'
                      ? 'Menunggu di Lobi'
                      : spectatedRoom.phase === 'PLAYING'
                        ? 'Permainan Sedang Berlangsung'
                        : 'Permainan Selesai'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-math tabular-nums text-slate-600">
                    {spectatedConnectedCount}/{spectatedRoom.players.length}{' '}
                    perangkat aktif
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Materi:{' '}
                  <span className="font-medium text-slate-700">
                    {TOPIC_LABELS[spectatedRoom.topic]}
                  </span>{' '}
                  · Level{' '}
                  <span className="font-medium text-slate-700">
                    {DIFFICULTY_LABELS[spectatedRoom.difficulty]}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={onStopSpectating}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4" />
                <span>Tutup Pantauan</span>
              </button>
            </div>

            {activeRoomCodes.length > 0 && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 mr-1">
                  Room Sedang Bermain:
                </span>
                {activeRoomCodes.map((code) => {
                  const isActive = code === spectatedRoom.code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onStartSpectating(code)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg border font-math text-xs font-bold tracking-widest uppercase transition-colors ${
                        isActive
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-900'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {spectatorError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs sm:text-sm text-rose-800"
          >
            {spectatorError}
          </div>
        )}
      </section>

      {/* Spectated Room Lobby Preview */}
      {spectatedRoom && spectatedRoom.phase === 'LOBBY' && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
                Daftar Pemain di Lobi ({spectatedRoom.players.length}/10)
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              Menunggu Host memulai permainan...
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {spectatedRoom.players.map((p, idx) => (
              <div
                key={p.id}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-math text-xs text-slate-400">
                    {idx + 1}.
                  </span>
                  <PlayerTokenIcon
                    shape={p.shape}
                    colorHex={p.colorHex}
                    size={20}
                    className="shrink-0"
                  />
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {p.name}
                    {p.isHost ? ' (Host)' : ''}
                  </span>
                </div>
                <span
                  className={`text-xs font-medium shrink-0 ${
                    p.connected ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {p.connected ? 'Siap' : 'Terputus'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Spectated Board + Turn & Activity Feed */}
      {spectatedRoom &&
        (spectatedRoom.phase === 'PLAYING' ||
          spectatedRoom.phase === 'GAME_OVER') &&
        spectatedCurrentPlayer && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 xl:col-span-8 space-y-3">
              <GameBoard
                players={spectatedRoom.players}
                currentPlayerIndex={spectatedRoom.currentPlayerIndex}
                bombTiles={spectatedRoom.bombTiles}
                bonusTiles={spectatedRoom.bonusTiles}
                boardLinks={spectatedRoom.boardLinks}
                shiftedLinkIds={spectatedRoom.shiftedLinkIds}
                highlightedTile={spectatedRoom.highlightedTile}
                explodingBombTile={spectatedRoom.explodingBombTile}
              />

              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs text-slate-600 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-math font-bold text-emerald-700">↑</span>
                  <span>Tangga (Benar = Naik)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-math font-bold text-red-700">↓</span>
                  <span>Ular (Turun ke Ekor)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <TreasureChestIcon
                    className="w-4 h-4 shrink-0"
                    aria-hidden={true}
                  />
                  <span>Harta Karun Soal (+2 Langkah)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Bomb className="w-3.5 h-3.5 text-rose-700" aria-hidden="true" />
                  <span>Bom (Kembali ke Posisi Sebelumnya)</span>
                </span>
              </div>
            </div>

            <aside className="lg:col-span-5 xl:col-span-4 space-y-4">
              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                {spectatedWinner ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-center gap-3">
                    <Trophy className="w-5 h-5 text-amber-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-amber-800">
                        Finis Petak 100 Tercapai
                      </p>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {spectatedWinner.name} Menang ({spectatedWinner.score}{' '}
                        pts)
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                    <PlayerTokenIcon
                      shape={spectatedCurrentPlayer.shape}
                      colorHex={spectatedCurrentPlayer.colorHex}
                      size={26}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">Giliran Saat Ini</p>
                      <p className="font-display font-bold text-base text-slate-900 truncate">
                        {spectatedCurrentPlayer.name}
                      </p>
                    </div>
                  </div>
                )}

                {spectatedRoom.turnNotice &&
                  spectatedRoom.phase === 'PLAYING' && (
                    <div
                      key={spectatedRoom.turnNotice.id}
                      className="animate-turn-notice flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 text-xs text-indigo-950"
                    >
                      <PlayerTokenIcon
                        shape={spectatedRoom.turnNotice.playerShape}
                        colorHex={spectatedRoom.turnNotice.playerColor}
                        size={16}
                        className="shrink-0"
                      />
                      <span className="font-medium truncate">
                        Giliran berpindah ke{' '}
                        <strong className="font-semibold text-indigo-900">
                          {spectatedRoom.turnNotice.playerName}
                        </strong>
                      </span>
                    </div>
                  )}

                {spectatedRoom.activeChallenge && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-amber-900">
                      {spectatedRoom.activeChallenge.submittedIndex === null &&
                      !spectatedRoom.activeChallenge.timedOut
                        ? `${spectatedRoom.activeChallenge.playerName} sedang menjawab soal di petak ${spectatedRoom.activeChallenge.tile}`
                        : spectatedRoom.activeChallenge.isCorrect
                          ? `${spectatedRoom.activeChallenge.playerName} menjawab benar!`
                          : `${spectatedRoom.activeChallenge.playerName} menjawab belum tepat.`}
                    </p>
                    <div className="text-xs text-slate-800 leading-relaxed">
                      <MathText
                        text={spectatedRoom.activeChallenge.question.prompt}
                      />
                    </div>
                    {spectatedRoom.activeChallenge.question.equation && (
                      <div className="font-math text-sm font-semibold text-slate-900 bg-white/80 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
                        <MathText
                          text={spectatedRoom.activeChallenge.question.equation}
                        />
                      </div>
                    )}
                  </div>
                )}

                <DiceWidget
                  value={spectatedRoom.diceValue}
                  isRolling={spectatedRoom.isRolling}
                  disabled={true}
                  playerName={spectatedCurrentPlayer.name}
                  isBotTurn={true}
                  waitingMessage={
                    spectatedRoom.phase === 'GAME_OVER'
                      ? 'Permainan di room ini telah selesai'
                      : 'Mode pantau langsung (hanya melihat)'
                  }
                  onRoll={() => {}}
                />

                <p className="text-[11px] font-math text-slate-600 tabular-nums leading-relaxed">
                  {DIFFICULTY_RULES[spectatedRoom.difficulty].summary}
                </p>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="font-display font-bold text-sm text-slate-900">
                  Riwayat Langkah Live
                </h2>
                <div className="divide-y divide-slate-100">
                  {spectatedRoom.turnLogs.map((entry) => {
                    const isTurnHandoff = entry.outcome === 'turn';
                    return (
                      <div
                        key={entry.id}
                        className={`py-2 flex items-start gap-2.5 text-xs ${
                          isTurnHandoff
                            ? 'bg-indigo-50/70 border-l-2 border-indigo-500 -mx-2 px-2 rounded-r-md'
                            : ''
                        }`}
                      >
                        <PlayerTokenIcon
                          shape={entry.playerShape}
                          colorHex={entry.playerColor}
                          size={16}
                          className="shrink-0 mt-0.5"
                        />
                        <p
                          className={`leading-relaxed ${
                            isTurnHandoff ? 'text-indigo-950' : 'text-slate-700'
                          }`}
                        >
                          {!isTurnHandoff && (
                            <span className="font-semibold text-slate-900">
                              {entry.playerName}:{' '}
                            </span>
                          )}
                          {entry.message}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </aside>
          </div>
        )}

      {/* Empty local state when neither spectating nor playing */}
      {!spectatedRoom && (!hasStarted || players.length === 0) && (
        <div className="max-w-2xl mx-auto py-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Statistik Kemampuan Matematika
          </h1>
          <p className="text-sm text-slate-600">
            Mulai permainan di halaman utama atau masukkan kode room online di atas untuk memantau permainan yang sedang berlangsung.
          </p>
          <button
            type="button"
            onClick={onGoToGame}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
          >
            Ke Halaman Permainan
          </button>
        </div>
      )}

      {/* Detailed Statistics Tables & Charts */}
      {showStatsSection && (
        <div className="space-y-8">
          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {isSingleTopic
                ? `Statistik Materi ${TOPIC_SHORT_LABELS[displayTopic]}`
                : 'Statistik & Evaluasi Kelas 8'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600">
              {isSingleTopic
                ? `Pantau posisi bidak dan ketepatan jawaban pada materi ${TOPIC_LABELS[displayTopic]} (Level ${DIFFICULTY_LABELS[displayDifficulty]}).`
                : `Pantau posisi bidak, akurasi materi PLSV, Bilangan Berpangkat, dan Teorema Pythagoras pada Level ${DIFFICULTY_LABELS[displayDifficulty]}.`}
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
                  <th className="py-3.5 px-4">
                    {isSingleTopic
                      ? `Akurasi ${TOPIC_SHORT_LABELS[displayTopic]}`
                      : 'Akurasi'}
                  </th>
                  <th className="py-3.5 px-4">Tangga Naik</th>
                  <th className="py-3.5 px-4">Terkena Ular</th>
                  <th className="py-3.5 px-4">Terkena Bom</th>
                  <th className="py-3.5 px-4">Harta Karun</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {displayPlayers.map((p) => {
                  const stat = isSingleTopic
                    ? p.topicStats[displayTopic]
                    : {
                        correct: p.correctCount,
                        total: p.correctCount + p.wrongCount,
                      };
                  const pct =
                    stat.total > 0
                      ? Math.round((stat.correct / stat.total) * 100)
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <PlayerTokenIcon
                            shape={p.shape}
                            colorHex={p.colorHex}
                            size={20}
                          />
                          <span className="font-semibold text-slate-900">
                            {p.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-math tabular-nums text-slate-800">
                        {p.position}/100
                      </td>
                      <td className="py-3.5 px-4 font-math tabular-nums font-semibold text-indigo-700">
                        {p.score}
                      </td>
                      <td className="py-3.5 px-4 font-math tabular-nums text-slate-700">
                        {stat.total > 0
                          ? `${stat.correct}/${stat.total} (${pct}%)`
                          : 'Belum ada soal'}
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
                      <td className="py-3.5 px-4 font-math tabular-nums text-amber-700">
                        {p.treasuresHit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Topic Breakdown tailored to displayTopic */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-slate-900">
                {isSingleTopic
                  ? `Ketepatan Materi ${TOPIC_LABELS[displayTopic]}`
                  : 'Rincian Ketepatan Per Materi'}
              </h2>
              <span className="text-xs font-medium text-slate-500">
                Fokus: {TOPIC_SHORT_LABELS[displayTopic]}
              </span>
            </div>

            <div
              className={`grid grid-cols-1 gap-4 ${
                visibleTopics.length === 3 ? 'sm:grid-cols-3' : ''
              }`}
            >
              {visibleTopics.map((topic) => {
                const agg = displayPlayers.reduce(
                  (acc, p) => ({
                    correct: acc.correct + p.topicStats[topic].correct,
                    total: acc.total + p.topicStats[topic].total,
                  }),
                  { correct: 0, total: 0 }
                );
                const pct =
                  agg.total > 0 ? Math.round((agg.correct / agg.total) * 100) : 0;

                return (
                  <div
                    key={topic}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {isSingleTopic
                          ? `Total Semua Pemain (${TOPIC_SHORT_LABELS[topic]})`
                          : TOPIC_SHORT_LABELS[topic]}
                      </span>
                      <span className="font-math text-xs font-semibold tabular-nums text-slate-600">
                        {agg.total > 0
                          ? `${agg.correct}/${agg.total} (${pct}%)`
                          : '0 soal'}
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

            {isSingleTopic && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {displayPlayers.map((p) => {
                  const stat = p.topicStats[displayTopic];
                  const pct =
                    stat.total > 0
                      ? Math.round((stat.correct / stat.total) * 100)
                      : 0;
                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl border border-slate-200/80 bg-white space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerTokenIcon
                            shape={p.shape}
                            colorHex={p.colorHex}
                            size={18}
                            className="shrink-0"
                          />
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {p.name}
                          </span>
                        </div>
                        <span className="font-math text-xs font-semibold tabular-nums text-slate-600 shrink-0">
                          {stat.total > 0
                            ? `${stat.correct}/${stat.total} (${pct}%)`
                            : '0 soal'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Difficulty Summary */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Ketepatan Tingkat {DIFFICULTY_LABELS[displayDifficulty]}
              </h2>
              <span className="font-math text-xs font-semibold tabular-nums text-slate-600">
                {diffAgg.total > 0
                  ? `${diffAgg.correct}/${diffAgg.total} (${diffPct}%)`
                  : '0 soal'}
              </span>
            </div>

            <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${diffPct}%` }}
              />
            </div>
          </div>

          {/* Export Stats to Google Sheets */}
          <GoogleSheetsPanel mode="stats" players={displayPlayers} />
        </div>
      )}
    </div>
  );
};
