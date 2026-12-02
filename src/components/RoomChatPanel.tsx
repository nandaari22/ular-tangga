import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { auth } from '../firebase';
import type { RoomChatMessage } from '../types/game';
import { PlayerTokenIcon } from './PlayerTokenIcon';

interface RoomChatPanelProps {
  messages: RoomChatMessage[];
  myPlayerId: string | null;
  roomCode: string;
  onSendMessage: (text: string) => Promise<boolean>;
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  messages,
  myPlayerId,
  roomCode,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;

    setLocalError(null);
    setIsSending(true);
    try {
      const ok = await onSendMessage(trimmed);
      if (ok) {
        setDraft('');
      } else {
        setLocalError('Pesan gagal dikirim. Coba lagi.');
      }
    } catch {
      setLocalError('Pesan gagal dikirim. Coba lagi.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      aria-label="Obrolan Room"
      className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
          <h2 className="font-display font-bold text-sm text-slate-900">
            Obrolan Room
          </h2>
        </div>
        <span className="text-[11px] font-math text-slate-500 tabular-nums">
          {roomCode} · {messages.length} pesan
        </span>
      </div>

      <div
        ref={listRef}
        className="max-h-56 min-h-[96px] overflow-y-auto space-y-2 pr-1"
      >
        {messages.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            Belum ada pesan. Sapa pemain lain di room ini!
          </div>
        ) : (
          messages.map((msg) => {
            const currentUid = auth.currentUser?.uid;
            const isMine = Boolean(
              (myPlayerId && msg.senderId === myPlayerId) ||
              (currentUid && msg.senderUid === currentUid)
            );
            return (
              <div
                key={msg.id}
                className={`rounded-xl px-3 py-2 text-xs space-y-1 border ${
                  isMine
                    ? 'bg-indigo-50/75 border-indigo-200/80'
                    : 'bg-slate-50 border-slate-200/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <PlayerTokenIcon
                      shape={msg.senderShape}
                      colorHex={msg.senderColor}
                      size={14}
                      className="shrink-0"
                    />
                    <span
                      className={`font-semibold truncate ${
                        isMine ? 'text-indigo-950' : 'text-slate-800'
                      }`}
                    >
                      {msg.senderName}
                      {isMine ? ' (Anda)' : ''}
                    </span>
                  </div>
                  <span className="text-[10px] font-math text-slate-400 tabular-nums shrink-0">
                    {formatMessageTime(msg.createdAtMs)}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed break-words">
                  {msg.text}
                </p>
              </div>
            );
          })
        )}
      </div>

      {localError && (
        <p role="alert" className="text-[11px] text-rose-700 font-medium">
          {localError}
        </p>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-0.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (localError) setLocalError(null);
          }}
          maxLength={220}
          placeholder="Tulis pesan untuk room..."
          aria-label="Tulis pesan untuk room"
          disabled={isSending}
          className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 text-xs text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="submit"
          disabled={isSending || draft.trim().length === 0}
          aria-label="Kirim pesan"
          className="h-10 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kirim</span>
        </button>
      </form>
    </section>
  );
};
