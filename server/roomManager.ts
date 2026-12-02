import crypto from 'crypto';
import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  BOARD_LINKS,
  DIFFICULTY_RULES,
  generateRandomBombs,
  generateRandomBonusTiles,
  getLinkAtTile,
  isBonusTile,
  relocateBoardLinks,
  TOKEN_PRESETS,
  TOPIC_SHORT_LABELS,
} from '../src/data/boardConfig.ts';
import { pickRandomQuestion } from '../src/data/plsvQuestions.ts';
import type {
  ActiveRoomChallenge,
  DifficultyLevel,
  PLSVQuestion,
  RoomChatMessage,
  RoomPlayer,
  RoomPublicState,
  TopicCategory,
  TurnLogEntry,
} from '../src/types/game.ts';

export const MAX_ROOM_PLAYERS = 10;
const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 25 * 1000;

interface SocketMeta {
  roomCode: string;
  playerId: string;
}

interface RoomInternal {
  state: RoomPublicState;
  tokens: Map<string, string>; // playerId -> clientToken
  sockets: Map<string, Set<WebSocket>>; // playerId -> active sockets
  spectators: Set<WebSocket>; // live read-only spectator sockets
  usedQuestionIds: Set<string>;
  lastQuestionId: string | null;
  activeQuestionFull: PLSVQuestion | null;
  timers: Set<ReturnType<typeof setTimeout>>;
  challengeTimer: ReturnType<typeof setTimeout> | null;
  autoContinueTimer: ReturnType<typeof setTimeout> | null;
  turnNoticeTimer: ReturnType<typeof setTimeout> | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

const VALID_TOPICS: TopicCategory[] = ['all', 'plsv', 'pangkat', 'pythagoras'];
const VALID_DIFFICULTIES: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];

