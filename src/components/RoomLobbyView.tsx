import React, { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Pencil,
  Play,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  DIFFICULTY_RULES,
  TOPIC_LABELS,
} from '../data/boardConfig';
import type { ConnectionStatus } from '../hooks/useMultiplayerRoom';
import type {
  DifficultyLevel,
  RoomPublicState,
  TopicCategory,
} from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';
import { RoomChatPanel } from './RoomChatPanel';

interface RoomLobbyViewProps {
  room: RoomPublicState;
  myPlayerId: string | null;
  connectionStatus: ConnectionStatus;
  onUpdateSettings: (topic: TopicCategory, difficulty: DifficultyLevel) => void;
  onUpdatePlayerName?: (newName: string) => Promise<boolean>;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onSendMessage?: (text: string) => Promise<boolean>;
}

const TOPICS: TopicCategory[] = ['all', 'plsv', 'pangkat', 'pythagoras'];
const DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];

export const RoomLobbyView: React.FC<RoomLobbyViewProps> = ({
  room,
  myPlayerId,
  connectionStatus,
  onUpdateSettings,
  onUpdatePlayerName,
  onStartGame,
  onLeaveRoom,
  onSendMessage,
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  const isHost = myPlayerId === room.hostPlayerId;
  const connectedCount = room.players.filter((p) => p.connected).length;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!cleaned || !onUpdatePlayerName || isSavingName) return;

    setIsSavingName(true);
    try {
      const ok = await onUpdatePlayerName(cleaned);
      if (ok) {
        try {
          window.localStorage.setItem('ulartangga_online_nickname', cleaned);
        } catch {
          // Ignore storage errors
        }
        setIsEditingName(false);
      }
    } finally {
      setIsSavingName(false);
    }
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard fallback not required; user can read code directly
    }
  };

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : '';

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-6 space-y-6">
      {/* Room Code Banner */}
      <section className="bg-slate-900 text-white rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-300 font-medium">
            <span>Lobi Multiplayer Antar Perangkat</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              {connectionStatus === 'reconnecting' ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                  <span className="text-amber-300">Menyambungkan ulang...</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Terhubung Real-Time</span>
                </>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-sm text-slate-300">Kode Room:</span>
            <span className="font-math text-3xl sm:text-4xl font-bold tracking-[0.2em] text-white">
              {room.code}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
            Bagikan kode room atau tautan undangan ini agar teman dapat bergabung dari HP, tablet, atau laptop (1–10 perangkat).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => copyText(room.code, 'code')}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {copiedType === 'code' ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4 text-indigo-300" />
            )}
            <span>{copiedType === 'code' ? 'Kode Tersalin' : 'Salin Kode'}</span>
          </button>

          <button
            type="button"
            onClick={() => copyText(inviteUrl, 'link')}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {copiedType === 'link' ? (
              <Check className="w-4 h-4 text-emerald-200" />
            ) : (
              <Link2 className="w-4 h-4" />
            )}
            <span>{copiedType === 'link' ? 'Tautan Tersalin' : 'Salin Tautan'}</span>
          </button>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Connected Players (1-10 devices) */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
                Pemain di Room
              </h2>
            </div>
            <span className="font-math text-xs font-semibold text-slate-600 tabular-nums">
              {connectedCount}/{room.players.length} Aktif · Maks 10 Perangkat
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {room.players.map((p, idx) => {
              const isMe = p.id === myPlayerId;
              return (
                <div
                  key={p.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="font-math text-xs text-slate-400 w-4 shrink-0">
                      {idx + 1}.
                    </span>
                    <PlayerTokenIcon
                      shape={p.shape}
                      colorHex={p.colorHex}
                      size={22}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      {isMe && isEditingName ? (
                        <form
                          onSubmit={handleSaveName}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={nameDraft}
                            onChange={(e) => setNameDraft(e.target.value)}
                            maxLength={24}
                            autoFocus
                            disabled={isSavingName}
                            aria-label="Ubah nama pemain"
                            placeholder="Nama baru..."
                            className="min-w-0 flex-1 h-8 px-2.5 rounded-lg border border-indigo-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                          <button
                            type="submit"
                            disabled={isSavingName || nameDraft.trim().length === 0}
                            aria-label="Simpan nama"
                            className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Simpan</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSavingName}
                            onClick={() => setIsEditingName(false)}
                            aria-label="Batal ubah nama"
                            className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-500 inline-flex items-center justify-center shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {p.name}
                              {isMe ? ' (Anda)' : ''}
                            </p>
                            {isMe && onUpdatePlayerName && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNameDraft(p.name);
                                  setIsEditingName(true);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Ubah Nama</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {p.isHost ? 'Host Room' : 'Peserta'}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <span
                    className={`text-xs font-medium shrink-0 ${
                      p.connected ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {p.connected ? 'Terhubung' : 'Terputus'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Room Settings & Start */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">
              Pengaturan Permainan Room
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              {isHost
                ? 'Atur materi dan tingkat kesulitan, lalu mulai kapan saja (1–10 perangkat).'
                : 'Pengaturan materi dan level dikelola oleh Host room.'}
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Pilihan Materi Kelas 8
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings(t, room.difficulty)}
                  className={`min-h-[40px] px-3 py-2 rounded-lg border text-left text-xs sm:text-sm font-medium transition-colors ${
                    room.topic === t
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700'
                  } ${isHost ? 'hover:bg-slate-50' : 'cursor-default opacity-85'}`}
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
                  disabled={!isHost}
                  onClick={() => onUpdateSettings(room.topic, d)}
                  className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                    room.difficulty === d
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700'
                  } ${isHost ? 'hover:bg-slate-50' : 'cursor-default opacity-85'}`}
                >
                  {DIFFICULTY_LABELS[d]}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-600 font-math tabular-nums pt-0.5 leading-relaxed">
              <span className="font-semibold text-slate-900">
                Level {DIFFICULTY_RULES[room.difficulty].label}:
              </span>{' '}
              {DIFFICULTY_RULES[room.difficulty].summary}
            </p>
          </div>

          {isHost ? (
            <button
              type="button"
              onClick={onStartGame}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Mulai Permainan ({room.players.length} Perangkat)</span>
            </button>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs sm:text-sm text-slate-600 font-medium">
              Menunggu Host memulai permainan...
            </div>
          )}
        </section>
      </div>

      {onSendMessage && (
        <RoomChatPanel
          messages={room.chatMessages || []}
          myPlayerId={myPlayerId}
          roomCode={room.code}
          onSendMessage={onSendMessage}
        />
      )}
    </div>
  );
};
