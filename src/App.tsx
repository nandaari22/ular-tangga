import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bomb,
  Check,
  Copy,
  Link2,
  SkipForward,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AdminLoginView } from './components/AdminLoginView';
import { DiceWidget } from './components/DiceWidget';
import { GameBoard } from './components/GameBoard';
import { PLSVQuizModal } from './components/PLSVQuizModal';
import { PlayerTokenIcon } from './components/PlayerTokenIcon';
import { QuestionBankView, QuestionDraft } from './components/QuestionBankView';
import { RoomChatPanel } from './components/RoomChatPanel';
import { RoomLobbyView } from './components/RoomLobbyView';
import { RulesView } from './components/RulesView';
import { GameConfig, SetupScreen } from './components/SetupScreen';
import { StatsView } from './components/StatsView';
import { TreasureChestIcon } from './components/TreasureChestIcon';
import { TreasureHuntGame } from './components/TreasureHuntGame';
import { VictoryModal } from './components/VictoryModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  getInitialRoomCodeFromUrl,
  useMultiplayerRoom,
} from './hooks/useMultiplayerRoom';
import { useRoomSpectator } from './hooks/useRoomSpectator';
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
  DifficultyLevel,
  GameState,
  Player,
  PLSVQuestion,
  TopicCategory,
  TurnLogEntry,
} from './types/game';
import { soundFX } from './utils/sound';
import { getGoogleAccessToken } from './utils/googleAuth';
import {
  fetchQuestionsFromPublicSheet,
  PublicSheetPreview,
} from './services/googleSheetQuestionService';

const QUESTIONS_CACHE_KEY = 'ulartangga_cached_questions_v2';

function readCachedQuestions(): PLSVQuestion[] {
  try {
    const raw = window.localStorage.getItem(QUESTIONS_CACHE_KEY);
    if (!raw) return ALL_QUESTIONS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as PLSVQuestion[];
    }
  } catch {
    // Ignore storage errors
  }
  return ALL_QUESTIONS;
}

