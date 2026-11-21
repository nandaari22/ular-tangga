import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bomb, Volume2, VolumeX } from 'lucide-react';
import { AdminLoginView } from './components/AdminLoginView';
import { DiceWidget } from './components/DiceWidget';
import { GameBoard } from './components/GameBoard';
import { PLSVQuizModal } from './components/PLSVQuizModal';
import { PlayerTokenIcon } from './components/PlayerTokenIcon';
import { QuestionBankView, QuestionDraft } from './components/QuestionBankView';
import { RulesView } from './components/RulesView';
import { GameConfig, SetupScreen } from './components/SetupScreen';
import { StatsView } from './components/StatsView';
import { VictoryModal } from './components/VictoryModal';
import {
  BOARD_LINKS,
  BONUS_TILES,
  DIFFICULTY_LABELS,
  DIFFICULTY_RULES,
  generateRandomBombs,
  generateRandomBonusTiles,
  getLinkAtTile,
  isBonusTile,
  relocateBoardLinks,
  TOKEN_PRESETS,
  TOPIC_SHORT_LABELS,
} from './data/boardConfig';
import { ALL_QUESTIONS, pickRandomQuestion } from './data/plsvQuestions';
import {
  ActiveTab,
  BoardLink,
  ChallengeContext,
  DifficultyFilter,
  GameState,
  Player,
  PLSVQuestion,
  TopicCategory,
  TurnLogEntry,
} from './types/game';
import { soundFX } from './utils/sound';

function createInitialPlayers(config: GameConfig): Player[] {
  return Array.from({ length: config.playerCount }, (_, i) => {
    const preset = TOKEN_PRESETS[i];
    return {
      id: `p-${i + 1}`,
      name: config.playerNames[i],
      isBot: config.mode === 'bot' && i === 1,
      shape: preset.shape,
      colorHex: preset.colorHex,
      position: 1,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      laddersClimbed: 0,
      snakesDodged: 0,
      snakesBitten: 0,
      bombsHit: 0,
      topicStats: {
        plsv: { correct: 0, total: 0 },
        pangkat: { correct: 0, total: 0 },
        pythagoras: { correct: 0, total: 0 },
      },
      difficultyStats: {
        mudah: { correct: 0, total: 0 },
        sedang: { correct: 0, total: 0 },
        sulit: { correct: 0, total: 0 },
      },
    };
  });
}

