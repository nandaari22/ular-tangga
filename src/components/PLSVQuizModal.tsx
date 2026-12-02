import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, HelpCircle, Sparkles, XCircle } from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  formatSecondsClock,
  TOPIC_SHORT_LABELS,
} from '../data/boardConfig';
import {
  ActiveRoomChallenge,
  ChallengeContext,
  DifficultyRule,
  Player,
} from '../types/game';
import { soundFX } from '../utils/sound';
import { MathText } from './MathText';
import { PlayerTokenIcon } from './PlayerTokenIcon';

interface PLSVQuizModalProps {
  challenge: ChallengeContext;
  player: Player;
  difficultyRule: DifficultyRule;
  onComplete: (isCorrect: boolean) => void;
  onlineChallenge?: ActiveRoomChallenge;
  onSubmitOnlineAnswer?: (optionIndex: number | null, timedOut?: boolean) => void;
  onContinueOnline?: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const PLSVQuizModal: React.FC<PLSVQuizModalProps> = ({
  challenge,
  player,
  difficultyRule,
  onComplete,
  onlineChallenge,
  onSubmitOnlineAnswer,
  onContinueOnline,
}) => {
  const [localSelectedIndex, setLocalSelectedIndex] = useState<number | null>(null);
  const [localTimedOut, setLocalTimedOut] = useState<boolean>(false);
  const isOnline = Boolean(onlineChallenge && onSubmitOnlineAnswer && onContinueOnline);

  const computeInitialSeconds = () => {
    if (difficultyRule.timeLimitSeconds === null) return null;
    if (onlineChallenge) {
      const elapsed = Math.floor((Date.now() - onlineChallenge.startedAt) / 1000);
      return Math.max(0, difficultyRule.timeLimitSeconds - elapsed);
    }
    return difficultyRule.timeLimitSeconds;
  };

  const [secondsLeft, setSecondsLeft] = useState<number | null>(computeInitialSeconds);
  const [showHint, setShowHint] = useState(false);

  const { question, reason, link, tile } = challenge;
  const selectedIndex = isOnline
    ? onlineChallenge?.submittedIndex ?? localSelectedIndex
    : localSelectedIndex;
  const timedOut = isOnline
    ? Boolean(onlineChallenge?.timedOut) || localTimedOut
    : localTimedOut;
  const effectiveCorrectIndex = isOnline
    ? onlineChallenge?.revealedCorrectIndex ?? -1
    : question.correctIndex;
  const hasAnswered = isOnline
    ? onlineChallenge?.submittedIndex !== null || Boolean(onlineChallenge?.timedOut)
    : localSelectedIndex !== null || localTimedOut;
  const isCorrect = isOnline
    ? Boolean(onlineChallenge?.isCorrect)
    : !timedOut && selectedIndex === question.correctIndex;

  useEffect(() => {
    setLocalSelectedIndex(null);
    setLocalTimedOut(false);
    setSecondsLeft(computeInitialSeconds());
    setShowHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge.tile, challenge.question.id, difficultyRule.timeLimitSeconds]);

  useEffect(() => {
    if (difficultyRule.timeLimitSeconds === null || hasAnswered) return;

    const timerId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timerId);
          setLocalTimedOut(true);
          soundFX.playWrong();
          if (isOnline && onSubmitOnlineAnswer) {
            onSubmitOnlineAnswer(null, true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [difficultyRule.timeLimitSeconds, hasAnswered, isOnline, onSubmitOnlineAnswer]);

  const handleSelectOption = (idx: number) => {
    if (hasAnswered) return;
    if (isOnline && onSubmitOnlineAnswer) {
      if (localSelectedIndex !== null) return;
      setLocalSelectedIndex(idx);
      onSubmitOnlineAnswer(idx, false);
    } else {
      setLocalSelectedIndex(idx);
    }
  };

  const handleContinueClick = () => {
    if (isOnline && onContinueOnline) {
      onContinueOnline();
    } else {
      onComplete(isCorrect);
    }
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (hasAnswered) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleContinueClick();
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        handleSelectOption(idx);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAnswered, isCorrect, isOnline, localSelectedIndex]);

  let stakesTitle = `Petak Tantangan ${tile}`;
  let stakesSubtitle = `Benar: +2 langkah & +${difficultyRule.correctPoints} poin · Salah: -${difficultyRule.wrongStepsBack} kotak / -${difficultyRule.wrongPoints} poin`;
  let stakesAccent = 'text-indigo-700 bg-indigo-50 border-indigo-200';
  let StakesIcon = Sparkles;

  if (reason === 'ladder' && link) {
    stakesTitle = `Tangga: Petak ${link.from} ke ${link.to}`;
    stakesSubtitle = `Benar: naik tangga & +${difficultyRule.correctPoints} poin · Salah: -${difficultyRule.wrongStepsBack} kotak / -${difficultyRule.wrongPoints} poin`;
    stakesAccent = 'text-emerald-800 bg-emerald-50 border-emerald-200';
    StakesIcon = ArrowUpRight;
  }

  const diffTextClass =
    question.difficulty === 'mudah'
      ? 'text-emerald-700 font-semibold'
      : question.difficulty === 'sedang'
        ? 'text-amber-700 font-semibold'
        : 'text-rose-700 font-semibold';

  const isLowTime = secondsLeft !== null && secondsLeft <= 15;
  const fallbackPos = Math.max(1, tile - difficultyRule.wrongStepsBack);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plsv-modal-title"
    >
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 ease-out">
        {/* Top Stakes Banner */}
        <div className={`px-6 py-4 border-b flex items-center justify-between gap-4 ${stakesAccent}`}>
          <div className="flex items-center gap-3 min-w-0">
            <StakesIcon className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h2 id="plsv-modal-title" className="font-display font-bold text-base sm:text-lg leading-tight">
                {stakesTitle}
              </h2>
              <p className="text-xs sm:text-sm opacity-90 mt-0.5">{stakesSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-xs font-medium text-slate-800">
            <PlayerTokenIcon shape={player.shape} colorHex={player.colorHex} size={20} />
            <span className="truncate max-w-[100px]">{player.name}</span>
          </div>
        </div>

        {/* Question Body */}
        <div className="p-6 space-y-5">
          {/* Clean unboxed metadata + timer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2">
              <span>{TOPIC_SHORT_LABELS[question.category]}</span>
              <span aria-hidden="true">·</span>
              <span className={diffTextClass}>
                Tingkat {DIFFICULTY_LABELS[question.difficulty]}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-math tabular-nums ${
                  secondsLeft === null
                    ? 'text-slate-600'
                    : isLowTime
                      ? 'text-rose-700 font-bold'
                      : 'text-slate-800 font-semibold'
                }`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {secondsLeft === null
                    ? 'Tanpa batas waktu'
                    : `Sisa ${formatSecondsClock(secondsLeft)}`}
                </span>
              </span>
            </div>

            {!hasAnswered && (
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-indigo-600 rounded"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{showHint ? 'Tutup Petunjuk' : 'Lihat Petunjuk'}</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
              <MathText text={question.prompt} />
            </p>
            {question.equation && (
              <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <span className="font-math text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
                  <MathText text={question.equation} />
                </span>
              </div>
            )}
          </div>

          {showHint && !hasAnswered && (
            <div className="px-4 py-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs sm:text-sm text-amber-900">
              <span className="font-semibold">Petunjuk: </span>
              <MathText text={question.hint} />
            </div>
          )}

          {/* Answer Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {question.options.map((opt, idx) => {
              const isSelected = selectedIndex === idx;
              const isOptionCorrect = idx === effectiveCorrectIndex;
              const isWaitingServer = isOnline && localSelectedIndex !== null && !hasAnswered;

              let btnStyle =
                'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-900';

              if (hasAnswered) {
                if (isSelected && isOptionCorrect) {
                  btnStyle = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold';
                } else if (isSelected && !isOptionCorrect) {
                  btnStyle = 'border-red-400 bg-red-50 text-red-950 font-semibold';
                } else {
                  btnStyle = 'border-slate-200 bg-slate-50 text-slate-400';
                }
              } else if (isWaitingServer && isSelected) {
                btnStyle = 'border-indigo-500 bg-indigo-50 text-indigo-950 font-semibold';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={hasAnswered || isWaitingServer}
                  onClick={() => handleSelectOption(idx)}
                  className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-600 ${btnStyle}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-math text-xs font-semibold text-slate-500 shrink-0">
                      {OPTION_LETTERS[idx]}.
                    </span>
                    <span className="font-math text-sm sm:text-base leading-snug py-0.5 break-words">
                      <MathText text={opt} />
                    </span>
                  </div>
                  {hasAnswered && isSelected && isOptionCorrect && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  {hasAnswered && isSelected && !isOptionCorrect && (
                    <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Outcome Feedback (No Pembahasan & No Correct Answer Reveal) */}
          {hasAnswered && (
            <div className="pt-2 space-y-4 border-t border-slate-100">
              <div
                className={`p-4 rounded-xl border ${
                  isCorrect
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-red-50/70 border-red-200 text-red-950'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        Jawaban Benar (+{difficultyRule.correctPoints} poin) —{' '}
                        {reason === 'ladder'
                          ? `Naik ke petak ${link?.to}!`
                          : 'Bonus +2 langkah!'}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>
                        {timedOut ? 'Waktu Habis! ' : 'Belum Tepat — '}
                        {reason === 'ladder' ? 'Gagal naik tangga, ' : 'Tanpa bonus, '}
                        mundur {difficultyRule.wrongStepsBack} kotak ke petak {fallbackPos} (-
                        {difficultyRule.wrongPoints} poin).
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleContinueClick}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                Lanjutkan Permainan
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