function writeCachedQuestions(list: PLSVQuestion[]) {
  try {
    window.localStorage.setItem(QUESTIONS_CACHE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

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
      treasuresHit: 0,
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
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyLevel>('mudah');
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
  const [turnNotice, setTurnNotice] = useState<{ id: string; player: Player } | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [questions, setQuestions] = useState<PLSVQuestion[]>(() => readCachedQuestions());
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const [copiedRoomField, setCopiedRoomField] = useState<'code' | 'link' | null>(null);

  const multiplayer = useMultiplayerRoom(questions);
  const spectator = useRoomSpectator({
    authUser: multiplayer.authUser,
    authReady: multiplayer.authReady,
    enabled: activeTab === 'stats',
  });
  const roomState = multiplayer.roomState;
  const isOnlineMode = Boolean(roomState);
  const myPlayerId = multiplayer.myPlayerId;
  const isOnlineHost = Boolean(
    roomState && myPlayerId && roomState.hostPlayerId === myPlayerId
  );

  const playersRef = useRef<Player[]>(players);
  const bombTilesRef = useRef<number[]>(bombTiles);
  const bonusTilesRef = useRef<number[]>(bonusTiles);
  const boardLinksRef = useRef<BoardLink[]>(boardLinks);
  const onlineHopCounterRef = useRef<number>(0);
  const prevOnlineSnapRef = useRef<{
    code: string;
    stateVersion: number;
    isRolling: boolean;
    highlightedTile: number | null;
    explodingBombTile: number | null;
    winnerId: string | null;
    topLogId: string | null;
    challengeWrongTick: boolean;
  } | null>(null);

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

  // Load persisted questions for gameplay on mount and cache locally for offline play
  useEffect(() => {
    let active = true;
    fetch('/api/questions')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { questions?: PLSVQuestion[] } | null) => {
        if (!active || !data || !Array.isArray(data.questions)) return;
        setQuestions(data.questions);
        writeCachedQuestions(data.questions);
      })
      .catch(() => {
        // Keep locally cached or bundled fallback questions when offline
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
        writeCachedQuestions(data.questions);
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

  const handleImportQuestions = useCallback(
    async (drafts: QuestionDraft[], mode: 'append' | 'replace') => {
      await callAdminQuestionsApi('/api/admin/questions/import', 'POST', {
        mode,
        questions: drafts,
      });
    },
    [callAdminQuestionsApi]
  );

  const handleFetchPublicSheet = useCallback(
    async (sheetUrl: string, sheetName?: string): Promise<PublicSheetPreview> => {
      if (!adminToken) {
        throw new Error('Sesi admin tidak ditemukan. Silakan login kembali.');
      }
      const googleAccessToken = await getGoogleAccessToken();
      return fetchQuestionsFromPublicSheet({
        sheetUrl,
        sheetName,
        adminToken,
        googleAccessToken,
      });
    },
    [adminToken]
  );

  const usedQuestionsRef = useRef<Set<string>>(new Set());
  const lastQuestionIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);
  const turnNoticeTimerRef = useRef<number | null>(null);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (turnNoticeTimerRef.current !== null) {
      window.clearTimeout(turnNoticeTimerRef.current);
      turnNoticeTimerRef.current = null;
    }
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
        ...prev.slice(0, 7),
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
    lastQuestionIdRef.current = null;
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
    setTurnNotice(null);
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
    setTurnNotice(null);
    setGameState('TITLE_MENU');
    setActiveTab('game');
  };

  const advanceTurn = useCallback(
    (currentIdx: number, totalPlayers: number) => {
      const nextIdx = (currentIdx + 1) % totalPlayers;
      setCurrentPlayerIndex(nextIdx);
      const nextPlayer = playersRef.current[nextIdx];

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
            `Putaran baru: ${rule.questionTileCount} kotak harta karun, ${rule.bombCount} bom${linkNotice} berpindah posisi secara acak!`,
            'normal'
          );
        }
      }

      if (nextPlayer) {
        if (turnNoticeTimerRef.current !== null) {
          window.clearTimeout(turnNoticeTimerRef.current);
        }
        setTurnNotice({
          id: `turn-${Date.now()}-${nextPlayer.id}`,
          player: nextPlayer,
        });
        turnNoticeTimerRef.current = window.setTimeout(() => {
          setTurnNotice(null);
          turnNoticeTimerRef.current = null;
        }, 2400);

        appendLog(
          nextPlayer,
          `Giliran berpindah ke ${nextPlayer.name}${nextPlayer.isBot ? ' (Bot)' : ''} (Petak ${nextPlayer.position}).`,
          'turn'
        );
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
      const rule = DIFFICULTY_RULES[difficultyFilter];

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
          treasuresHit: p.treasuresHit + (challenge.reason === 'bonus' ? 1 : 0),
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
          setPlayers((prev) => {
            const updated = prev.map((p, idx) =>
              idx === currentPlayerIndex
                ? { ...p, position: 100, score: p.score + 50 }
                : p
            );
            playersRef.current = updated;
            return updated;
          });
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
            setPlayers((prev) => {
              const updated = prev.map((p, idx) =>
                idx === currentPlayerIndex
                  ? { ...p, position: preRollPosition, bombsHit: p.bombsHit + 1 }
                  : p
              );
              playersRef.current = updated;
              return updated;
            });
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
            questions,
            lastQuestionIdRef.current
          );
          usedQuestionsRef.current.add(question.id);
          lastQuestionIdRef.current = question.id;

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
                link ? link.label : 'Kotak Harta Karun'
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

  // Sound effects sync for online multiplayer room
  useEffect(() => {
    if (!roomState) {
      prevOnlineSnapRef.current = null;
      onlineHopCounterRef.current = 0;
      return;
    }

    const topLog = roomState.turnLogs[0] || null;
    const challengeWrongTick = Boolean(
      roomState.activeChallenge &&
        (roomState.activeChallenge.submittedIndex !== null ||
          roomState.activeChallenge.timedOut) &&
        roomState.activeChallenge.isCorrect === false
    );

    const prev = prevOnlineSnapRef.current;
    if (prev && prev.code === roomState.code && prev.stateVersion !== roomState.stateVersion) {
      if (!prev.isRolling && roomState.isRolling) {
        onlineHopCounterRef.current = 0;
        soundFX.playDiceRoll();
      }
      if (
        roomState.isMoving &&
        roomState.highlightedTile !== null &&
        roomState.highlightedTile !== prev.highlightedTile &&
        roomState.explodingBombTile === null
      ) {
        soundFX.playStepHop(onlineHopCounterRef.current);
        onlineHopCounterRef.current += 1;
      }
      if (prev.explodingBombTile === null && roomState.explodingBombTile !== null) {
        soundFX.playBombHit();
      }
      if (!prev.winnerId && roomState.winnerId) {
        soundFX.playVictory();
      }
      if (!prev.challengeWrongTick && challengeWrongTick) {
        soundFX.playWrong();
      }
      if (topLog && topLog.id !== prev.topLogId) {
        if (topLog.outcome === 'ladder') {
          soundFX.playLadderClimb();
        } else if (topLog.outcome === 'snake') {
          soundFX.playSnakeSlide();
        } else if (topLog.outcome === 'bonus') {
          soundFX.playCorrect();
        }
      }
    }

    prevOnlineSnapRef.current = {
      code: roomState.code,
      stateVersion: roomState.stateVersion,
      isRolling: roomState.isRolling,
      highlightedTile: roomState.highlightedTile,
      explodingBombTile: roomState.explodingBombTile,
      winnerId: roomState.winnerId,
      topLogId: topLog ? topLog.id : null,
      challengeWrongTick,
    };
  }, [roomState]);

  const activePlayers: Player[] = roomState ? roomState.players : players;
  const activeCurrentPlayerIndex = roomState
    ? roomState.currentPlayerIndex
    : currentPlayerIndex;
  const activeTopic = roomState ? roomState.topic : topicFilter;
  const activeDifficulty = roomState ? roomState.difficulty : difficultyFilter;
  const activeDiceValue = roomState ? roomState.diceValue : diceValue;
  const activeIsRolling = roomState ? roomState.isRolling : isRolling;
  const activeIsMoving = roomState ? roomState.isMoving : isMoving;
  const activeHighlightedTile = roomState
    ? roomState.highlightedTile
    : highlightedTile;
  const activeExplodingBombTile = roomState
    ? roomState.explodingBombTile
    : explodingBombTile;
  const activeBombTiles = roomState ? roomState.bombTiles : bombTiles;
  const activeBonusTiles = roomState ? roomState.bonusTiles : bonusTiles;
  const activeBoardLinks = roomState ? roomState.boardLinks : boardLinks;
  const activeShiftedLinkIds = roomState ? roomState.shiftedLinkIds : shiftedLinkIds;
  const activeWinnerId = roomState ? roomState.winnerId : winnerId;
  const activeTurnLogs = roomState ? roomState.turnLogs : turnLogs;
  const activePhase: GameState = roomState
    ? roomState.phase === 'LOBBY'
      ? 'TITLE_MENU'
      : roomState.phase
    : gameState;

  const currentPlayer = activePlayers[activeCurrentPlayerIndex];
  const winner = activeWinnerId
    ? activePlayers.find((p) => p.id === activeWinnerId) ?? null
    : null;

  const isMyOnlineTurn = Boolean(
    roomState &&
      roomState.phase === 'PLAYING' &&
      currentPlayer &&
      currentPlayer.id === myPlayerId
  );

  const canRollActiveDice = roomState
    ? activeTab === 'game' &&
      roomState.phase === 'PLAYING' &&
      isMyOnlineTurn &&
      !roomState.isRolling &&
      !roomState.isMoving &&
      !roomState.activeChallenge
    : activeTab === 'game' &&
      gameState === 'PLAYING' &&
      !activeChallenge &&
      !isRolling &&
      !isMoving &&
      !players[currentPlayerIndex]?.isBot;

  // Spacebar shortcut for human turn (local & online)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && canRollActiveDice) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        if (roomState) {
          multiplayer.rollDice();
        } else {
          handleDiceRoll();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canRollActiveDice, roomState, multiplayer, handleDiceRoll]);

  const copyRoomInfo = async (text: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRoomField(field);
      window.setTimeout(() => setCopiedRoomField(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const activeTurnNoticeView = roomState
    ? roomState.turnNotice
      ? {
          id: roomState.turnNotice.id,
          name: roomState.turnNotice.playerName,
          shape: roomState.turnNotice.playerShape,
          colorHex: roomState.turnNotice.playerColor,
          isBot: Boolean(roomState.turnNotice.isBot),
        }
      : null
    : turnNotice
      ? {
          id: turnNotice.id,
          name: turnNotice.player.name,
          shape: turnNotice.player.shape,
          colorHex: turnNotice.player.colorHex,
          isBot: turnNotice.player.isBot,
        }
      : null;

  const activeRemoteChallenge = roomState?.activeChallenge || null;
  const connectedOnlineCount = roomState
    ? roomState.players.filter((p) => p.connected).length
    : 0;
  const currentOnlinePlayer = roomState
    ? roomState.players[roomState.currentPlayerIndex]
    : undefined;
  const canHostSkipDisconnected = Boolean(
    roomState &&
      isOnlineHost &&
      roomState.phase === 'PLAYING' &&
      currentOnlinePlayer &&
      !currentOnlinePlayer.connected &&
      !roomState.isRolling &&
      !roomState.isMoving &&
      !roomState.activeChallenge
  );
  const onlineInviteUrl =
    roomState && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${roomState.code}`
      : '';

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
                { id: 'treasure', label: 'Harta Karun' },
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

          {/* Zone 3: Install Offline & Primary Action */}
          <div className="shrink-0 flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={
                isOnlineMode
                  ? multiplayer.leaveRoom
                  : gameState === 'TITLE_MENU'
                    ? () => setActiveTab('game')
                    : handleResetToSetup
              }
              className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {isOnlineMode
                ? 'Keluar Room'
                : gameState === 'TITLE_MENU'
                  ? 'Atur Permainan'
                  : 'Permainan Baru'}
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
              { id: 'treasure', label: 'Harta Karun' },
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
              onImportQuestions={handleImportQuestions}
              onFetchPublicSheet={handleFetchPublicSheet}
              onLogout={() => setAdminToken(null)}
            />
          ) : (
            <AdminLoginView
              onAuthenticated={(token) => setAdminToken(token)}
              onBackToGame={() => setActiveTab('game')}
            />
          ))}
        {activeTab === 'treasure' && <TreasureHuntGame questions={questions} />}
        {activeTab === 'rules' && <RulesView />}
        {activeTab === 'stats' && (
          <StatsView
            players={activePlayers}
            hasStarted={
              isOnlineMode
                ? roomState!.phase !== 'LOBBY'
                : gameState !== 'TITLE_MENU'
            }
            selectedTopic={activeTopic}
            selectedDifficulty={activeDifficulty}
            onGoToGame={() => setActiveTab('game')}
            authUser={multiplayer.authUser}
            authReady={multiplayer.authReady}
            authLoading={multiplayer.authLoading}
            onSignInGoogle={multiplayer.signInGoogle}
            activeRoomCodes={spectator.activeRoomCodes}
            spectatedRoom={spectator.spectatedRoom}
            spectatorStatus={spectator.spectatorStatus}
            spectatorError={spectator.spectatorError}
            onStartSpectating={spectator.startSpectating}
            onStopSpectating={spectator.stopSpectating}
            onClearSpectatorError={spectator.clearSpectatorError}
          />
        )}

        {activeTab === 'game' && !isOnlineMode && gameState === 'TITLE_MENU' && (
          <SetupScreen
            totalQuestions={questions.length}
            initialRoomCode={initialRoomCode}
            connectionStatus={multiplayer.connectionStatus}
            roomError={multiplayer.roomError}
            authUser={multiplayer.authUser}
            authReady={multiplayer.authReady}
            authLoading={multiplayer.authLoading}
            onSignInGoogle={multiplayer.signInGoogle}
            onSignOutGoogle={multiplayer.signOutGoogle}
            onStartGame={handleStartGame}
            onCreateOnlineRoom={(params) => {
              setActiveTab('game');
              multiplayer.createRoom(params);
            }}
            onJoinOnlineRoom={(params) => {
              setActiveTab('game');
              multiplayer.joinRoom(params);
            }}
            onClearRoomError={multiplayer.clearRoomError}
            onOpenQuestionBank={() => setActiveTab('bank')}
          />
        )}

        {activeTab === 'game' && isOnlineMode && roomState?.phase === 'LOBBY' && (
          <RoomLobbyView
            room={roomState}
            myPlayerId={myPlayerId}
            connectionStatus={multiplayer.connectionStatus}
            onUpdateSettings={multiplayer.updateSettings}
            onUpdatePlayerName={multiplayer.updatePlayerName}
            onStartGame={multiplayer.startGame}
            onLeaveRoom={multiplayer.leaveRoom}
            onSendMessage={multiplayer.sendChatMessage}
          />
        )}

        {activeTab === 'game' &&
          (activePhase === 'PLAYING' || activePhase === 'GAME_OVER') &&
          currentPlayer && (
            <div className="space-y-4">
              {isOnlineMode && roomState && (
                <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      {multiplayer.connectionStatus === 'reconnecting' ? (
                        <WifiOff className="w-4 h-4 text-amber-600" />
                      ) : (
                        <Wifi className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>Room</span>
                      <span className="font-math tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-900">
                        {roomState.code}
                      </span>
                    </span>
                    <span className="text-slate-500 font-math tabular-nums">
                      {connectedOnlineCount}/{roomState.players.length} perangkat aktif
                    </span>
                    {multiplayer.connectionStatus === 'reconnecting' && (
                      <span className="text-amber-700 font-medium">
                        Menyambungkan ulang...
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canHostSkipDisconnected && (
                      <button
                        type="button"
                        onClick={multiplayer.skipDisconnectedTurn}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Lewati Giliran Offline</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => copyRoomInfo(roomState.code, 'code')}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {copiedRoomField === 'code' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>
                        {copiedRoomField === 'code' ? 'Tersalin' : 'Salin Kode'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => copyRoomInfo(onlineInviteUrl, 'link')}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {copiedRoomField === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedRoomField === 'link'
                          ? 'Tautan Tersalin'
                          : 'Salin Tautan'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Dominant Left/Center Stage: 10x10 Board */}
                <div className="lg:col-span-7 xl:col-span-8 space-y-3">
                  <GameBoard
                    players={activePlayers}
                    currentPlayerIndex={activeCurrentPlayerIndex}
                    bombTiles={activeBombTiles}
                    bonusTiles={activeBonusTiles}
                    boardLinks={activeBoardLinks}
                    shiftedLinkIds={activeShiftedLinkIds}
                    highlightedTile={activeHighlightedTile}
                    explodingBombTile={activeExplodingBombTile}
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
                      <TreasureChestIcon className="w-4 h-4 shrink-0" aria-hidden={true} />
                      <span>Harta Karun Soal (+2 Langkah)</span>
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
                  <section
                    className={`bg-white rounded-2xl border p-5 space-y-4 transition-all duration-200 ${
                      activeTurnNoticeView && activePhase === 'PLAYING'
                        ? 'border-indigo-300 ring-2 ring-indigo-500/20'
                        : 'border-slate-200'
                    }`}
                  >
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
                            {isOnlineMode && currentPlayer.id === myPlayerId
                              ? ' (Giliran Anda)'
                              : ''}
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

                    {activeTurnNoticeView && activePhase === 'PLAYING' && (
                      <div
                        key={activeTurnNoticeView.id}
                        role="status"
                        aria-live="polite"
                        className="animate-turn-notice flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 text-xs text-indigo-950"
                      >
                        <PlayerTokenIcon
                          shape={activeTurnNoticeView.shape}
                          colorHex={activeTurnNoticeView.colorHex}
                          size={16}
                          className="shrink-0"
                        />
                        <span className="font-medium truncate">
                          Giliran berpindah ke{' '}
                          <strong className="font-semibold text-indigo-900">
                            {activeTurnNoticeView.name}
                          </strong>
                          {activeTurnNoticeView.isBot ? ' (Bot)' : ''}
                        </span>
                      </div>
                    )}

                    {activeRemoteChallenge &&
                      activeRemoteChallenge.playerId !== myPlayerId && (
                        <div
                          role="status"
                          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 font-medium"
                        >
                          {activeRemoteChallenge.submittedIndex === null &&
                          !activeRemoteChallenge.timedOut
                            ? `${activeRemoteChallenge.playerName} sedang menjawab soal di petak ${activeRemoteChallenge.tile}...`
                            : activeRemoteChallenge.isCorrect
                              ? `${activeRemoteChallenge.playerName} menjawab benar!`
                              : `${activeRemoteChallenge.playerName} menjawab belum tepat.`}
                        </div>
                      )}

                    <DiceWidget
                      value={activeDiceValue}
                      isRolling={activeIsRolling}
                      disabled={!canRollActiveDice}
                      playerName={currentPlayer.name}
                      isBotTurn={
                        isOnlineMode ? !isMyOnlineTurn : currentPlayer.isBot
                      }
                      waitingMessage={
                        isOnlineMode && !isMyOnlineTurn
                          ? `Menunggu giliran ${currentPlayer.name} dari perangkat lain`
                          : undefined
                      }
                      onRoll={isOnlineMode ? multiplayer.rollDice : handleDiceRoll}
                    />

                    <div className="space-y-1 pt-1">
                      <div className="text-xs text-slate-500">
                        Fokus: <span className="font-medium text-slate-700">{TOPIC_SHORT_LABELS[activeTopic]}</span>{' '}
                        <span aria-hidden="true">·</span>{' '}
                        <span className="font-medium text-slate-700">
                          Level {DIFFICULTY_LABELS[activeDifficulty]}
                        </span>
                      </div>
                      <p className="text-[11px] font-math text-slate-600 tabular-nums leading-relaxed">
                        {DIFFICULTY_RULES[activeDifficulty].summary}
                      </p>
                    </div>
                  </section>

                  {/* Player Standings */}
                  <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <h2 className="font-display font-bold text-sm text-slate-900">
                      Posisi &amp; Skor Pemain
                    </h2>
                    <div className="divide-y divide-slate-100">
                      {activePlayers.map((p, idx) => {
                        const isTurn =
                          idx === activeCurrentPlayerIndex && activePhase === 'PLAYING';
                        const totalQ = p.correctCount + p.wrongCount;
                        const roomPlayer = isOnlineMode
                          ? roomState?.players[idx]
                          : undefined;
                        const isMe = isOnlineMode && p.id === myPlayerId;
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
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-sm text-slate-900 truncate">
                                  {p.name}
                                  {isMe ? ' (Anda)' : ''}
                                  {isTurn ? ' · Aktif' : ''}
                                  {roomPlayer && !roomPlayer.connected ? (
                                    <span className="ml-1.5 text-[11px] font-normal text-amber-700">
                                      (Terputus)
                                    </span>
                                  ) : null}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 font-math tabular-nums">
                                  <span>
                                    Benar {p.correctCount}/{totalQ}
                                  </span>
                                  <span
                                    className="inline-flex items-center gap-1 text-rose-700"
                                    title="Jumlah terkena bom"
                                  >
                                    <Bomb className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>Bom {p.bombsHit}</span>
                                  </span>
                                  <span
                                    className="inline-flex items-center gap-1 text-amber-700"
                                    title="Jumlah dapat harta karun soal"
                                  >
                                    <TreasureChestIcon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                                    <span>Harta Karun {p.treasuresHit}</span>
                                  </span>
                                </div>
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

                  {/* Online Room Chat */}
                  {isOnlineMode && roomState && (
                    <RoomChatPanel
                      messages={roomState.chatMessages || []}
                      myPlayerId={myPlayerId}
                      roomCode={roomState.code}
                      onSendMessage={multiplayer.sendChatMessage}
                    />
                  )}

                  {/* Recent Move Feed */}
                  <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <h2 className="font-display font-bold text-sm text-slate-900">
                      Riwayat Langkah
                    </h2>
                    <div className="divide-y divide-slate-100">
                      {activeTurnLogs.map((entry) => {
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
            </div>
          )}
      </main>

      {/* PLSV Challenge Modal (Local & Bot) */}
      {!isOnlineMode && activeChallenge && currentPlayer && !currentPlayer.isBot && (
        <PLSVQuizModal
          challenge={activeChallenge}
          player={currentPlayer}
          difficultyRule={DIFFICULTY_RULES[difficultyFilter]}
          onComplete={(isCorrect) =>
            applyChallengeOutcome(activeChallenge, currentPlayerIndex, isCorrect)
          }
        />
      )}

      {/* PLSV Challenge Modal (Online Multiplayer Active Player Only) */}
      {isOnlineMode &&
        activeRemoteChallenge &&
        activeRemoteChallenge.playerId === myPlayerId &&
        currentPlayer && (
          <PLSVQuizModal
            challenge={activeRemoteChallenge}
            player={currentPlayer}
            difficultyRule={DIFFICULTY_RULES[activeDifficulty]}
            onComplete={() => {}}
            onlineChallenge={activeRemoteChallenge}
            onSubmitOnlineAnswer={multiplayer.submitAnswer}
            onContinueOnline={multiplayer.continueAfterChallenge}
          />
        )}

      {/* Victory Modal */}
      {activePhase === 'GAME_OVER' && winner && activeTab === 'game' && (
        <VictoryModal
          winner={winner}
          players={activePlayers}
          topic={activeTopic}
          difficulty={activeDifficulty}
          onPlayAgain={
            isOnlineMode ? multiplayer.restartToLobby : handleResetToSetup
          }
          onViewStats={() => setActiveTab('stats')}
          isOnline={isOnlineMode}
          isHost={isOnlineHost}
          onLeaveRoom={isOnlineMode ? multiplayer.leaveRoom : undefined}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