function buildStepPath(start: number, steps: number): number[] {
  const path: number[] = [];
  let pos = start;
  let dir = 1;
  for (let i = 0; i < steps; i++) {
    if (pos === 100) dir = -1;
    pos += dir;
    path.push(pos);
  }
  return path;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('game');
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [topicFilter, setTopicFilter] = useState<TopicCategory>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [botAccuracy, setBotAccuracy] = useState<number>(0.75);

  const [diceValue, setDiceValue] = useState<number>(1);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [highlightedTile, setHighlightedTile] = useState<number | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeContext | null>(null);
  const [bombTiles, setBombTiles] = useState<number[]>([]);
  const [bonusTiles, setBonusTiles] = useState<number[]>(BONUS_TILES);
  const [boardLinks, setBoardLinks] = useState<BoardLink[]>(BOARD_LINKS);
  const [shiftedLinkIds, setShiftedLinkIds] = useState<string[]>([]);
  const [explodingBombTile, setExplodingBombTile] = useState<number | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [turnLogs, setTurnLogs] = useState<TurnLogEntry[]>([]);
  const [muted, setMuted] = useState<boolean>(false);
  const [questions, setQuestions] = useState<PLSVQuestion[]>(ALL_QUESTIONS);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const playersRef = useRef<Player[]>(players);
  const bombTilesRef = useRef<number[]>(bombTiles);
  const bonusTilesRef = useRef<number[]>(bonusTiles);
  const boardLinksRef = useRef<BoardLink[]>(boardLinks);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    bombTilesRef.current = bombTiles;
  }, [bombTiles]);

  useEffect(() => {
    bonusTilesRef.current = bonusTiles;
  }, [bonusTiles]);

  useEffect(() => {
    boardLinksRef.current = boardLinks;
  }, [boardLinks]);

  // Load persisted questions for gameplay on mount
  useEffect(() => {
    let active = true;
    fetch('/api/questions')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { questions?: PLSVQuestion[] } | null) => {
        if (!active || !data || !Array.isArray(data.questions)) return;
        setQuestions(data.questions);
      })
      .catch(() => {
        // Keep bundled fallback questions if offline/unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh latest questions whenever admin logs in
  useEffect(() => {
    if (!adminToken) return;
    let active = true;
    fetch('/api/admin/questions', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          if (active) setAdminToken(null);
          return null;
        }
        return res.ok ? ((await res.json()) as { questions?: PLSVQuestion[] }) : null;
      })
      .then((data) => {
        if (!active || !data || !Array.isArray(data.questions)) return;
        setQuestions(data.questions);
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
    return () => {
      active = false;
    };
  }, [adminToken]);

  const callAdminQuestionsApi = useCallback(
    async (url: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => {
      if (!adminToken) {
        throw new Error('Sesi admin tidak ditemukan. Silakan login kembali.');
      }
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        questions?: PLSVQuestion[];
      };

      if (res.status === 401) {
        setAdminToken(null);
        throw new Error(data.error || 'Sesi admin kedaluwarsa. Silakan login kembali.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Terjadi kesalahan saat menyimpan data soal.');
      }
      if (Array.isArray(data.questions)) {
        setQuestions(data.questions);
      }
    },
    [adminToken]
  );

  const handleCreateQuestion = useCallback(
    async (draft: QuestionDraft) => {
      await callAdminQuestionsApi('/api/admin/questions', 'POST', draft);
    },
    [callAdminQuestionsApi]
  );

  const handleUpdateQuestion = useCallback(
    async (id: string, draft: QuestionDraft) => {
      await callAdminQuestionsApi(
        `/api/admin/questions/${encodeURIComponent(id)}`,
        'PUT',
        draft
      );
    },
    [callAdminQuestionsApi]
  );

  const handleDeleteQuestion = useCallback(
    async (id: string) => {
      await callAdminQuestionsApi(
        `/api/admin/questions/${encodeURIComponent(id)}`,
        'DELETE'
      );
    },
    [callAdminQuestionsApi]
  );

  const handleResetQuestions = useCallback(async () => {
    await callAdminQuestionsApi('/api/admin/questions/reset', 'POST');
  }, [callAdminQuestionsApi]);

  const usedQuestionsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  const appendLog = useCallback(
    (player: Player, message: string, outcome: TurnLogEntry['outcome'] = 'normal') => {
      setTurnLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          playerName: player.name,
          playerColor: player.colorHex,
          playerShape: player.shape,
          message,
          outcome,
        },
        ...prev.slice(0, 5),
      ]);
    },
    []
  );

  const toggleMute = () => {
    const next = !muted;
    soundFX.muted = next;
    setMuted(next);
  };

  const handleStartGame = (config: GameConfig) => {
    clearAllTimers();
    usedQuestionsRef.current.clear();
    const initial = createInitialPlayers(config);
    const rule = DIFFICULTY_RULES[config.difficulty];
    const { links: initialLinks } = relocateBoardLinks(
      BOARD_LINKS,
      rule.movingSnakes,
      rule.movingLadders,
      [],
      [1],
      []
    );
    const initialBonus = generateRandomBonusTiles(
      rule.questionTileCount,
      initialLinks,
      [1]
    );
    const initialBombs = generateRandomBombs(
      rule.bombCount,
      initialLinks,
      initialBonus,
      [1]
    );

    playersRef.current = initial;
    boardLinksRef.current = initialLinks;
    bonusTilesRef.current = initialBonus;
    bombTilesRef.current = initialBombs;

    setPlayers(initial);
    setTopicFilter(config.topic);
    setDifficultyFilter(config.difficulty);
    setBotAccuracy(config.botAccuracy);
    setCurrentPlayerIndex(0);
    setDiceValue(1);
    setIsRolling(false);
    setIsMoving(false);
    setHighlightedTile(null);
    setActiveChallenge(null);
    setBoardLinks(initialLinks);
    setShiftedLinkIds([]);
    setBonusTiles(initialBonus);
    setBombTiles(initialBombs);
    setExplodingBombTile(null);
    setWinnerId(null);
    setTurnLogs([
      {
        id: 'init',
        playerName: initial[0].name,
        playerColor: initial[0].colorHex,
        playerShape: initial[0].shape,
        message: `Permainan dimulai (${TOPIC_SHORT_LABELS[config.topic]} · Level ${rule.label}). ${rule.summary}. Tempat soal & bom bergerak acak tiap putaran.`,
        outcome: 'normal',
      },
    ]);
    setGameState('PLAYING');
    setActiveTab('game');
  };

  const handleResetToSetup = () => {
    clearAllTimers();
    boardLinksRef.current = BOARD_LINKS;
    bonusTilesRef.current = BONUS_TILES;
    bombTilesRef.current = [];
    setIsRolling(false);
    setIsMoving(false);
    setActiveChallenge(null);
    setHighlightedTile(null);
    setBoardLinks(BOARD_LINKS);
    setShiftedLinkIds([]);
    setBonusTiles(BONUS_TILES);
    setBombTiles([]);
    setExplodingBombTile(null);
    setWinnerId(null);
    setGameState('TITLE_MENU');
    setActiveTab('game');
  };

  const advanceTurn = useCallback(
    (currentIdx: number, totalPlayers: number) => {
      const nextIdx = (currentIdx + 1) % totalPlayers;
      setCurrentPlayerIndex(nextIdx);

      // Every full round of dice turns, randomly relocate question tiles, bombs, and level links
      if (nextIdx === 0) {
        const rule = DIFFICULTY_RULES[difficultyFilter];
        const currentPlayers = playersRef.current;
        const occupied = currentPlayers.map((p) => p.position);

        let nextLinks = boardLinksRef.current;
        let movedIds: string[] = [];

        if (rule.movingSnakes > 0 || rule.movingLadders > 0) {
          const relocated = relocateBoardLinks(
            boardLinksRef.current,
            rule.movingSnakes,
            rule.movingLadders,
            [],
            occupied,
            []
          );
          nextLinks = relocated.links;
          movedIds = relocated.movedIds;

          if (movedIds.length > 0) {
            boardLinksRef.current = nextLinks;
            setBoardLinks(nextLinks);
            setShiftedLinkIds(movedIds);
            scheduleTimer(() => setShiftedLinkIds([]), 2200);
          }
        }

        const nextBonus = generateRandomBonusTiles(
          rule.questionTileCount,
          nextLinks,
          occupied
        );
        const nextBombs = generateRandomBombs(
          rule.bombCount,
          nextLinks,
          nextBonus,
          occupied
        );

        bonusTilesRef.current = nextBonus;
        bombTilesRef.current = nextBombs;
        setBonusTiles(nextBonus);
        setBombTiles(nextBombs);

        const linkNotice =
          movedIds.length > 0
            ? rule.movingLadders > 0
              ? `, ${rule.movingSnakes} ular & ${rule.movingLadders} tangga`
              : `, & ${rule.movingSnakes} ular`
            : '';

        if (currentPlayers[0]) {
          appendLog(
            currentPlayers[0],
            `Putaran baru: ${rule.questionTileCount} kotak soal (x=?), ${rule.bombCount} bom${linkNotice} berpindah posisi secara acak!`,
            'normal'
          );
        }
      }
    },
    [difficultyFilter, scheduleTimer, appendLog]
  );

  const applyChallengeOutcome = useCallback(
    (
      challenge: ChallengeContext,
      playerIdx: number,
      isCorrect: boolean
    ) => {
      const targetPlayer = players[playerIdx];
      if (!targetPlayer) return;

      const qCat = challenge.question.category;
      const qDiff = challenge.question.difficulty;
      const rule =
        DIFFICULTY_RULES[difficultyFilter === 'all' ? qDiff : difficultyFilter];

      let finalPos = challenge.tile;
      const scoreDelta = isCorrect ? rule.correctPoints : -rule.wrongPoints;
      let logMessage = '';
      let logOutcome: TurnLogEntry['outcome'] = 'normal';
      let climbed = 0;

      if (challenge.reason === 'ladder' && challenge.link) {
        if (isCorrect) {
          finalPos = challenge.link.to;
          climbed = 1;
          soundFX.playLadderClimb();
          logMessage = `Menjawab benar (${TOPIC_SHORT_LABELS[qCat]}, +${rule.correctPoints} poin) dan naik tangga ke petak ${finalPos}.`;
          logOutcome = 'ladder';
        } else {
          finalPos = Math.max(1, challenge.tile - rule.wrongStepsBack);
          soundFX.playWrong();
          logMessage = `Jawaban belum tepat. Batal naik tangga, mundur ${rule.wrongStepsBack} kotak ke petak ${finalPos} (-${rule.wrongPoints} poin).`;
          logOutcome = 'normal';
        }
      } else if (challenge.reason === 'bonus') {
        if (isCorrect) {
          finalPos = Math.min(100, challenge.tile + 2);
          soundFX.playCorrect();
          logMessage = `Bonus ${TOPIC_SHORT_LABELS[qCat]} (+${rule.correctPoints} poin)! Menjawab benar dan maju +2 ke petak ${finalPos}.`;
          logOutcome = 'bonus';
        } else {
          finalPos = Math.max(1, challenge.tile - rule.wrongStepsBack);
          soundFX.playWrong();
          logMessage = `Jawaban belum tepat di petak tantangan. Mundur ${rule.wrongStepsBack} kotak ke petak ${finalPos} (-${rule.wrongPoints} poin).`;
          logOutcome = 'normal';
        }
      }

      const nextPlayers = players.map((p, idx) => {
        if (idx !== playerIdx) return p;
        return {
          ...p,
          position: finalPos,
          score: p.score + scoreDelta,
          correctCount: p.correctCount + (isCorrect ? 1 : 0),
          wrongCount: p.wrongCount + (isCorrect ? 0 : 1),
          laddersClimbed: p.laddersClimbed + climbed,
          topicStats: {
            ...p.topicStats,
            [qCat]: {
              correct: p.topicStats[qCat].correct + (isCorrect ? 1 : 0),
              total: p.topicStats[qCat].total + 1,
            },
          },
          difficultyStats: {
            ...p.difficultyStats,
            [qDiff]: {
              correct: p.difficultyStats[qDiff].correct + (isCorrect ? 1 : 0),
              total: p.difficultyStats[qDiff].total + 1,
            },
          },
        };
      });

      playersRef.current = nextPlayers;
      setPlayers(nextPlayers);
      setHighlightedTile(finalPos);
      appendLog(targetPlayer, logMessage, logOutcome);
      setActiveChallenge(null);

      if (finalPos === 100) {
        soundFX.playVictory();
        setIsMoving(false);
        setWinnerId(targetPlayer.id);
        setGameState('GAME_OVER');
      } else {
        setIsMoving(true);
        scheduleTimer(() => {
          setHighlightedTile(null);
          setIsMoving(false);
          advanceTurn(playerIdx, nextPlayers.length);
        }, 350);
      }
    },
    [players, difficultyFilter, appendLog, advanceTurn, scheduleTimer]
  );

  const handleDiceRoll = useCallback(() => {
    if (
      gameState !== 'PLAYING' ||
      isRolling ||
      isMoving ||
      activeChallenge ||
      players.length === 0
    ) {
      return;
    }

    const activePlayer = players[currentPlayerIndex];
    const preRollPosition = activePlayer.position;
    const roll = Math.floor(Math.random() * 6) + 1;
    setDiceValue(roll);
    setIsRolling(true);
    soundFX.playDiceRoll();

    scheduleTimer(() => {
      setIsRolling(false);
      setIsMoving(true);

      const path = buildStepPath(preRollPosition, roll);
      const landedTile = path[path.length - 1];

      // Step-by-step hop animation
      path.forEach((stepTile, stepIdx) => {
        scheduleTimer(() => {
          soundFX.playStepHop(stepIdx);
          setPlayers((prev) =>
            prev.map((p, idx) =>
              idx === currentPlayerIndex ? { ...p, position: stepTile } : p
            )
          );
          setHighlightedTile(stepTile);
        }, (stepIdx + 1) * 145);
      });

      const totalMoveMs = path.length * 145 + 180;
      scheduleTimer(() => {
        // Check win on exact 100
        if (landedTile === 100) {
          soundFX.playVictory();
          setIsMoving(false);
          setPlayers((prev) =>
            prev.map((p, idx) =>
              idx === currentPlayerIndex
                ? { ...p, position: 100, score: p.score + 50 }
                : p
            )
          );
          appendLog(
            activePlayer,
            `Melempar dadu ${roll} dan tiba tepat di petak 100!`,
            'win'
          );
          setWinnerId(activePlayer.id);
          setGameState('GAME_OVER');
          return;
        }

        // Check random bomb tile -> explode for 1s with board shake, then return to previous position
        if (bombTiles.includes(landedTile)) {
          soundFX.playBombHit();
          setHighlightedTile(landedTile);
          setExplodingBombTile(landedTile);
          scheduleTimer(() => {
            setExplodingBombTile(null);
            setPlayers((prev) =>
              prev.map((p, idx) =>
                idx === currentPlayerIndex
                  ? { ...p, position: preRollPosition, bombsHit: p.bombsHit + 1 }
                  : p
              )
            );
            setHighlightedTile(preRollPosition);
            appendLog(
              activePlayer,
              `Melempar ${roll} dan terkena bom di petak ${landedTile}! Kembali ke petak ${preRollPosition}.`,
              'bomb'
            );
            scheduleTimer(() => {
              setHighlightedTile(null);
              setIsMoving(false);
              advanceTurn(currentPlayerIndex, players.length);
            }, 350);
          }, 1000);
          return;
        }

        // Check ladder, snake, or bonus challenge tile using active boardLinks & bonusTiles
        const link = getLinkAtTile(landedTile, boardLinksRef.current);
        const bonus = isBonusTile(landedTile, bonusTilesRef.current);

        // Snake head: must descend according to the snake's tail length
        if (link?.type === 'snake') {
          soundFX.playSnakeSlide();
          setHighlightedTile(landedTile);
          scheduleTimer(() => {
            setPlayers((prev) => {
              const updated = prev.map((p, idx) =>
                idx === currentPlayerIndex
                  ? { ...p, position: link.to, snakesBitten: p.snakesBitten + 1 }
                  : p
              );
              playersRef.current = updated;
              return updated;
            });
            setHighlightedTile(link.to);
            appendLog(
              activePlayer,
              `Berhenti di kepala ular petak ${link.from}! Turun mengikuti ekor ular (${link.from - link.to} langkah) ke petak ${link.to}.`,
              'snake'
            );
            scheduleTimer(() => {
              setHighlightedTile(null);
              setIsMoving(false);
              advanceTurn(currentPlayerIndex, players.length);
            }, 400);
          }, 550);
          return;
        }

        if (link || bonus) {
          const question = pickRandomQuestion(
            topicFilter,
            difficultyFilter,
            usedQuestionsRef.current,
            questions
          );
          usedQuestionsRef.current.add(question.id);

          const challenge: ChallengeContext = {
            reason: link ? 'ladder' : 'bonus',
            link,
            tile: landedTile,
            question,
          };

          if (activePlayer.isBot) {
            // Bot resolves challenge automatically with realistic delay
            appendLog(
              activePlayer,
              `Melempar ${roll} ke petak ${landedTile} (${
                link ? link.label : 'Petak Tantangan'
              }). Sedang mengerjakan soal...`,
              'normal'
            );
            scheduleTimer(() => {
              const botCorrect = Math.random() < botAccuracy;
              applyChallengeOutcome(challenge, currentPlayerIndex, botCorrect);
            }, 800);
          } else {
            setIsMoving(false);
            setActiveChallenge(challenge);
          }
        } else {
          appendLog(
            activePlayer,
            `Melempar dadu ${roll} dan maju ke petak ${landedTile}.`,
            'normal'
          );
          scheduleTimer(() => {
            setHighlightedTile(null);
            setIsMoving(false);
            advanceTurn(currentPlayerIndex, players.length);
          }, 250);
        }
      }, totalMoveMs);
    }, 680);
  }, [
    gameState,
    isRolling,
    isMoving,
    activeChallenge,
    players,
    currentPlayerIndex,
    bombTiles,
    topicFilter,
    difficultyFilter,
    questions,
    botAccuracy,
    scheduleTimer,
    appendLog,
    advanceTurn,
    applyChallengeOutcome,
  ]);

  // Automatic Bot Turn Trigger
  useEffect(() => {
    if (
      gameState === 'PLAYING' &&
      activeTab === 'game' &&
      !isRolling &&
      !isMoving &&
      !activeChallenge &&
      players[currentPlayerIndex]?.isBot
    ) {
      const id = scheduleTimer(() => {
        handleDiceRoll();
      }, 700);
      return () => window.clearTimeout(id);
    }
  }, [
    gameState,
    activeTab,
    isRolling,
    isMoving,
    activeChallenge,
    players,
    currentPlayerIndex,
    scheduleTimer,
    handleDiceRoll,
  ]);

  // Spacebar shortcut for human turn
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        activeTab === 'game' &&
        gameState === 'PLAYING' &&
        !activeChallenge &&
        !isRolling &&
        !isMoving &&
        !players[currentPlayerIndex]?.isBot
      ) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        handleDiceRoll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    gameState,
    activeChallenge,
    isRolling,
    isMoving,
    players,
    currentPlayerIndex,
    handleDiceRoll,
  ]);

  const currentPlayer = players[currentPlayerIndex];
  const winner = winnerId ? players.find((p) => p.id === winnerId) ?? null : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Single-Row Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('game')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600 rounded"
          >
            Ular Tangga Kelas 8
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {(
              [
                { id: 'game', label: 'Permainan' },
                { id: 'bank', label: 'Bank Soal' },
                { id: 'rules', label: 'Aturan Main' },
                { id: 'stats', label: 'Statistik' },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-slate-900 border-indigo-600 font-semibold'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={
                gameState === 'TITLE_MENU'
                  ? () => setActiveTab('game')
                  : handleResetToSetup
              }
              className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {gameState === 'TITLE_MENU' ? 'Atur Permainan' : 'Permainan Baru'}
            </button>
          </div>
        </div>

        {/* Mobile compact nav row */}
        <nav
          aria-label="Navigasi seluler"
          className="flex md:hidden items-center justify-around border-t border-slate-100 px-2 py-1.5 text-xs font-medium text-slate-600"
        >
          {(
            [
              { id: 'game', label: 'Permainan' },
              { id: 'bank', label: 'Bank Soal' },
              { id: 'rules', label: 'Aturan' },
              { id: 'stats', label: 'Statistik' },
            ] as Array<{ id: ActiveTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-2 py-1 rounded whitespace-nowrap ${
                activeTab === item.id ? 'text-indigo-700 font-semibold' : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {activeTab === 'bank' &&
          (adminToken ? (
            <QuestionBankView
              questions={questions}
              onCreateQuestion={handleCreateQuestion}
              onUpdateQuestion={handleUpdateQuestion}
              onDeleteQuestion={handleDeleteQuestion}
              onResetQuestions={handleResetQuestions}
              onLogout={() => setAdminToken(null)}
            />
          ) : (
            <AdminLoginView
              onAuthenticated={(token) => setAdminToken(token)}
              onBackToGame={() => setActiveTab('game')}
            />
          ))}
        {activeTab === 'rules' && <RulesView />}
        {activeTab === 'stats' && (
          <StatsView
            players={players}
            hasStarted={gameState !== 'TITLE_MENU'}
            onGoToGame={() => setActiveTab('game')}
          />
        )}

        {activeTab === 'game' && gameState === 'TITLE_MENU' && (
          <SetupScreen
            onStartGame={handleStartGame}
            onOpenQuestionBank={() => setActiveTab('bank')}
          />
        )}

        {activeTab === 'game' &&
          (gameState === 'PLAYING' || gameState === 'GAME_OVER') &&
          currentPlayer && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Dominant Left/Center Stage: 10x10 Board */}
              <div className="lg:col-span-7 xl:col-span-8 space-y-3">
                <GameBoard
                  players={players}
                  currentPlayerIndex={currentPlayerIndex}
                  bombTiles={bombTiles}
                  bonusTiles={bonusTiles}
                  boardLinks={boardLinks}
                  shiftedLinkIds={shiftedLinkIds}
                  highlightedTile={highlightedTile}
                  explodingBombTile={explodingBombTile}
                />

                {/* Clean Legend Row below board (unboxed typographic markers) */}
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
                    <span className="font-math font-bold text-indigo-700">x=?</span>
                    <span>Tantangan (+2 Langkah)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Bomb className="w-3.5 h-3.5 text-rose-700" aria-hidden="true" />
                    <span>Bom (Kembali ke Posisi Sebelumnya)</span>
                  </span>
                </div>
              </div>

              {/* Right Control & Telemetry Deck */}
              <aside className="lg:col-span-5 xl:col-span-4 space-y-4">
                {/* Active Turn & Dice Control Card */}
                <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerTokenIcon
                        shape={currentPlayer.shape}
                        colorHex={currentPlayer.colorHex}
                        size={26}
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">Giliran Saat Ini</p>
                        <p className="font-display font-bold text-base text-slate-900 truncate">
                          {currentPlayer.name}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                      title={muted ? 'Aktifkan suara' : 'Bisukan suara'}
                      className="w-10 h-10 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 shrink-0 transition-colors"
                    >
                      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </div>

                  <DiceWidget
                    value={diceValue}
                    isRolling={isRolling}
                    disabled={
                      gameState !== 'PLAYING' ||
                      isRolling ||
                      isMoving ||
                      Boolean(activeChallenge) ||
                      currentPlayer.isBot
                    }
                    playerName={currentPlayer.name}
                    isBotTurn={currentPlayer.isBot}
                    onRoll={handleDiceRoll}
                  />

                  <div className="space-y-1 pt-1">
                    <div className="text-xs text-slate-500">
                      Fokus: <span className="font-medium text-slate-700">{TOPIC_SHORT_LABELS[topicFilter]}</span>{' '}
                      <span aria-hidden="true">·</span>{' '}
                      <span className="font-medium text-slate-700">
                        Level {DIFFICULTY_LABELS[difficultyFilter]}
                      </span>
                    </div>
                    <p className="text-[11px] font-math text-slate-600 tabular-nums leading-relaxed">
                      {DIFFICULTY_RULES[difficultyFilter].summary}
                    </p>
                  </div>
                </section>

                {/* Player Standings */}
                <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    Posisi &amp; Skor Pemain
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {players.map((p, idx) => {
                      const isTurn = idx === currentPlayerIndex && gameState === 'PLAYING';
                      const totalQ = p.correctCount + p.wrongCount;
                      return (
                        <div
                          key={p.id}
                          className={`py-2.5 flex items-center justify-between gap-3 ${
                            isTurn ? 'font-semibold' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerTokenIcon
                              shape={p.shape}
                              colorHex={p.colorHex}
                              size={20}
                              className="shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm text-slate-900 truncate">
                                {p.name}
                                {isTurn ? ' (Aktif)' : ''}
                              </p>
                              <p className="text-xs text-slate-500 font-math tabular-nums">
                                Benar {p.correctCount}/{totalQ}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-math tabular-nums">
                            <p className="text-sm font-semibold text-slate-900">
                              Petak {p.position}
                            </p>
                            <p className="text-xs text-indigo-700">{p.score} pts</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Recent Move Feed */}
                <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    Riwayat Langkah
                  </h2>
                  <div className="divide-y divide-slate-100">
                    {turnLogs.map((entry) => (
                      <div key={entry.id} className="py-2 flex items-start gap-2.5 text-xs">
                        <PlayerTokenIcon
                          shape={entry.playerShape}
                          colorHex={entry.playerColor}
                          size={16}
                          className="shrink-0 mt-0.5"
                        />
                        <p className="text-slate-700 leading-relaxed">
                          <span className="font-semibold text-slate-900">{entry.playerName}: </span>
                          {entry.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </aside>
            </div>
          )}
      </main>

      {/* PLSV Challenge Modal */}
      {activeChallenge && currentPlayer && !currentPlayer.isBot && (
        <PLSVQuizModal
          challenge={activeChallenge}
          player={currentPlayer}
          difficultyRule={
            DIFFICULTY_RULES[
              difficultyFilter === 'all'
                ? activeChallenge.question.difficulty
                : difficultyFilter
            ]
          }
          onComplete={(isCorrect) =>
            applyChallengeOutcome(activeChallenge, currentPlayerIndex, isCorrect)
          }
        />
      )}

      {/* Victory Modal */}
      {gameState === 'GAME_OVER' && winner && activeTab === 'game' && (
        <VictoryModal
          winner={winner}
          players={players}
          onPlayAgain={handleResetToSetup}
          onViewStats={() => setActiveTab('stats')}
        />
      )}
    </div>
  );
}
