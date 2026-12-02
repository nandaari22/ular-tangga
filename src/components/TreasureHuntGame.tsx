import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Bot,
  CheckCircle2,
  Coins,
  Compass,
  Heart,
  HelpCircle,
  MapPin,
  Radar,
  RotateCcw,
  Sparkles,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  DIFFICULTY_LABELS,
  TOKEN_PRESETS,
  TOPIC_LABELS,
  TOPIC_SHORT_LABELS,
} from '../data/boardConfig';
import { ALL_QUESTIONS, pickRandomQuestion } from '../data/plsvQuestions';
import {
  DifficultyLevel,
  GameState,
  PLSVQuestion,
  PlayerTokenShape,
  TopicCategory,
} from '../types/game';
import { soundFX } from '../utils/sound';
import { MathText } from './MathText';
import { PlayerTokenIcon } from './PlayerTokenIcon';
import { TreasureChestIcon } from './TreasureChestIcon';

type TreasureMode = 'solo' | 'local' | 'bot';
type TileKind = 'chest' | 'coin' | 'compass' | 'energy' | 'bomb' | 'clue';
type ChestOutcome = 'hidden' | 'claimed' | 'failed';

interface TreasureDifficultySpec {
  level: DifficultyLevel;
  label: string;
  gridSize: number;
  chestCount: number;
  bombCount: number;
  coinCount: number;
  compassCount: number;
  energyTileCount: number;
  energyTileValue: number;
  startEnergy: number;
  maxEnergy: number;
  correctEnergyBonus: number;
  radarCount: number;
  chestPoints: number;
  wrongPenaltyPoints: number;
  wrongPenaltyEnergy: number;
  bombPenaltyPoints: number;
  bombPenaltyEnergy: number;
  botAccuracy: number;
  summary: string;
}

const TREASURE_RULES: Record<DifficultyLevel, TreasureDifficultySpec> = {
  mudah: {
    level: 'mudah',
    label: 'Mudah',
    gridSize: 10,
    chestCount: 25,
    bombCount: 6,
    coinCount: 6,
    compassCount: 3,
    energyTileCount: 5,
    energyTileValue: 10,
    startEnergy: 35,
    maxEnergy: 55,
    correctEnergyBonus: 2,
    wrongPenaltyEnergy: 2,
    bombPenaltyEnergy: 10,
    radarCount: 3,
    chestPoints: 20,
    wrongPenaltyPoints: 10,
    bombPenaltyPoints: 5,
    botAccuracy: 0.7,
    summary:
      '100 kotak · 25 Harta · 6 Bom · 5 Energi (+10) · Energi awal 35 · Benar +2 / +20 poin · Salah -2 energi · Kena bom -10 energi / -5 poin & acak',
  },
  sedang: {
    level: 'sedang',
    label: 'Sedang',
    gridSize: 10,
    chestCount: 30,
    bombCount: 10,
    coinCount: 6,
    compassCount: 3,
    energyTileCount: 8,
    energyTileValue: 15,
    startEnergy: 50,
    maxEnergy: 70,
    correctEnergyBonus: 5,
    wrongPenaltyEnergy: 5,
    bombPenaltyEnergy: 25,
    radarCount: 3,
    chestPoints: 30,
    wrongPenaltyPoints: 15,
    bombPenaltyPoints: 8,
    botAccuracy: 0.62,
    summary:
      '100 kotak · 30 Harta · 10 Bom · 8 Energi (+15) · Energi awal 50 · Benar +5 / +30 poin · Salah -5 energi · Kena bom -25 energi / -8 poin & acak',
  },
  sulit: {
    level: 'sulit',
    label: 'Sulit',
    gridSize: 10,
    chestCount: 40,
    bombCount: 15,
    coinCount: 4,
    compassCount: 3,
    energyTileCount: 5,
    energyTileValue: 25,
    startEnergy: 65,
    maxEnergy: 90,
    correctEnergyBonus: 10,
    wrongPenaltyEnergy: 8,
    bombPenaltyEnergy: 35,
    radarCount: 3,
    chestPoints: 35,
    wrongPenaltyPoints: 15,
    bombPenaltyPoints: 10,
    botAccuracy: 0.55,
    summary:
      '100 kotak · 40 Harta · 15 Bom · 5 Energi (+25) · Energi awal 65 · Benar +10 / +35 poin · Salah -8 energi · Kena bom -35 energi / -10 poin & acak',
  },
};

interface TreasureTile {
  index: number;
  row: number;
  col: number;
  coord: string;
  kind: TileKind;
  revealed: boolean;
  chestOutcome: ChestOutcome;
  claimedByPlayerId?: string;
  revealedByPlayerId?: string;
  adjacentBombs: number;
  radarSummary?: {
    chests: number;
    bombs: number;
  };
  compassHint?: string;
}

interface TreasurePlayer {
  id: string;
  name: string;
  isBot: boolean;
  shape: PlayerTokenShape;
  colorHex: string;
  score: number;
  lives: number;
  energy: number;
  radarsLeft: number;
  chestsFound: number;
  coinsFound: number;
  bombsHit: number;
  correctCount: number;
  wrongCount: number;
}

interface ExpeditionLogEntry {
  id: string;
  playerName: string;
  playerColor: string;
  playerShape: PlayerTokenShape;
  message: string;
  tone: 'chest' | 'coin' | 'compass' | 'bomb' | 'radar' | 'clue' | 'win';
}

interface PendingChestQuiz {
  tileIndex: number;
  tileCoord: string;
  playerId: string;
  question: PLSVQuestion;
}

interface TreasureHuntGameProps {
  questions: PLSVQuestion[];
}

const COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const MAX_LIVES = 5;
const LS_P1_NAME = 'treasure_p1_name';
const LS_P2_NAME = 'treasure_p2_name';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getCoordLabel(row: number, col: number): string {
  return `${COL_LETTERS[col] ?? '?'}${row + 1}`;
}

function getDirectionArrow(fromRow: number, fromCol: number, toRow: number, toCol: number): string {
  const dr = toRow - fromRow;
  const dc = toCol - fromCol;
  if (dr === 0 && dc === 0) return '•';
  const vertical = dr < 0 ? '↑' : dr > 0 ? '↓' : '';
  const horizontal = dc < 0 ? '←' : dc > 0 ? '→' : '';
  if (vertical === '↑' && horizontal === '→') return '↗';
  if (vertical === '↑' && horizontal === '←') return '↖';
  if (vertical === '↓' && horizontal === '→') return '↘';
  if (vertical === '↓' && horizontal === '←') return '↙';
  return vertical || horizontal;
}

function recomputeAdjacentBombs(
  tiles: TreasureTile[],
  gridSize: number
): TreasureTile[] {
  return tiles.map((tile) => {
    let bombs = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = tile.row + dr;
        const nc = tile.col + dc;
        if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
          const neighbor = tiles[nr * gridSize + nc];
          if (neighbor.kind === 'bomb' && !neighbor.revealed) {
            bombs += 1;
          }
        }
      }
    }
    return { ...tile, adjacentBombs: bombs };
  });
}

function createTreasureBoard(spec: TreasureDifficultySpec): TreasureTile[] {
  const total = spec.gridSize * spec.gridSize;
  const kinds: TileKind[] = [];

  for (let i = 0; i < spec.chestCount; i++) kinds.push('chest');
  for (let i = 0; i < spec.bombCount; i++) kinds.push('bomb');
  for (let i = 0; i < spec.coinCount; i++) kinds.push('coin');
  for (let i = 0; i < spec.compassCount; i++) kinds.push('compass');
  for (let i = 0; i < spec.energyTileCount; i++) kinds.push('energy');
  while (kinds.length < total) kinds.push('clue');

  const shuffled = shuffleArray(kinds);

  const tiles: TreasureTile[] = shuffled.map((kind, idx) => {
    const row = Math.floor(idx / spec.gridSize);
    const col = idx % spec.gridSize;
    return {
      index: idx,
      row,
      col,
      coord: getCoordLabel(row, col),
      kind,
      revealed: false,
      chestOutcome: 'hidden',
      adjacentBombs: 0,
    };
  });

  return recomputeAdjacentBombs(tiles, spec.gridSize);
}