function randomRoomCode(existing: Set<string>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!existing.has(code)) return code;
  }
  return `R${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || fallback;
}

function createRoomPlayer(
  id: string,
  name: string,
  slotIndex: number,
  isHost: boolean
): RoomPlayer {
  const preset = TOKEN_PRESETS[slotIndex % TOKEN_PRESETS.length];
  return {
    id,
    name,
    isBot: false,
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
    connected: true,
    isHost,
  };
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

function maskChallenge(
  challenge: ActiveRoomChallenge | null,
  fullQuestion: PLSVQuestion | null
): ActiveRoomChallenge | null {
  if (!challenge) return null;
  const isResolved = challenge.submittedIndex !== null || challenge.timedOut;
  if (isResolved && fullQuestion) {
    return {
      ...challenge,
      question: fullQuestion,
      revealedCorrectIndex: fullQuestion.correctIndex,
    };
  }
  return {
    ...challenge,
    question: {
      ...challenge.question,
      correctIndex: 0,
      steps: [],
    },
    revealedCorrectIndex: null,
  };
}

export function attachRoomWebSocketServer(
  httpServer: HttpServer,
  getQuestions: () => PLSVQuestion[]
) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map<string, RoomInternal>();
  const socketMetaMap = new WeakMap<WebSocket, SocketMeta>();
  const spectatorMetaMap = new WeakMap<WebSocket, string>();
  const aliveSockets = new WeakSet<WebSocket>();

  const sendJson = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const buildPublicState = (room: RoomInternal): RoomPublicState => ({
    ...room.state,
    activeChallenge: maskChallenge(
      room.state.activeChallenge,
      room.activeQuestionFull
    ),
  });

  const broadcastState = (room: RoomInternal) => {
    room.state.stateVersion += 1;
    const publicState = buildPublicState(room);
    const serialized = JSON.stringify({ type: 'room:state', state: publicState });
    for (const sockSet of room.sockets.values()) {
      for (const sock of sockSet) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(serialized);
        }
      }
    }
    if (room.spectators.size > 0) {
      const spectatorSerialized = JSON.stringify({
        type: 'spectator:state',
        state: publicState,
      });
      for (const sock of room.spectators) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(spectatorSerialized);
        }
      }
    }
  };

  const clearRoomTimers = (room: RoomInternal) => {
    for (const t of room.timers) clearTimeout(t);
    room.timers.clear();
    if (room.challengeTimer) {
      clearTimeout(room.challengeTimer);
      room.challengeTimer = null;
    }
    if (room.autoContinueTimer) {
      clearTimeout(room.autoContinueTimer);
      room.autoContinueTimer = null;
    }
    if (room.turnNoticeTimer) {
      clearTimeout(room.turnNoticeTimer);
      room.turnNoticeTimer = null;
    }
  };

  const scheduleRoomTimer = (
    room: RoomInternal,
    fn: () => void,
    ms: number
  ) => {
    const t = setTimeout(() => {
      room.timers.delete(t);
      fn();
    }, ms);
    room.timers.add(t);
    return t;
  };

  const appendLog = (
    room: RoomInternal,
    player: RoomPlayer,
    message: string,
    outcome: TurnLogEntry['outcome'] = 'normal'
  ) => {
    room.state.turnLogs = [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        playerName: player.name,
        playerColor: player.colorHex,
        playerShape: player.shape,
        message,
        outcome,
      },
      ...room.state.turnLogs.slice(0, 7),
    ];
  };

  const refreshCleanupTimer = (room: RoomInternal) => {
    let anyConnected = room.spectators.size > 0;
    if (!anyConnected) {
      for (const sockSet of room.sockets.values()) {
        if (sockSet.size > 0) {
          anyConnected = true;
          break;
        }
      }
    }
    if (anyConnected) {
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
    } else if (!room.cleanupTimer) {
      room.cleanupTimer = setTimeout(() => {
        clearRoomTimers(room);
        rooms.delete(room.state.code);
      }, ROOM_IDLE_TTL_MS);
    }
  };

  const advanceTurn = (room: RoomInternal) => {
    if (room.state.players.length === 0 || room.state.phase !== 'PLAYING') return;
    const nextIdx = (room.state.currentPlayerIndex + 1) % room.state.players.length;
    room.state.currentPlayerIndex = nextIdx;
    const nextPlayer = room.state.players[nextIdx];

    if (nextIdx === 0) {
      const rule = DIFFICULTY_RULES[room.state.difficulty];
      const occupied = room.state.players.map((p) => p.position);
      let nextLinks = room.state.boardLinks;
      let movedIds: string[] = [];

      if (rule.movingSnakes > 0 || rule.movingLadders > 0) {
        const relocated = relocateBoardLinks(
          room.state.boardLinks,
          rule.movingSnakes,
          rule.movingLadders,
          [],
          occupied,
          []
        );
        nextLinks = relocated.links;
        movedIds = relocated.movedIds;
        if (movedIds.length > 0) {
          room.state.boardLinks = nextLinks;
          room.state.shiftedLinkIds = movedIds;
          scheduleRoomTimer(
            room,
            () => {
              room.state.shiftedLinkIds = [];
              broadcastState(room);
            },
            2200
          );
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
      room.state.bonusTiles = nextBonus;
      room.state.bombTiles = nextBombs;

      const linkNotice =
        movedIds.length > 0
          ? rule.movingLadders > 0
            ? `, ${rule.movingSnakes} ular & ${rule.movingLadders} tangga`
            : `, & ${rule.movingSnakes} ular`
          : '';

      if (room.state.players[0]) {
        appendLog(
          room,
          room.state.players[0],
          `Putaran baru: ${rule.questionTileCount} kotak harta karun, ${rule.bombCount} bom${linkNotice} berpindah posisi secara acak!`,
          'normal'
        );
      }
    }

    if (nextPlayer) {
      if (room.turnNoticeTimer) clearTimeout(room.turnNoticeTimer);
      room.state.turnNotice = {
        id: `turn-${Date.now()}-${nextPlayer.id}`,
        playerId: nextPlayer.id,
        playerName: nextPlayer.name,
        playerShape: nextPlayer.shape,
        playerColor: nextPlayer.colorHex,
      };
      room.turnNoticeTimer = setTimeout(() => {
        room.state.turnNotice = null;
        room.turnNoticeTimer = null;
        broadcastState(room);
      }, 2400);

      appendLog(
        room,
        nextPlayer,
        `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
        'turn'
      );
    }

    broadcastState(room);
  };

  const finalizeChallenge = (room: RoomInternal) => {
    const ch = room.state.activeChallenge;
    const fullQ = room.activeQuestionFull;
    if (!ch || !fullQ) return;

    if (room.challengeTimer) {
      clearTimeout(room.challengeTimer);
      room.challengeTimer = null;
    }
    if (room.autoContinueTimer) {
      clearTimeout(room.autoContinueTimer);
      room.autoContinueTimer = null;
    }

    const playerIdx = room.state.players.findIndex((p) => p.id === ch.playerId);
    const targetPlayer = room.state.players[playerIdx];
    if (!targetPlayer) {
      room.state.activeChallenge = null;
      room.activeQuestionFull = null;
      broadcastState(room);
      return;
    }

    const isCorrect = Boolean(ch.isCorrect);
    const qCat = fullQ.category;
    const qDiff = fullQ.difficulty;
    const rule = DIFFICULTY_RULES[room.state.difficulty];

    let finalPos = ch.tile;
    const scoreDelta = isCorrect ? rule.correctPoints : -rule.wrongPoints;
    let logMessage = '';
    let logOutcome: TurnLogEntry['outcome'] = 'normal';
    let climbed = 0;

    if (ch.reason === 'ladder' && ch.link) {
      if (isCorrect) {
        finalPos = ch.link.to;
        climbed = 1;
        logMessage = `Menjawab benar (${TOPIC_SHORT_LABELS[qCat]}, +${rule.correctPoints} poin) dan naik tangga ke petak ${finalPos}.`;
        logOutcome = 'ladder';
      } else {
        finalPos = Math.max(1, ch.tile - rule.wrongStepsBack);
        logMessage = `Jawaban belum tepat. Batal naik tangga, mundur ${rule.wrongStepsBack} kotak ke petak ${finalPos} (-${rule.wrongPoints} poin).`;
        logOutcome = 'normal';
      }
    } else {
      if (isCorrect) {
        finalPos = Math.min(100, ch.tile + 2);
        logMessage = `Bonus ${TOPIC_SHORT_LABELS[qCat]} (+${rule.correctPoints} poin)! Menjawab benar dan maju +2 ke petak ${finalPos}.`;
        logOutcome = 'bonus';
      } else {
        finalPos = Math.max(1, ch.tile - rule.wrongStepsBack);
        logMessage = `Jawaban belum tepat di kotak harta karun. Mundur ${rule.wrongStepsBack} kotak ke petak ${finalPos} (-${rule.wrongPoints} poin).`;
        logOutcome = 'normal';
      }
    }

    room.state.players[playerIdx] = {
      ...targetPlayer,
      position: finalPos,
      score: targetPlayer.score + scoreDelta,
      correctCount: targetPlayer.correctCount + (isCorrect ? 1 : 0),
      wrongCount: targetPlayer.wrongCount + (isCorrect ? 0 : 1),
      laddersClimbed: targetPlayer.laddersClimbed + climbed,
      treasuresHit: targetPlayer.treasuresHit + (ch.reason === 'bonus' ? 1 : 0),
      topicStats: {
        ...targetPlayer.topicStats,
        [qCat]: {
          correct: targetPlayer.topicStats[qCat].correct + (isCorrect ? 1 : 0),
          total: targetPlayer.topicStats[qCat].total + 1,
        },
      },
      difficultyStats: {
        ...targetPlayer.difficultyStats,
        [qDiff]: {
          correct: targetPlayer.difficultyStats[qDiff].correct + (isCorrect ? 1 : 0),
          total: targetPlayer.difficultyStats[qDiff].total + 1,
        },
      },
    };

    room.state.activeChallenge = null;
    room.activeQuestionFull = null;
    room.state.highlightedTile = finalPos;
    appendLog(room, room.state.players[playerIdx], logMessage, logOutcome);

    if (finalPos === 100) {
      room.state.isMoving = false;
      room.state.winnerId = targetPlayer.id;
      room.state.phase = 'GAME_OVER';
      broadcastState(room);
    } else {
      room.state.isMoving = true;
      broadcastState(room);
      scheduleRoomTimer(
        room,
        () => {
          room.state.highlightedTile = null;
          room.state.isMoving = false;
          advanceTurn(room);
        },
        380
      );
    }
  };

  const resolveChallengeSubmission = (
    room: RoomInternal,
    optionIndex: number | null,
    isTimeout: boolean
  ) => {
    const ch = room.state.activeChallenge;
    const fullQ = room.activeQuestionFull;
    if (!ch || !fullQ) return;
    if (ch.submittedIndex !== null || ch.timedOut) return;

    if (room.challengeTimer) {
      clearTimeout(room.challengeTimer);
      room.challengeTimer = null;
    }

    const isCorrect =
      !isTimeout && optionIndex !== null && optionIndex === fullQ.correctIndex;

    room.state.activeChallenge = {
      ...ch,
      submittedIndex: isTimeout ? null : optionIndex,
      timedOut: isTimeout,
      isCorrect,
    };

    broadcastState(room);

    // Safety fallback if the player closes tab before clicking "Lanjutkan"
    room.autoContinueTimer = setTimeout(() => {
      finalizeChallenge(room);
    }, 12000);
  };

  const startRoomGame = (room: RoomInternal) => {
    clearRoomTimers(room);
    room.usedQuestionIds.clear();
    room.lastQuestionId = null;
    room.activeQuestionFull = null;

    const rule = DIFFICULTY_RULES[room.state.difficulty];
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

    room.state.players = room.state.players.map((p) => ({
      ...p,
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
    }));

    room.state.phase = 'PLAYING';
    room.state.currentPlayerIndex = 0;
    room.state.diceValue = 1;
    room.state.isRolling = false;
    room.state.isMoving = false;
    room.state.highlightedTile = null;
    room.state.explodingBombTile = null;
    room.state.activeChallenge = null;
    room.state.boardLinks = initialLinks;
    room.state.shiftedLinkIds = [];
    room.state.bonusTiles = initialBonus;
    room.state.bombTiles = initialBombs;
    room.state.winnerId = null;
    room.state.turnNotice = null;
    room.state.chatMessages = [];
    room.state.turnLogs = [
      {
        id: 'init',
        playerName: room.state.players[0].name,
        playerColor: room.state.players[0].colorHex,
        playerShape: room.state.players[0].shape,
        message: `Room ${room.state.code} dimulai (${room.state.players.length} perangkat · ${TOPIC_SHORT_LABELS[room.state.topic]} · Level ${rule.label}).`,
        outcome: 'normal',
      },
    ];

    broadcastState(room);
  };

  const attachSocketToPlayer = (
    ws: WebSocket,
    room: RoomInternal,
    playerId: string
  ) => {
    const prevMeta = socketMetaMap.get(ws);
    if (prevMeta && (prevMeta.roomCode !== room.state.code || prevMeta.playerId !== playerId)) {
      detachSocket(ws);
    }

    socketMetaMap.set(ws, { roomCode: room.state.code, playerId });
    let set = room.sockets.get(playerId);
    if (!set) {
      set = new Set();
      room.sockets.set(playerId, set);
    }
    set.add(ws);

    const p = room.state.players.find((item) => item.id === playerId);
    if (p) p.connected = true;
    refreshCleanupTimer(room);
  };

  const detachSpectator = (ws: WebSocket) => {
    const code = spectatorMetaMap.get(ws);
    if (!code) return;
    spectatorMetaMap.delete(ws);

    const room = rooms.get(code);
    if (!room) return;
    room.spectators.delete(ws);
    refreshCleanupTimer(room);
  };

  const attachSpectator = (ws: WebSocket, room: RoomInternal) => {
    const prevCode = spectatorMetaMap.get(ws);
    if (prevCode && prevCode !== room.state.code) {
      detachSpectator(ws);
    }
    spectatorMetaMap.set(ws, room.state.code);
    room.spectators.add(ws);
    refreshCleanupTimer(room);
  };

  const detachSocket = (ws: WebSocket, explicitLeave = false) => {
    const meta = socketMetaMap.get(ws);
    if (!meta) return;
    socketMetaMap.delete(ws);

    const room = rooms.get(meta.roomCode);
    if (!room) return;

    const set = room.sockets.get(meta.playerId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        room.sockets.delete(meta.playerId);
      }
    }

    const stillConnected = (room.sockets.get(meta.playerId)?.size || 0) > 0;

    if (explicitLeave && room.state.phase === 'LOBBY') {
      const idx = room.state.players.findIndex((p) => p.id === meta.playerId);
      if (idx !== -1) {
        const wasHost = room.state.players[idx].isHost;
        room.state.players.splice(idx, 1);
        room.tokens.delete(meta.playerId);
        // Re-assign token presets cleanly in lobby
        room.state.players = room.state.players.map((p, sIdx) => ({
          ...p,
          shape: TOKEN_PRESETS[sIdx % TOKEN_PRESETS.length].shape,
          colorHex: TOKEN_PRESETS[sIdx % TOKEN_PRESETS.length].colorHex,
        }));
        if (wasHost && room.state.players.length > 0) {
          const nextHost =
            room.state.players.find((p) => p.connected) || room.state.players[0];
          nextHost.isHost = true;
          room.state.hostPlayerId = nextHost.id;
        }
      }
    } else if (!stillConnected) {
      const player = room.state.players.find((p) => p.id === meta.playerId);
      if (player) {
        player.connected = false;
        if (explicitLeave && player.isHost) {
          const replacement = room.state.players.find(
            (p) => p.id !== player.id && p.connected
          );
          if (replacement) {
            player.isHost = false;
            replacement.isHost = true;
            room.state.hostPlayerId = replacement.id;
          }
        }
      }
    }

    if (room.state.players.length === 0) {
      for (const specSock of room.spectators) {
        spectatorMetaMap.delete(specSock);
        sendJson(specSock, {
          type: 'spectator:ended',
          message: 'Room telah ditutup karena semua pemain keluar.',
        });
      }
      room.spectators.clear();
      clearRoomTimers(room);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.state.code);
      return;
    }

    refreshCleanupTimer(room);
    broadcastState(room);
  };

  const handleMessage = (ws: WebSocket, rawText: string) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      sendJson(ws, { type: 'room:error', message: 'Format pesan tidak valid.' });
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'room:create') {
      const playerName = sanitizeName(msg.playerName, 'Pemain 1');
      const topic: TopicCategory = VALID_TOPICS.includes(msg.topic as TopicCategory)
        ? (msg.topic as TopicCategory)
        : 'all';
      const difficulty: DifficultyLevel = VALID_DIFFICULTIES.includes(
        msg.difficulty as DifficultyLevel
      )
        ? (msg.difficulty as DifficultyLevel)
        : 'mudah';

      const code = randomRoomCode(new Set(rooms.keys()));
      const playerId = `p-${crypto.randomBytes(4).toString('hex')}`;
      const clientToken = crypto.randomBytes(16).toString('hex');
      const hostPlayer = createRoomPlayer(playerId, playerName, 0, true);

      const room: RoomInternal = {
        state: {
          code,
          hostPlayerId: playerId,
          phase: 'LOBBY',
          topic,
          difficulty,
          players: [hostPlayer],
          currentPlayerIndex: 0,
          diceValue: 1,
          isRolling: false,
          isMoving: false,
          highlightedTile: null,
          explodingBombTile: null,
          bombTiles: [],
          bonusTiles: [],
          boardLinks: BOARD_LINKS,
          shiftedLinkIds: [],
          activeChallenge: null,
          turnLogs: [],
          turnNotice: null,
          chatMessages: [],
          winnerId: null,
          stateVersion: 0,
        },
        tokens: new Map([[playerId, clientToken]]),
        sockets: new Map(),
        spectators: new Set(),
        usedQuestionIds: new Set(),
        lastQuestionId: null,
        activeQuestionFull: null,
        timers: new Set(),
        challengeTimer: null,
        autoContinueTimer: null,
        turnNoticeTimer: null,
        cleanupTimer: null,
      };

      rooms.set(code, room);
      attachSocketToPlayer(ws, room, playerId);
      sendJson(ws, {
        type: 'room:joined',
        roomCode: code,
        playerId,
        clientToken,
      });
      broadcastState(room);
      return;
    }

    if (type === 'room:join') {
      const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
      const room = rooms.get(rawCode);
      if (!room) {
        sendJson(ws, {
          type: 'room:error',
          message: 'Kode room tidak ditemukan atau room sudah berakhir.',
        });
        return;
      }
      if (room.state.phase !== 'LOBBY') {
        sendJson(ws, {
          type: 'room:error',
          message: 'Permainan di room ini sudah berjalan. Gunakan tautan/sesi sebelumnya untuk masuk kembali.',
        });
        return;
      }
      if (room.state.players.length >= MAX_ROOM_PLAYERS) {
        sendJson(ws, {
          type: 'room:error',
          message: `Room sudah penuh (maksimal ${MAX_ROOM_PLAYERS} perangkat).`,
        });
        return;
      }

      const slotIndex = room.state.players.length;
      const playerName = sanitizeName(msg.playerName, `Pemain ${slotIndex + 1}`);
      const playerId = `p-${crypto.randomBytes(4).toString('hex')}`;
      const clientToken = crypto.randomBytes(16).toString('hex');
      const player = createRoomPlayer(playerId, playerName, slotIndex, false);

      room.state.players.push(player);
      room.tokens.set(playerId, clientToken);
      attachSocketToPlayer(ws, room, playerId);

      sendJson(ws, {
        type: 'room:joined',
        roomCode: room.state.code,
        playerId,
        clientToken,
      });
      broadcastState(room);
      return;
    }

    if (type === 'room:reconnect') {
      const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
      const clientToken = typeof msg.clientToken === 'string' ? msg.clientToken : '';
      const room = rooms.get(rawCode);
      if (!room) {
        sendJson(ws, {
          type: 'room:session_expired',
          message: 'Sesi room sudah berakhir.',
        });
        return;
      }

      let matchedPlayerId: string | null = null;
      for (const [pid, token] of room.tokens.entries()) {
        if (token === clientToken) {
          matchedPlayerId = pid;
          break;
        }
      }
      if (!matchedPlayerId) {
        sendJson(ws, {
          type: 'room:session_expired',
          message: 'Sesi pemain tidak dikenali di room ini.',
        });
        return;
      }

      attachSocketToPlayer(ws, room, matchedPlayerId);
      sendJson(ws, {
        type: 'room:joined',
        roomCode: room.state.code,
        playerId: matchedPlayerId,
        clientToken,
      });
      broadcastState(room);
      return;
    }

    if (type === 'room:leave') {
      detachSocket(ws, true);
      sendJson(ws, { type: 'room:left' });
      return;
    }

    if (type === 'room:spectate') {
      const rawCode =
        typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
      const room = rooms.get(rawCode);
      if (!room) {
        sendJson(ws, {
          type: 'spectator:error',
          message: 'Kode room tidak ditemukan atau room sudah berakhir.',
        });
        return;
      }
      attachSpectator(ws, room);
      sendJson(ws, {
        type: 'spectator:joined',
        roomCode: room.state.code,
      });
      sendJson(ws, {
        type: 'spectator:state',
        state: buildPublicState(room),
      });
      return;
    }

    if (type === 'room:unspectate') {
      detachSpectator(ws);
      sendJson(ws, { type: 'spectator:left' });
      return;
    }

    // All remaining actions require active room socket membership
    const meta = socketMetaMap.get(ws);
    if (!meta) {
      sendJson(ws, { type: 'room:error', message: 'Anda belum terhubung ke room.' });
      return;
    }
    const room = rooms.get(meta.roomCode);
    if (!room) {
      sendJson(ws, { type: 'room:session_expired', message: 'Room tidak ditemukan.' });
      return;
    }

    const senderIdx = room.state.players.findIndex((p) => p.id === meta.playerId);
    const sender = room.state.players[senderIdx];
    if (!sender) return;

    if (type === 'room:update_settings') {
      if (!sender.isHost || room.state.phase !== 'LOBBY') return;
      if (VALID_TOPICS.includes(msg.topic as TopicCategory)) {
        room.state.topic = msg.topic as TopicCategory;
      }
      if (VALID_DIFFICULTIES.includes(msg.difficulty as DifficultyLevel)) {
        room.state.difficulty = msg.difficulty as DifficultyLevel;
      }
      broadcastState(room);
      return;
    }

    if (type === 'room:start') {
      if (!sender.isHost || room.state.phase !== 'LOBBY') return;
      if (room.state.players.length < 1 || room.state.players.length > MAX_ROOM_PLAYERS) return;
      startRoomGame(room);
      return;
    }

    if (type === 'room:restart') {
      if (!sender.isHost || room.state.phase !== 'GAME_OVER') return;
      clearRoomTimers(room);
      room.activeQuestionFull = null;
      room.state.phase = 'LOBBY';
      room.state.activeChallenge = null;
      room.state.winnerId = null;
      room.state.turnLogs = [];
      room.state.turnNotice = null;
      room.state.chatMessages = [];
      room.state.players = room.state.players.map((p) => ({ ...p, position: 1, score: 0 }));
      broadcastState(room);
      return;
    }

    if (type === 'game:skip_disconnected_turn') {
      if (!sender.isHost || room.state.phase !== 'PLAYING') return;
      if (room.state.isRolling || room.state.isMoving || room.state.activeChallenge) return;
      const activePlayer = room.state.players[room.state.currentPlayerIndex];
      if (!activePlayer || activePlayer.connected || room.state.players.length <= 1) return;
      appendLog(
        room,
        activePlayer,
        `Giliran ${activePlayer.name} dilewati oleh Host karena perangkat sedang terputus.`,
        'normal'
      );
      advanceTurn(room);
      return;
    }

    if (type === 'game:roll') {
      if (room.state.phase !== 'PLAYING') return;
      if (room.state.isRolling || room.state.isMoving || room.state.activeChallenge) return;
      if (senderIdx !== room.state.currentPlayerIndex) return;

      const activeIdx = room.state.currentPlayerIndex;
      const activePlayer = room.state.players[activeIdx];
      const preRollPos = activePlayer.position;
      const roll = crypto.randomInt(1, 7);

      room.state.diceValue = roll;
      room.state.isRolling = true;
      broadcastState(room);

      scheduleRoomTimer(
        room,
        () => {
          room.state.isRolling = false;
          room.state.isMoving = true;
          const path = buildStepPath(preRollPos, roll);
          const landedTile = path[path.length - 1];
          broadcastState(room);

          path.forEach((stepTile, stepIdx) => {
            scheduleRoomTimer(
              room,
              () => {
                if (room.state.players[activeIdx]) {
                  room.state.players[activeIdx].position = stepTile;
                }
                room.state.highlightedTile = stepTile;
                broadcastState(room);
              },
              (stepIdx + 1) * 145
            );
          });

          const totalMoveMs = path.length * 145 + 180;
          scheduleRoomTimer(
            room,
            () => {
              const currPlayer = room.state.players[activeIdx];
              if (!currPlayer) return;

              // Exact finish 100
              if (landedTile === 100) {
                room.state.isMoving = false;
                currPlayer.position = 100;
                currPlayer.score += 50;
                appendLog(
                  room,
                  currPlayer,
                  `Melempar dadu ${roll} dan tiba tepat di petak 100!`,
                  'win'
                );
                room.state.winnerId = currPlayer.id;
                room.state.phase = 'GAME_OVER';
                broadcastState(room);
                return;
              }

              // Random bomb tile
              if (room.state.bombTiles.includes(landedTile)) {
                room.state.highlightedTile = landedTile;
                room.state.explodingBombTile = landedTile;
                broadcastState(room);

                scheduleRoomTimer(
                  room,
                  () => {
                    room.state.explodingBombTile = null;
                    currPlayer.position = preRollPos;
                    currPlayer.bombsHit += 1;
                    room.state.highlightedTile = preRollPos;
                    appendLog(
                      room,
                      currPlayer,
                      `Melempar ${roll} dan terkena bom di petak ${landedTile}! Kembali ke petak ${preRollPos}.`,
                      'bomb'
                    );
                    broadcastState(room);

                    scheduleRoomTimer(
                      room,
                      () => {
                        room.state.highlightedTile = null;
                        room.state.isMoving = false;
                        advanceTurn(room);
                      },
                      350
                    );
                  },
                  1000
                );
                return;
              }

              const link = getLinkAtTile(landedTile, room.state.boardLinks);
              const bonus = isBonusTile(landedTile, room.state.bonusTiles);

              // Snake head
              if (link?.type === 'snake') {
                room.state.highlightedTile = landedTile;
                broadcastState(room);
                scheduleRoomTimer(
                  room,
                  () => {
                    currPlayer.position = link.to;
                    currPlayer.snakesBitten += 1;
                    room.state.highlightedTile = link.to;
                    appendLog(
                      room,
                      currPlayer,
                      `Berhenti di kepala ular petak ${link.from}! Turun mengikuti ekor ular (${link.from - link.to} langkah) ke petak ${link.to}.`,
                      'snake'
                    );
                    broadcastState(room);

                    scheduleRoomTimer(
                      room,
                      () => {
                        room.state.highlightedTile = null;
                        room.state.isMoving = false;
                        advanceTurn(room);
                      },
                      400
                    );
                  },
                  550
                );
                return;
              }

              // Ladder or treasure chest challenge
              if (link || bonus) {
                const question = pickRandomQuestion(
                  room.state.topic,
                  room.state.difficulty,
                  room.usedQuestionIds,
                  getQuestions(),
                  room.lastQuestionId
                );
                room.usedQuestionIds.add(question.id);
                room.lastQuestionId = question.id;
                room.activeQuestionFull = question;

                room.state.isMoving = false;
                room.state.activeChallenge = {
                  reason: link ? 'ladder' : 'bonus',
                  link,
                  tile: landedTile,
                  question,
                  playerId: currPlayer.id,
                  playerName: currPlayer.name,
                  startedAt: Date.now(),
                  submittedIndex: null,
                  timedOut: false,
                  isCorrect: null,
                  revealedCorrectIndex: null,
                };
                broadcastState(room);

                const limit = DIFFICULTY_RULES[room.state.difficulty].timeLimitSeconds;
                if (limit !== null) {
                  room.challengeTimer = setTimeout(() => {
                    resolveChallengeSubmission(room, null, true);
                  }, (limit + 1) * 1000);
                }
                return;
              }

              // Normal tile
              appendLog(
                room,
                currPlayer,
                `Melempar dadu ${roll} dan maju ke petak ${landedTile}.`,
                'normal'
              );
              broadcastState(room);
              scheduleRoomTimer(
                room,
                () => {
                  room.state.highlightedTile = null;
                  room.state.isMoving = false;
                  advanceTurn(room);
                },
                250
              );
            },
            totalMoveMs
          );
        },
        680
      );
      return;
    }

    if (type === 'game:submit_answer') {
      const ch = room.state.activeChallenge;
      if (!ch || ch.playerId !== sender.id) return;
      const optionIndex =
        typeof msg.optionIndex === 'number' &&
        [0, 1, 2, 3].includes(msg.optionIndex)
          ? msg.optionIndex
          : null;
      const isTimeout = Boolean(msg.timedOut) || optionIndex === null;
      resolveChallengeSubmission(room, optionIndex, isTimeout);
      return;
    }

    if (type === 'game:continue') {
      const ch = room.state.activeChallenge;
      if (!ch || ch.playerId !== sender.id) return;
      if (ch.submittedIndex === null && !ch.timedOut) return;
      finalizeChallenge(room);
      return;
    }

    if (type === 'room:chat') {
      const rawChat = typeof msg.text === 'string' ? msg.text : '';
      const cleanText = rawChat.trim().replace(/\s+/g, ' ').slice(0, 220);
      if (!cleanText) return;
      const newMsg: RoomChatMessage = {
        id: `chat-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        senderId: sender.id,
        senderName: sender.name,
        senderColor: sender.colorHex,
        senderShape: sender.shape,
        text: cleanText,
        createdAtMs: Date.now(),
      };
      const existingMsgs = Array.isArray(room.state.chatMessages)
        ? room.state.chatMessages
        : [];
      room.state.chatMessages = [...existingMsgs, newMsg].slice(-30);
      broadcastState(room);
    }
  };

  wss.on('connection', (ws: WebSocket) => {
    aliveSockets.add(ws);

    ws.on('pong', () => {
      aliveSockets.add(ws);
    });

    ws.on('message', (data) => {
      handleMessage(ws, data.toString());
    });

    ws.on('close', () => {
      detachSocket(ws, false);
      detachSpectator(ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!aliveSockets.has(client)) {
        client.terminate();
        continue;
      }
      aliveSockets.delete(client);
      client.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });
}