function relocateBombsAndChestsAfterBombHit(
  tiles: TreasureTile[],
  triggeredTileIndex: number,
  triggeredByPlayerId: string,
  spec: TreasureDifficultySpec
): TreasureTile[] {
  // First mark the triggered tile as revealed bomb crater
  const working = tiles.map((t) =>
    t.index === triggeredTileIndex
      ? { ...t, revealed: true, revealedByPlayerId: triggeredByPlayerId }
      : { ...t, radarSummary: undefined }
  );

  const unrevealedIndices: number[] = [];
  let hiddenChests = 0;
  let unrevealedCoins = 0;
  let unrevealedCompasses = 0;
  let unrevealedEnergies = 0;

  for (const tile of working) {
    if (!tile.revealed) {
      unrevealedIndices.push(tile.index);
      if (tile.kind === 'chest' && tile.chestOutcome === 'hidden') {
        hiddenChests += 1;
      } else if (tile.kind === 'coin') {
        unrevealedCoins += 1;
      } else if (tile.kind === 'compass') {
        unrevealedCompasses += 1;
      } else if (tile.kind === 'energy') {
        unrevealedEnergies += 1;
      }
    }
  }

  if (unrevealedIndices.length > 0) {
    const slots = unrevealedIndices.length;
    const chestsToPlace = Math.min(hiddenChests, slots);
    const bombsToPlace = Math.min(spec.bombCount, Math.max(0, slots - chestsToPlace));
    const coinsToPlace = Math.min(
      unrevealedCoins,
      Math.max(0, slots - chestsToPlace - bombsToPlace)
    );
    const compassesToPlace = Math.min(
      unrevealedCompasses,
      Math.max(0, slots - chestsToPlace - bombsToPlace - coinsToPlace)
    );
    const energiesToPlace = Math.min(
      unrevealedEnergies,
      Math.max(0, slots - chestsToPlace - bombsToPlace - coinsToPlace - compassesToPlace)
    );

    const newKinds: TileKind[] = [];
    for (let i = 0; i < chestsToPlace; i++) newKinds.push('chest');
    for (let i = 0; i < bombsToPlace; i++) newKinds.push('bomb');
    for (let i = 0; i < coinsToPlace; i++) newKinds.push('coin');
    for (let i = 0; i < compassesToPlace; i++) newKinds.push('compass');
    for (let i = 0; i < energiesToPlace; i++) newKinds.push('energy');
    while (newKinds.length < slots) newKinds.push('clue');

    const shuffledKinds = shuffleArray(newKinds);

    unrevealedIndices.forEach((tileIdx, i) => {
      working[tileIdx] = {
        ...working[tileIdx],
        kind: shuffledKinds[i],
        chestOutcome: 'hidden',
        radarSummary: undefined,
      };
    });
  }

  // Recompute adjacent bombs and update already-revealed compass hints
  const withBombsUpdated = recomputeAdjacentBombs(working, spec.gridSize);
  return withBombsUpdated.map((t) => {
    if (t.revealed && t.kind === 'compass') {
      const nearest = findNearestHiddenChest(t.row, t.col, withBombsUpdated);
      return {
        ...t,
        compassHint: nearest ? `${nearest.arrow} ${nearest.distance} petak` : 'Selesai',
      };
    }
    return t;
  });
}

function findNearestHiddenChest(
  fromRow: number,
  fromCol: number,
  tiles: TreasureTile[]
): { tile: TreasureTile; distance: number; arrow: string } | null {
  const hiddenChests = tiles.filter(
    (t) => t.kind === 'chest' && !t.revealed && t.chestOutcome === 'hidden'
  );
  if (hiddenChests.length === 0) return null;

  let best = hiddenChests[0];
  let bestDist = Math.abs(best.row - fromRow) + Math.abs(best.col - fromCol);

  for (let i = 1; i < hiddenChests.length; i++) {
    const candidate = hiddenChests[i];
    const dist = Math.abs(candidate.row - fromRow) + Math.abs(candidate.col - fromCol);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }

  return {
    tile: best,
    distance: bestDist,
    arrow: getDirectionArrow(fromRow, fromCol, best.row, best.col),
  };
}

function chooseBotTileIndex(tiles: TreasureTile[], gridSize: number): number | null {
  const unrevealed = tiles.filter((t) => !t.revealed);
  if (unrevealed.length === 0) return null;

  const revealedClues = tiles.filter((t) => t.revealed && t.kind === 'clue');
  const hiddenChestsExist = tiles.some(
    (t) => t.kind === 'chest' && !t.revealed && t.chestOutcome === 'hidden'
  );

  let bestScore = -Infinity;
  let bestIndices: number[] = [];

  for (const candidate of unrevealed) {
    let heuristic = Math.random() * 1.5;

    // Avoid neighbors of high-bomb-count clues
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = candidate.row + dr;
        const nc = candidate.col + dc;
        if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
          const nb = tiles[nr * gridSize + nc];
          if (nb.revealed) {
            if (nb.adjacentBombs === 0) {
              heuristic += 4;
            } else {
              heuristic -= nb.adjacentBombs * 1.2;
            }
          }
        }
      }
    }

    // Prefer tiles near known clue distances when chests remain
    if (hiddenChestsExist && revealedClues.length > 0) {
      const sampleClue = revealedClues[revealedClues.length - 1];
      const nearest = findNearestHiddenChest(sampleClue.row, sampleClue.col, tiles);
      if (nearest) {
        const distFromClue =
          Math.abs(candidate.row - sampleClue.row) +
          Math.abs(candidate.col - sampleClue.col);
        if (distFromClue === nearest.distance) {
          heuristic += 2.5;
        }
      }
    }

    if (heuristic > bestScore) {
      bestScore = heuristic;
      bestIndices = [candidate.index];
    } else if (Math.abs(heuristic - bestScore) < 0.01) {
      bestIndices.push(candidate.index);
    }
  }

  return bestIndices[Math.floor(Math.random() * bestIndices.length)] ?? unrevealed[0].index;
}

export const TreasureHuntGame: React.FC<TreasureHuntGameProps> = ({ questions }) => {
  // Setup options
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [mode, setMode] = useState<TreasureMode>('bot');
  const [topic, setTopic] = useState<TopicCategory>('all');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('sedang');
  const [p1Name, setP1Name] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_P1_NAME) || 'Penjelajah 1';
    } catch {
      return 'Penjelajah 1';
    }
  });
  const [p2Name, setP2Name] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_P2_NAME) || 'Penjelajah 2';
    } catch {
      return 'Penjelajah 2';
    }
  });

  // Active gameplay state
  const [tiles, setTiles] = useState<TreasureTile[]>([]);
  const [players, setPlayers] = useState<TreasurePlayer[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState<number>(0);
  const [turnCount, setTurnCount] = useState<number>(1);
  const [radarArmed, setRadarArmed] = useState<boolean>(false);
  const [radarFlashCoords, setRadarFlashCoords] = useState<number[]>([]);
  const [explodingTileIndex, setExplodingTileIndex] = useState<number | null>(null);
  const [bombRelocatedBanner, setBombRelocatedBanner] = useState<string | null>(null);
  const [claimSuccessBanner, setClaimSuccessBanner] = useState<string | null>(null);
  const [lastActionBanner, setLastActionBanner] = useState<string>('');
  const [logs, setLogs] = useState<ExpeditionLogEntry[]>([]);
  const [pendingQuiz, setPendingQuiz] = useState<PendingChestQuiz | null>(null);

  // Quiz modal local state
  const [selectedQuizOption, setSelectedQuizOption] = useState<number | null>(null);
  const [showQuizHint, setShowQuizHint] = useState<boolean>(false);

  // Audio mute state synced with global soundFX
  const [isMuted, setIsMuted] = useState<boolean>(() => soundFX.muted);

  const usedQuestionIdsRef = useRef<Set<string>>(new Set());
  const lastQuestionIdRef = useRef<string | null>(null);

  const spec = TREASURE_RULES[difficulty];
  const currentPlayer = players[currentPlayerIndex] ?? null;

  useEffect(() => {
    try {
      localStorage.setItem(LS_P1_NAME, p1Name);
    } catch {
      // Ignore storage errors
    }
  }, [p1Name]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_P2_NAME, p2Name);
    } catch {
      // Ignore storage errors
    }
  }, [p2Name]);

  const appendLog = useCallback(
    (player: TreasurePlayer, message: string, tone: ExpeditionLogEntry['tone']) => {
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          playerName: player.name,
          playerColor: player.colorHex,
          playerShape: player.shape,
          message,
          tone,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const startExpedition = useCallback(() => {
    const activeSpec = TREASURE_RULES[difficulty];
    const cleanP1 = p1Name.trim().slice(0, 24) || 'Penjelajah 1';
    const cleanP2 = p2Name.trim().slice(0, 24) || 'Penjelajah 2';

    const initialPlayers: TreasurePlayer[] = [
      {
        id: 'tp-1',
        name: cleanP1,
        isBot: false,
        shape: TOKEN_PRESETS[0].shape,
        colorHex: TOKEN_PRESETS[0].colorHex,
        score: 0,
        lives: MAX_LIVES,
        energy: activeSpec.startEnergy,
        radarsLeft: activeSpec.radarCount,
        chestsFound: 0,
        coinsFound: 0,
        bombsHit: 0,
        correctCount: 0,
        wrongCount: 0,
      },
    ];

    if (mode === 'local') {
      initialPlayers.push({
        id: 'tp-2',
        name: cleanP2,
        isBot: false,
        shape: TOKEN_PRESETS[1].shape,
        colorHex: TOKEN_PRESETS[1].colorHex,
        score: 0,
        lives: MAX_LIVES,
        energy: activeSpec.startEnergy,
        radarsLeft: activeSpec.radarCount,
        chestsFound: 0,
        coinsFound: 0,
        bombsHit: 0,
        correctCount: 0,
        wrongCount: 0,
      });
    } else if (mode === 'bot') {
      initialPlayers.push({
        id: 'tp-bot',
        name: 'Bot Penjelajah',
        isBot: true,
        shape: TOKEN_PRESETS[2].shape,
        colorHex: TOKEN_PRESETS[2].colorHex,
        score: 0,
        lives: MAX_LIVES,
        energy: activeSpec.startEnergy,
        radarsLeft: activeSpec.radarCount,
        chestsFound: 0,
        coinsFound: 0,
        bombsHit: 0,
        correctCount: 0,
        wrongCount: 0,
      });
    }

    usedQuestionIdsRef.current.clear();
    lastQuestionIdRef.current = null;

    setTiles(createTreasureBoard(activeSpec));
    setPlayers(initialPlayers);
    setCurrentPlayerIndex(0);
    setTurnCount(1);
    setRadarArmed(false);
    setRadarFlashCoords([]);
    setBombRelocatedBanner(null);
    setPendingQuiz(null);
    setSelectedQuizOption(null);
    setShowQuizHint(false);
    setLastActionBanner(
      `Ekspedisi 100 kotak dimulai! Temukan ${activeSpec.chestCount} harta karun dan hindari ${activeSpec.bombCount} bom.`
    );
    setLogs([
      {
        id: `start-${Date.now()}`,
        playerName: initialPlayers[0].name,
        playerColor: initialPlayers[0].colorHex,
        playerShape: initialPlayers[0].shape,
        message: `Ekspedisi 100 kotak (${activeSpec.gridSize}×${activeSpec.gridSize}) dimulai (${TOPIC_SHORT_LABELS[topic]} · ${activeSpec.label}).`,
        tone: 'clue',
      },
    ]);
    setGameState('PLAYING');
  }, [difficulty, mode, p1Name, p2Name, topic]);

  const finishIfComplete = useCallback(
    (nextTiles: TreasureTile[], nextPlayers: TreasurePlayer[], activeIdx: number) => {
      const remainingChests = nextTiles.filter(
        (t) => t.kind === 'chest' && t.chestOutcome === 'hidden'
      ).length;
      const defeatedPlayer = nextPlayers.find((p) => p.lives <= 0);
      const anyActiveWithEnergy = nextPlayers.some((p) => p.lives > 0 && p.energy > 0);

      if (defeatedPlayer) {
        const survivor = nextPlayers.find((p) => p.lives > 0);
        if (survivor) {
          soundFX.playVictory();
        } else {
          soundFX.playWrong();
        }
        const reason = survivor
          ? `${defeatedPlayer.name} kehabisan 5 nyawa dan dinyatakan kalah! ${survivor.name} menang!`
          : `${defeatedPlayer.name} kehabisan 5 nyawa dan dinyatakan kalah!`;
        setLastActionBanner(reason);
        appendLog(defeatedPlayer, reason, 'bomb');
        setGameState('GAME_OVER');
        return true;
      }

      if (remainingChests === 0 || !anyActiveWithEnergy) {
        soundFX.playVictory();
        const reason =
          remainingChests === 0
            ? 'Semua peti harta karun telah ditemukan!'
            : 'Semua penjelajah kehabisan energi!';
        setLastActionBanner(reason);
        const actor = nextPlayers[activeIdx] ?? nextPlayers[0];
        if (actor) {
          appendLog(actor, reason, 'win');
        }
        setGameState('GAME_OVER');
        return true;
      }

      // Advance to next surviving player who still has energy > 0
      const totalPlayers = nextPlayers.length;
      let nextIdx = (activeIdx + 1) % totalPlayers;
      for (let step = 0; step < totalPlayers; step++) {
        if (nextPlayers[nextIdx].lives > 0 && nextPlayers[nextIdx].energy > 0) break;
        nextIdx = (nextIdx + 1) % totalPlayers;
      }
      setCurrentPlayerIndex(nextIdx);
      setTurnCount((t) => t + 1);
      return false;
    },
    [appendLog]
  );

  const handleRadarScan = useCallback(
    (centerIndex: number) => {
      if (!currentPlayer || currentPlayer.radarsLeft <= 0 || currentPlayer.isBot) return;
      const center = tiles[centerIndex];
      if (!center) return;

      const scannedIndices: number[] = [];
      let chests = 0;
      let bombs = 0;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = center.row + dr;
          const nc = center.col + dc;
          if (nr >= 0 && nr < spec.gridSize && nc >= 0 && nc < spec.gridSize) {
            const idx = nr * spec.gridSize + nc;
            scannedIndices.push(idx);
            const t = tiles[idx];
            if (!t.revealed) {
              if (t.kind === 'chest' && t.chestOutcome === 'hidden') chests += 1;
              if (t.kind === 'bomb') bombs += 1;
            }
          }
        }
      }

      soundFX.playStepHop();

      setTiles((prev) =>
        prev.map((t) =>
          t.index === centerIndex
            ? { ...t, radarSummary: { chests, bombs } }
            : t
        )
      );
      setPlayers((prev) =>
        prev.map((p, idx) =>
          idx === currentPlayerIndex
            ? { ...p, radarsLeft: Math.max(0, p.radarsLeft - 1) }
            : p
        )
      );
      setRadarFlashCoords(scannedIndices);
      setRadarArmed(false);
      const summaryMsg = `Radar di ${center.coord} (area 3×3): ${chests} peti tersembunyi, ${bombs} ranjau bom.`;
      setLastActionBanner(summaryMsg);
      appendLog(currentPlayer, summaryMsg, 'radar');
    },
    [appendLog, currentPlayer, currentPlayerIndex, spec.gridSize, tiles]
  );

  // Clear radar flash highlight after 1.6s
  useEffect(() => {
    if (radarFlashCoords.length === 0) return;
    const timer = window.setTimeout(() => setRadarFlashCoords([]), 1600);
    return () => window.clearTimeout(timer);
  }, [radarFlashCoords]);

  // Clear bomb relocation alert after 3.2s
  useEffect(() => {
    if (!bombRelocatedBanner) return;
    const timer = window.setTimeout(() => setBombRelocatedBanner(null), 3200);
    return () => window.clearTimeout(timer);
  }, [bombRelocatedBanner]);

  // Clear claim success banner after 2.5s
  useEffect(() => {
    if (!claimSuccessBanner) return;
    const timer = window.setTimeout(() => setClaimSuccessBanner(null), 2500);
    return () => window.clearTimeout(timer);
  }, [claimSuccessBanner]);

  const executeTileDig = useCallback(
    (tileIndex: number) => {
      if (gameState !== 'PLAYING' || pendingQuiz || !currentPlayer) return;
      if (currentPlayer.energy <= 0) return;

      const target = tiles[tileIndex];
      if (!target || target.revealed) return;

      // Spend 1 energy to explore
      const baseEnergyAfterDig = Math.max(0, currentPlayer.energy - 1);

      if (target.kind === 'chest') {
        soundFX.playStepHop();
        const pool = questions.length > 0 ? questions : ALL_QUESTIONS;
        const picked = pickRandomQuestion(
          topic,
          difficulty,
          usedQuestionIdsRef.current,
          pool,
          lastQuestionIdRef.current
        );
        usedQuestionIdsRef.current.add(picked.id);
        lastQuestionIdRef.current = picked.id;

        if (currentPlayer.isBot) {
          // Bot attempts the chest question automatically
          const botRight = Math.random() < spec.botAccuracy;
          const nextTiles = tiles.map((t) =>
            t.index === tileIndex
              ? {
                  ...t,
                  revealed: true,
                  revealedByPlayerId: currentPlayer.id,
                  claimedByPlayerId: botRight ? currentPlayer.id : undefined,
                  chestOutcome: (botRight ? 'claimed' : 'failed') as ChestOutcome,
                }
              : t
          );

          const nextPlayers = players.map((p, idx) => {
            if (idx !== currentPlayerIndex) return p;
            if (botRight) {
              return {
                ...p,
                score: p.score + spec.chestPoints,
                energy: Math.min(spec.maxEnergy, baseEnergyAfterDig + 1),
                chestsFound: p.chestsFound + 1,
                correctCount: p.correctCount + 1,
              };
            }
            return {
              ...p,
              score: Math.max(0, p.score - spec.wrongPenaltyPoints),
              energy: Math.max(0, baseEnergyAfterDig - spec.wrongPenaltyEnergy),
              wrongCount: p.wrongCount + 1,
            };
          });

          if (botRight) {
            soundFX.playCorrect();
            setClaimSuccessBanner(`✨ ${currentPlayer.name} MENEMUKAN HARTA KARUN! (+${spec.chestPoints} poin) ✨`);
          } else {
            soundFX.playWrong();
          }

          const msg = botRight
            ? `Menemukan peti di ${target.coord} & menjawab soal dengan benar (+${spec.chestPoints} poin).`
            : `Menemukan peti di ${target.coord}, namun salah menjawab soal (-${spec.wrongPenaltyPoints} poin).`;

          setTiles(nextTiles);
          setPlayers(nextPlayers);
          setLastActionBanner(`${currentPlayer.name}: ${msg}`);
          appendLog(currentPlayer, msg, 'chest');
          finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
          return;
        }

        // Human player: deduct dig energy & open quiz modal
        setTiles((prev) =>
          prev.map((t) =>
            t.index === tileIndex
              ? { ...t, revealed: true, revealedByPlayerId: currentPlayer.id }
              : t
          )
        );
        setPlayers((prev) =>
          prev.map((p, idx) =>
            idx === currentPlayerIndex ? { ...p, energy: baseEnergyAfterDig } : p
          )
        );
        setSelectedQuizOption(null);
        setShowQuizHint(false);
        setPendingQuiz({
          tileIndex,
          tileCoord: target.coord,
          playerId: currentPlayer.id,
          question: picked,
        });
        return;
      }

      if (target.kind === 'coin') {
        soundFX.playCorrect();
        const coinBonus = 15;
        const nextTiles = tiles.map((t) =>
          t.index === tileIndex
            ? { ...t, revealed: true, revealedByPlayerId: currentPlayer.id }
            : t
        );
        const nextPlayers = players.map((p, idx) =>
          idx === currentPlayerIndex
            ? {
                ...p,
                score: p.score + coinBonus,
                energy: baseEnergyAfterDig,
                coinsFound: p.coinsFound + 1,
              }
            : p
        );
        const msg = `Menggali ${target.coord} & menemukan Koin Emas (+${coinBonus} poin).`;
        setTiles(nextTiles);
        setPlayers(nextPlayers);
        setLastActionBanner(`${currentPlayer.name}: ${msg}`);
        appendLog(currentPlayer, msg, 'coin');
        finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
        return;
      }

      if (target.kind === 'compass') {
        soundFX.playLadderClimb();
        const nearest = findNearestHiddenChest(target.row, target.col, tiles);
        const compassHint = nearest
          ? `${nearest.arrow} ${nearest.distance} petak`
          : 'Semua peti terbuka';
        const nextTiles = tiles.map((t) =>
          t.index === tileIndex
            ? {
                ...t,
                revealed: true,
                revealedByPlayerId: currentPlayer.id,
                compassHint,
              }
            : t
        );
        const gainedEnergy = Math.min(spec.maxEnergy, baseEnergyAfterDig + 2);
        const nextPlayers = players.map((p, idx) =>
          idx === currentPlayerIndex
            ? {
                ...p,
                score: p.score + 10,
                energy: gainedEnergy,
              }
            : p
        );
        const msg = nearest
          ? `Kompas di ${target.coord}: +2 Energi & peti terdekat berjarak ${nearest.distance} petak ke arah ${nearest.arrow}.`
          : `Kompas di ${target.coord}: +2 Energi & +10 poin.`;
        setTiles(nextTiles);
        setPlayers(nextPlayers);
        setLastActionBanner(`${currentPlayer.name}: ${msg}`);
        appendLog(currentPlayer, msg, 'compass');
        finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
        return;
      }

      if (target.kind === 'energy') {
        soundFX.playLadderClimb();
        const gainedEnergy = Math.min(spec.maxEnergy, baseEnergyAfterDig + spec.energyTileValue);
        const nextTiles = tiles.map((t) =>
          t.index === tileIndex
            ? { ...t, revealed: true, revealedByPlayerId: currentPlayer.id }
            : t
        );
        const nextPlayers = players.map((p, idx) =>
          idx === currentPlayerIndex
            ? {
                ...p,
                energy: gainedEnergy,
              }
            : p
        );
        const msg = `Menemukan Kotak Energi di ${target.coord}: +${spec.energyTileValue} Energi!`;
        setTiles(nextTiles);
        setPlayers(nextPlayers);
        setLastActionBanner(`${currentPlayer.name}: ${msg}`);
        appendLog(currentPlayer, msg, 'compass');
        finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
        return;
      }

      if (target.kind === 'bomb') {
        soundFX.playBombHit();
        setExplodingTileIndex(tileIndex);

        window.setTimeout(() => {
          setExplodingTileIndex(null);
          const nextTiles = relocateBombsAndChestsAfterBombHit(
            tiles,
            tileIndex,
            currentPlayer.id,
            spec
          );
          const nextLives = Math.max(0, currentPlayer.lives - 1);
          const nextEnergyAfterBomb = Math.max(0, baseEnergyAfterDig - spec.bombPenaltyEnergy);
          const nextPlayers = players.map((p, idx) =>
            idx === currentPlayerIndex
              ? {
                  ...p,
                  score: Math.max(0, p.score - spec.bombPenaltyPoints),
                  lives: nextLives,
                  energy: nextEnergyAfterBomb,
                  bombsHit: p.bombsHit + 1,
                }
              : p
          );
          const activeBombsMoving = nextTiles.filter(
            (t) => !t.revealed && t.kind === 'bomb'
          ).length;
          const msg =
            nextLives <= 0
              ? `Terkena bom di ${target.coord} (-${spec.bombPenaltyPoints} poin, -1 nyawa)! Nyawa habis — dinyatakan kalah.`
              : `Terkena bom di ${target.coord} (-${spec.bombPenaltyPoints} poin, -1 nyawa, sisa ${nextLives} nyawa)! ${activeBombsMoving} bom & harta karun berpindah tempat secara acak.`;
          setTiles(nextTiles);
          setPlayers(nextPlayers);
          setBombRelocatedBanner(
            nextLives <= 0
              ? `${currentPlayer.name} terkena bom di ${target.coord} dan kehabisan seluruh 5 nyawa!`
              : `Ledakan Bom di ${target.coord}! Efek boom aktif, ${currentPlayer.name} kehilangan 1 nyawa (sisa ${nextLives}), dan ${activeBombsMoving} bom serta harta karun berpindah posisi secara acak.`
          );
          setLastActionBanner(`${currentPlayer.name}: ${msg}`);
          appendLog(currentPlayer, msg, 'bomb');
          finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
        }, 750);
        return;
      }

      // Default: clue tile
      soundFX.playStepHop();
      const nearest = findNearestHiddenChest(target.row, target.col, tiles);
      const nextTiles = tiles.map((t) =>
        t.index === tileIndex
          ? { ...t, revealed: true, revealedByPlayerId: currentPlayer.id }
          : t
      );
      const nextPlayers = players.map((p, idx) =>
        idx === currentPlayerIndex ? { ...p, energy: baseEnergyAfterDig } : p
      );
      const msg = nearest
        ? `Petak ${target.coord}: peti terdekat berjarak ${nearest.distance} langkah, ${target.adjacentBombs} bom di sekitar.`
        : `Petak ${target.coord} aman.`;
      setTiles(nextTiles);
      setPlayers(nextPlayers);
      setLastActionBanner(`${currentPlayer.name}: ${msg}`);
      appendLog(currentPlayer, msg, 'clue');
      finishIfComplete(nextTiles, nextPlayers, currentPlayerIndex);
    },
    [
      appendLog,
      currentPlayer,
      currentPlayerIndex,
      difficulty,
      finishIfComplete,
      gameState,
      pendingQuiz,
      players,
      questions,
      spec,
      tiles,
      topic,
    ]
  );

  // Bot turn scheduler
  useEffect(() => {
    if (gameState !== 'PLAYING' || pendingQuiz || !currentPlayer || !currentPlayer.isBot) {
      return;
    }
    if (currentPlayer.energy <= 0 || currentPlayer.lives <= 0) return;

    const timer = window.setTimeout(() => {
      const targetIdx = chooseBotTileIndex(tiles, spec.gridSize);
      if (targetIdx !== null) {
        executeTileDig(targetIdx);
      }
    }, 750);

    return () => window.clearTimeout(timer);
  }, [currentPlayer, executeTileDig, gameState, pendingQuiz, spec.gridSize, tiles]);

  const handleTileClick = (tileIndex: number) => {
    if (gameState !== 'PLAYING' || pendingQuiz || !currentPlayer || currentPlayer.isBot) {
      return;
    }
    if (radarArmed) {
      handleRadarScan(tileIndex);
      return;
    }
    executeTileDig(tileIndex);
  };

  const handleSelectQuizOption = (optIdx: number) => {
    if (selectedQuizOption !== null || !pendingQuiz) return;
    setSelectedQuizOption(optIdx);
    if (optIdx === pendingQuiz.question.correctIndex) {
      soundFX.playCorrect();
    } else {
      soundFX.playWrong();
    }
  };

  const handleConfirmQuizResult = useCallback(() => {
    if (!pendingQuiz || selectedQuizOption === null) return;
    const isCorrect = selectedQuizOption === pendingQuiz.question.correctIndex;
    const actorIndex = players.findIndex((p) => p.id === pendingQuiz.playerId);
    const actor = players[actorIndex];
    if (!actor) return;

    const nextTiles = tiles.map((t) =>
      t.index === pendingQuiz.tileIndex
        ? {
            ...t,
            chestOutcome: (isCorrect ? 'claimed' : 'failed') as ChestOutcome,
            claimedByPlayerId: isCorrect ? actor.id : undefined,
          }
        : t
    );

    const nextPlayers = players.map((p, idx) => {
      if (idx !== actorIndex) return p;
      if (isCorrect) {
        return {
          ...p,
          score: p.score + spec.chestPoints,
          energy: Math.min(spec.maxEnergy, p.energy + spec.correctEnergyBonus),
          chestsFound: p.chestsFound + 1,
          correctCount: p.correctCount + 1,
        };
      }
      return {
        ...p,
        score: Math.max(0, p.score - spec.wrongPenaltyPoints),
        energy: Math.max(0, p.energy - spec.wrongPenaltyEnergy),
        wrongCount: p.wrongCount + 1,
      };
    });

    const msg = isCorrect
      ? `Berhasil membuka peti ${pendingQuiz.tileCoord}! (+${spec.chestPoints} poin, +${spec.correctEnergyBonus} Energi).`
      : `Peti ${pendingQuiz.tileCoord} terkunci karena jawaban salah (-${spec.wrongPenaltyPoints} poin, -${spec.wrongPenaltyEnergy} Energi).`;

    if (isCorrect) {
      setClaimSuccessBanner(`✨ HARTA KARUN BERHASIL DIKLAIM! (+${spec.chestPoints} Poin & +${spec.correctEnergyBonus} Energi) ✨`);
    }

    setTiles(nextTiles);
    setPlayers(nextPlayers);
    setPendingQuiz(null);
    setSelectedQuizOption(null);
    setShowQuizHint(false);
    setLastActionBanner(`${actor.name}: ${msg}`);
    appendLog(actor, msg, 'chest');
    finishIfComplete(nextTiles, nextPlayers, actorIndex);
  }, [
    appendLog,
    finishIfComplete,
    pendingQuiz,
    players,
    selectedQuizOption,
    spec.chestPoints,
    spec.maxEnergy,
    spec.wrongPenaltyEnergy,
    spec.wrongPenaltyPoints,
    tiles,
  ]);

  // Keyboard shortcuts for quiz modal (1-4 & Enter)
  useEffect(() => {
    if (!pendingQuiz) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (selectedQuizOption !== null) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleConfirmQuizResult();
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        handleSelectQuizOption(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuiz, selectedQuizOption, handleConfirmQuizResult]);

  const toggleMute = () => {
    const next = !isMuted;
    soundFX.muted = next;
    setIsMuted(next);
  };

  // Derived counters
  const totalChests = spec.chestCount;
  const claimedChests = useMemo(
    () => tiles.filter((t) => t.kind === 'chest' && t.chestOutcome === 'claimed').length,
    [tiles]
  );
  const failedChests = useMemo(
    () => tiles.filter((t) => t.kind === 'chest' && t.chestOutcome === 'failed').length,
    [tiles]
  );
  const remainingChests = Math.max(0, totalChests - claimedChests - failedChests);

  const sortedStandings = useMemo(
    () =>
      [...players].sort(
        (a, b) =>
          Number(b.lives > 0) - Number(a.lives > 0) ||
          b.score - a.score ||
          b.chestsFound - a.chestsFound ||
          b.correctCount - a.correctCount
      ),
    [players]
  );
  const winner = sortedStandings[0] ?? null;
  const defeatedPlayer = useMemo(
    () => players.find((p) => p.lives <= 0) ?? null,
    [players]
  );

  // =========================================================================
  // RENDER: TITLE_MENU (Setup)
  // =========================================================================
  if (gameState === 'TITLE_MENU') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Mencari Harta Karun Matematika
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Lacak koordinat peti emas dengan petunjuk jarak, radar 3×3, kompas, dan kuis Kelas 8.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            Bank Soal: {questions.length} soal aktif
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Configuration Column */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
            {/* Mode */}
            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-slate-900">
                Mode Ekspedisi
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'bot',
                      title: 'Lawan Bot',
                      desc: '1 Pemain vs Bot',
                      Icon: Bot,
                    },
                    {
                      id: 'local',
                      title: '2 Pemain Lokal',
                      desc: 'Bergantian di 1 layar',
                      Icon: Users,
                    },
                    {
                      id: 'solo',
                      title: 'Solo',
                      desc: 'Uji skor pribadi',
                      Icon: User,
                    },
                  ] as const
                ).map((item) => {
                  const active = mode === item.id;
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode(item.id)}
                      className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                          : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          active ? 'text-indigo-600' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold leading-tight">{item.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Player Names */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="treasure-p1-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nama Penjelajah 1
                </label>
                <input
                  id="treasure-p1-name"
                  type="text"
                  maxLength={24}
                  value={p1Name}
                  onChange={(e) => setP1Name(e.target.value)}
                  placeholder="Penjelajah 1"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-600"
                />
              </div>

              {mode === 'local' && (
                <div>
                  <label
                    htmlFor="treasure-p2-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nama Penjelajah 2
                  </label>
                  <input
                    id="treasure-p2-name"
                    type="text"
                    maxLength={24}
                    value={p2Name}
                    onChange={(e) => setP2Name(e.target.value)}
                    placeholder="Penjelajah 2"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-600"
                  />
                </div>
              )}
            </div>

            {/* Topic Selection */}
            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-slate-900">
                Materi Kuis Peti Harta
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['all', 'plsv', 'pangkat', 'pythagoras'] as TopicCategory[]).map((t) => {
                  const active = topic === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTopic(t)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left text-sm transition-colors ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950 font-semibold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {TOPIC_LABELS[t]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty Selection */}
            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-slate-900">
                Ukuran Peta & Tingkat Kesulitan
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(['mudah', 'sedang', 'sulit'] as DifficultyLevel[]).map((lvl) => {
                  const active = difficulty === lvl;
                  const r = TREASURE_RULES[lvl];
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`min-h-[68px] px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-amber-500 bg-amber-50/70 text-slate-900'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{r.label}</span>
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {r.gridSize * r.gridSize} kotak
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1 tabular-nums">
                        {r.chestCount} harta · {r.bombCount} bom · +{r.chestPoints}/-{r.wrongPenaltyPoints} · bom -{r.bombPenaltyPoints}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">{spec.summary}</p>
            </div>
          </div>

          {/* Right Summary & CTA Column */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <TreasureChestIcon className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Panduan Ekspedisi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Peta 100 kotak dengan deduksi & kuis Kelas 8
                  </p>
                </div>
              </div>

              <ul className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                  <span>
                    Klik petak peta untuk menggali (<strong className="tabular-nums">-1 Energi</strong>). Petak aman memberi jarak ke peti terdekat dan jumlah bom di sekelilingnya.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <span>
                    Menemukan <strong>Harta Karun</strong> memicu kuis. Benar <strong className="tabular-nums">+{spec.chestPoints} poin</strong> & <strong className="tabular-nums">+1 Energi</strong>; salah <strong className="tabular-nums">-{spec.wrongPenaltyPoints} poin</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Bomb className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <span>
                    Setiap pemain punya <strong className="tabular-nums">5 Nyawa</strong>. Terkena <strong>Bom</strong> mengurangi <strong className="tabular-nums">-1 Nyawa</strong> & <strong className="tabular-nums">-{spec.bombPenaltyPoints} poin</strong>, mengacak semua bom/harta, dan jika 5 nyawa habis maka dinyatakan kalah.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Radar className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    Gunakan <strong className="tabular-nums">{spec.radarCount}× Radar</strong> untuk memindai area 3×3, atau cari <strong>Kompas</strong> (+2 Energi) & <strong>Koin</strong> (+15 poin).
                  </span>
                </li>
              </ul>

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Harta</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {spec.chestCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Nyawa</div>
                  <div className="text-base font-bold text-rose-600 tabular-nums mt-0.5">
                    {MAX_LIVES}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Energi</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {spec.startEnergy}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500">Bom</div>
                  <div className="text-base font-bold text-rose-700 tabular-nums mt-0.5">
                    {spec.bombCount}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={startExpedition}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm sm:text-base transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
            >
              <span>Mulai Ekspedisi</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: PLAYING & GAME_OVER
  // =========================================================================
  const isHumanTurn =
    gameState === 'PLAYING' &&
    Boolean(
      currentPlayer &&
        !currentPlayer.isBot &&
        currentPlayer.energy > 0 &&
        currentPlayer.lives > 0
    ) &&
    !pendingQuiz;

  return (
    <div className="space-y-4">
      {/* Compact Single-Row HUD */}
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {currentPlayer && (
            <PlayerTokenIcon
              shape={currentPlayer.shape}
              colorHex={currentPlayer.colorHex}
              size={28}
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
              <span className="truncate">
                {gameState === 'GAME_OVER'
                  ? 'Ekspedisi Selesai'
                  : currentPlayer?.isBot
                    ? `${currentPlayer.name} sedang mencari...`
                    : `Giliran ${currentPlayer?.name ?? ''}`}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-semibold text-amber-700 tabular-nums">
                Sisa Peti {remainingChests}/{totalChests}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-medium text-slate-500 tabular-nums hidden sm:inline">
                Giliran #{turnCount}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">{lastActionBanner}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {gameState === 'PLAYING' && currentPlayer && !currentPlayer.isBot && (
            <button
              type="button"
              disabled={currentPlayer.radarsLeft <= 0 || Boolean(pendingQuiz)}
              onClick={() => setRadarArmed((v) => !v)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                radarArmed
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-slate-200 hover:border-indigo-400 text-slate-800'
              }`}
            >
              <Radar className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">
                {radarArmed
                  ? 'Pilih Petak...'
                  : `Radar (${currentPlayer.radarsLeft})`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Nyalakan suara' : 'Matikan suara'}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border border-slate-200 hover:border-slate-300 text-slate-700 flex items-center justify-center shrink-0"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setGameState('TITLE_MENU')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Atur Ulang</span>
          </button>
        </div>
      </div>

      {bombRelocatedBanner && (
        <div
          role="status"
          className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2.5"
        >
          <Bomb className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{bombRelocatedBanner}</span>
        </div>
      )}

      {claimSuccessBanner && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold flex items-center gap-2.5 shadow-sm animate-bounce"
        >
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{claimSuccessBanner}</span>
        </div>
      )}

      {/* Main Layout: Board + Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Board Column */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[540px]">
              {/* Column Headers */}
              <div
                className="grid gap-1 sm:gap-1.5 mb-1 pl-6"
                style={{ gridTemplateColumns: `repeat(${spec.gridSize}, minmax(0, 1fr))` }}
              >
                {COL_LETTERS.slice(0, spec.gridSize).map((colChar) => (
                  <div
                    key={colChar}
                    className="text-center text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider"
                  >
                    {colChar}
                  </div>
                ))}
              </div>

              {/* Grid Rows */}
              <div className="space-y-1 sm:space-y-1.5">
                {Array.from({ length: spec.gridSize }).map((_, rowIdx) => (
                  <div key={rowIdx} className="flex items-stretch gap-1 sm:gap-1.5">
                    <div className="w-5 flex items-center justify-center text-[10px] sm:text-[11px] font-bold text-slate-400 tabular-nums shrink-0">
                      {rowIdx + 1}
                    </div>
                    <div
                      className="flex-1 grid gap-1 sm:gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${spec.gridSize}, minmax(0, 1fr))`,
                      }}
                    >
                      {tiles
                        .slice(rowIdx * spec.gridSize, (rowIdx + 1) * spec.gridSize)
                        .map((tile) => {
                          const isExploding = explodingTileIndex === tile.index;
                          const isBoxRemoved =
                            !isExploding &&
                            tile.revealed &&
                            ((tile.kind === 'chest' && tile.chestOutcome !== 'hidden') ||
                              tile.kind === 'bomb' ||
                              tile.kind === 'clue');

                          if (isBoxRemoved) {
                            return (
                              <div
                                key={tile.coord}
                                aria-hidden="true"
                                className="min-h-[48px] sm:min-h-[56px]"
                              />
                            );
                          }

                          const isFlashed = radarFlashCoords.includes(tile.index);
                          const liveNearest =
                            tile.revealed && tile.kind === 'clue'
                              ? findNearestHiddenChest(tile.row, tile.col, tiles)
                              : null;

                          let cellClasses =
                            'relative min-h-[48px] sm:min-h-[56px] rounded-lg border transition-all flex flex-col items-center justify-center p-1 select-none ';

                          if (isExploding) {
                            cellClasses += 'bg-rose-600 text-white animate-bounce ring-4 ring-rose-400 ';
                          } else if (!tile.revealed) {
                            cellClasses += radarArmed
                              ? 'bg-emerald-50/60 border-emerald-300 hover:bg-emerald-100/70 hover:border-emerald-500 cursor-crosshair '
                              : isHumanTurn
                                ? 'bg-amber-50/45 border-amber-200/90 hover:bg-amber-100/70 hover:border-amber-400 cursor-pointer '
                                : 'bg-slate-100/80 border-slate-200 cursor-default ';
                          } else if (tile.kind === 'chest') {
                            cellClasses += 'bg-amber-50 border-amber-300 text-amber-900 ';
                          } else if (tile.kind === 'coin') {
                            cellClasses += 'bg-yellow-50/80 border-yellow-300 text-yellow-900 ';
                          } else if (tile.kind === 'compass') {
                            cellClasses += 'bg-sky-50 border-sky-300 text-sky-900 ';
                          } else if (tile.kind === 'energy') {
                            cellClasses += 'bg-emerald-50 border-emerald-300 text-emerald-900 ';
                          } else {
                            cellClasses += 'bg-white border-slate-200 text-slate-700 ';
                          }

                          if (isFlashed) {
                            cellClasses += 'ring-2 ring-emerald-500 ring-offset-1 ';
                          }

                          return (
                            <button
                              key={tile.coord}
                              type="button"
                              disabled={
                                gameState !== 'PLAYING' ||
                                (!radarArmed && (tile.revealed || !isHumanTurn))
                              }
                              onClick={() => handleTileClick(tile.index)}
                              aria-label={`Petak ${tile.coord}`}
                              className={cellClasses}
                            >
                              {/* Top-left coordinate */}
                              <span
                                className={`absolute top-0.5 left-1 text-[9px] font-mono tabular-nums leading-none ${
                                  isExploding ? 'text-white/90' : 'text-slate-400'
                                }`}
                              >
                                {tile.coord}
                              </span>

                              {/* Radar Scan Note */}
                              {tile.radarSummary && (
                                <span className="absolute top-0.5 right-1 text-[8px] font-bold text-emerald-700 tabular-nums leading-none">
                                  {tile.radarSummary.chests}P·{tile.radarSummary.bombs}B
                                </span>
                              )}

                              {isExploding ? (
                                <div className="flex flex-col items-center mt-1.5">
                                  <Bomb className="w-6 h-6 animate-pulse" />
                                  <span className="text-[9px] font-bold text-white mt-0.5 leading-none">
                                    BOOM!
                                  </span>
                                </div>
                              ) : !tile.revealed ? (
                                <div className="flex flex-col items-center justify-center h-full pt-1">
                                  <Sparkles className="w-4 h-4 text-amber-500/80 animate-pulse" />
                                  {radarArmed && (
                                    <span className="text-[9px] font-bold text-emerald-700 mt-0.5 leading-none">
                                      Pindai
                                    </span>
                                  )}
                                </div>
                              ) : tile.kind === 'chest' ? (
                                <div className="flex flex-col items-center mt-1.5">
                                  <TreasureChestIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                                  <span className="text-[9px] font-medium text-amber-800 mt-0.5 leading-none">
                                    Kuis...
                                  </span>
                                </div>
                              ) : tile.kind === 'coin' ? (
                                <div className="flex flex-col items-center mt-1.5">
                                  <Coins className="w-4 h-4 text-amber-600" />
                                  <span className="text-[9px] sm:text-[10px] font-bold text-amber-800 tabular-nums mt-0.5 leading-none">
                                    +15
                                  </span>
                                </div>
                              ) : tile.kind === 'compass' ? (
                                <div className="flex flex-col items-center mt-1.5">
                                  <Compass className="w-4 h-4 text-sky-600" />
                                  <span className="text-[9px] font-bold text-sky-800 tabular-nums mt-0.5 leading-none">
                                    {tile.compassHint ?? '+2⚡'}
                                  </span>
                                </div>
                              ) : tile.kind === 'energy' ? (
                                <div className="flex flex-col items-center mt-1.5">
                                  <Zap className="w-4 h-4 text-emerald-600" />
                                  <span className="text-[9px] sm:text-[10px] font-bold text-emerald-800 tabular-nums mt-0.5 leading-none">
                                    +{spec.energyTileValue}⚡
                                  </span>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center mt-2">
                                  <span className="text-[11px] sm:text-xs font-bold text-indigo-700 tabular-nums leading-none">
                                    {liveNearest ? `${liveNearest.distance} lkh` : 'Aman'}
                                  </span>
                                  <span
                                    className={`text-[9px] font-medium tabular-nums mt-0.5 leading-none ${
                                      tile.adjacentBombs > 0 ? 'text-rose-600' : 'text-slate-400'
                                    }`}
                                  >
                                    {tile.adjacentBombs > 0
                                      ? `${tile.adjacentBombs} bom`
                                      : '0 bom'}
                                  </span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Inline Legend */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <TreasureChestIcon className="w-4 h-4" />
              <span>Harta Karun (+{spec.chestPoints} / -{spec.wrongPenaltyPoints})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-600" />
              <span>Koin (+15)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-sky-600" />
              <span>Kompas (+2 Energi & arah)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bomb className="w-3.5 h-3.5 text-rose-600" />
              <span>Bom (-1 nyawa, -{spec.bombPenaltyPoints} poin & acak posisi)</span>
            </span>
          </div>
        </div>

        {/* Sidebar Column */}
        <div className="lg:col-span-4 space-y-4">
          {/* Player Cards */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Status Penjelajah
            </h2>
            <div className="space-y-2.5">
              {players.map((p, idx) => {
                const isActive = gameState === 'PLAYING' && idx === currentPlayerIndex;
                const energyPct = Math.round((p.energy / spec.maxEnergy) * 100);
                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      isActive
                        ? 'border-indigo-600 bg-indigo-50/50'
                        : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PlayerTokenIcon
                          shape={p.shape}
                          colorHex={p.colorHex}
                          size={20}
                        />
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {p.name}
                        </span>
                      </div>
                      <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                        {p.score} poin
                      </span>
                    </div>

                    {/* Lives (5 Hearts) */}
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1" aria-label={`Sisa ${p.lives} dari ${MAX_LIVES} nyawa`}>
                        {Array.from({ length: MAX_LIVES }).map((_, heartIdx) => (
                          <Heart
                            key={heartIdx}
                            className={`w-3.5 h-3.5 ${
                              heartIdx < p.lives
                                ? 'fill-rose-500 text-rose-500'
                                : 'text-slate-300'
                            }`}
                          />
                        ))}
                      </div>
                      <span
                        className={`font-semibold tabular-nums ${
                          p.lives <= 0 ? 'text-rose-700' : 'text-slate-600'
                        }`}
                      >
                        {p.lives <= 0 ? 'Kalah (0 nyawa)' : `${p.lives}/${MAX_LIVES} nyawa`}
                      </span>
                    </div>

                    {/* Energy bar */}
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Zap className="w-3 h-3 text-amber-500" />
                          Energi {p.energy}/{spec.maxEnergy}
                        </span>
                        <span>
                          Peti {p.chestsFound} · Radar {p.radarsLeft}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            p.energy <= 3 ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, energyPct))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expedition Log */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Catatan Ekspedisi
            </h2>
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="text-xs text-slate-700 py-1.5 border-b border-slate-100 last:border-b-0 flex items-start gap-2"
                >
                  <PlayerTokenIcon
                    shape={entry.playerShape}
                    colorHex={entry.playerColor}
                    size={14}
                  />
                  <div className="min-w-0 leading-relaxed">
                    <span className="font-semibold text-slate-900">{entry.playerName}: </span>
                    <span>{entry.message}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Quiz Modal for Opening a Treasure Chest */}
      {pendingQuiz && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="treasure-quiz-title"
        >
          <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <TreasureChestIcon className="w-7 h-7 shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="treasure-quiz-title"
                    className="font-display font-bold text-base sm:text-lg text-amber-950"
                  >
                    Buka Peti Harta di {pendingQuiz.tileCoord}
                  </h2>
                  <p className="text-xs sm:text-sm text-amber-900/85 tabular-nums">
                    Benar: +{spec.chestPoints} poin & +1 Energi · Salah: -{spec.wrongPenaltyPoints} poin & -{spec.wrongPenaltyEnergy} Energi
                  </p>
                </div>
              </div>
              {currentPlayer && (
                <div className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-slate-800">
                  <PlayerTokenIcon
                    shape={currentPlayer.shape}
                    colorHex={currentPlayer.colorHex}
                    size={18}
                  />
                  <span className="truncate max-w-[96px]">{currentPlayer.name}</span>
                </div>
              )}
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {TOPIC_SHORT_LABELS[pendingQuiz.question.category]} · Tingkat{' '}
                  {DIFFICULTY_LABELS[pendingQuiz.question.difficulty]}
                </span>
                {selectedQuizOption === null && (
                  <button
                    type="button"
                    onClick={() => setShowQuizHint((v) => !v)}
                    className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-medium"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{showQuizHint ? 'Tutup Petunjuk' : 'Petunjuk'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <p className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
                  <MathText text={pendingQuiz.question.prompt} />
                </p>
                {pendingQuiz.question.equation && (
                  <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                    <span className="font-math text-lg font-semibold text-slate-900">
                      <MathText text={pendingQuiz.question.equation} />
                    </span>
                  </div>
                )}
              </div>

              {showQuizHint && selectedQuizOption === null && (
                <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900">
                  <span className="font-semibold">Petunjuk: </span>
                  <MathText text={pendingQuiz.question.hint} />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {pendingQuiz.question.options.map((opt, idx) => {
                  const hasAnswered = selectedQuizOption !== null;
                  const isCorrectOpt = idx === pendingQuiz.question.correctIndex;
                  const isPicked = idx === selectedQuizOption;

                  let btnClass =
                    'min-h-[48px] px-4 py-2.5 rounded-xl border text-left text-sm font-medium transition-colors flex items-center gap-2.5 ';
                  if (!hasAnswered) {
                    btnClass +=
                      'border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/50 text-slate-800';
                  } else if (isPicked && isCorrectOpt) {
                    btnClass += 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold';
                  } else if (isPicked && !isCorrectOpt) {
                    btnClass += 'border-rose-500 bg-rose-50 text-rose-900 font-semibold';
                  } else {
                    btnClass += 'border-slate-200 bg-slate-50 text-slate-400';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => handleSelectQuizOption(idx)}
                      className={btnClass}
                    >
                      <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-xs font-bold flex items-center justify-center shrink-0">
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="flex-1 min-w-0">
                        <MathText text={opt} />
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedQuizOption !== null && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs sm:text-sm font-semibold ${
                      selectedQuizOption === pendingQuiz.question.correctIndex
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-rose-50 border-rose-300 text-rose-900'
                    }`}
                  >
                    {selectedQuizOption === pendingQuiz.question.correctIndex ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    )}
                    <span>
                      {selectedQuizOption === pendingQuiz.question.correctIndex
                        ? `Benar! (+${spec.chestPoints} poin & +1 Energi)`
                        : `Salah! (-${spec.wrongPenaltyPoints} poin & peti terkunci)`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmQuizResult}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition-colors"
                  >
                    Lanjutkan Ekspedisi
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameState === 'GAME_OVER' && winner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="treasure-gameover-title"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${
                  players.length === 1 && defeatedPlayer
                    ? 'bg-rose-50 border-rose-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                {players.length === 1 && defeatedPlayer ? (
                  <Bomb className="w-6 h-6 text-rose-600" />
                ) : (
                  <Trophy className="w-6 h-6 text-amber-600" />
                )}
              </div>
              <div>
                <h2
                  id="treasure-gameover-title"
                  className="font-display text-xl font-bold text-slate-900"
                >
                  {players.length === 1
                    ? defeatedPlayer
                      ? 'Kamu Kalah! (5 Nyawa Habis)'
                      : 'Ekspedisi Selesai!'
                    : defeatedPlayer
                      ? `${winner.name} Menang!`
                      : `${winner.name} Memimpin Ekspedisi!`}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  {claimedChests} dari {totalChests} peti berhasil dibuka · {lastActionBanner}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {sortedStandings.map((p, rank) => (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                    p.lives <= 0
                      ? 'border-rose-200 bg-rose-50/50'
                      : rank === 0
                        ? 'border-amber-300 bg-amber-50/60'
                        : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-bold text-slate-500 tabular-nums w-4">
                      #{rank + 1}
                    </span>
                    <PlayerTokenIcon shape={p.shape} colorHex={p.colorHex} size={20} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {p.name}{' '}
                        {p.lives <= 0 && (
                          <span className="text-xs font-semibold text-rose-600">
                            (Kalah · 0 nyawa)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {p.lives}/{MAX_LIVES} nyawa · {p.chestsFound} peti · {p.correctCount} benar · {p.wrongCount} salah · {p.bombsHit} bom
                      </div>
                    </div>
                  </div>
                  <div className="text-base font-bold text-slate-900 tabular-nums shrink-0">
                    {p.score} poin
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={startExpedition}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap"
              >
                Main Lagi
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 text-slate-800 text-sm font-semibold whitespace-nowrap"
              >
                Ganti Pengaturan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
