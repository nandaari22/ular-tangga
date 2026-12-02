import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  BOARD_LINKS,
  BONUS_TILES,
  DIFFICULTY_RULES,
  generateRandomBombs,
  generateRandomBonusTiles,
  getLinkAtTile,
  isBonusTile,
  relocateBoardLinks,
  TOKEN_PRESETS,
  TOPIC_SHORT_LABELS,
} from '../data/boardConfig';
import { ALL_QUESTIONS, pickRandomQuestion } from '../data/plsvQuestions';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogleForMultiplayer,
  signOutFirebaseUser,
} from '../firebase';
import type {
  ActiveRoomChallenge,
  BoardLink,
  DifficultyLevel,
  PlayerTokenShape,
  PLSVQuestion,
  RoomChatMessage,
  RoomLastMove,
  RoomPhase,
  RoomPlayer,
  RoomPublicState,
  TopicCategory,
  TurnLogEntry,
  TurnNoticeState,
} from '../types/game';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

interface StoredRoomSession {
  roomCode: string;
  playerId: string;
}

interface FirestoreRoomDoc {
  code: string;
  hostUid: string;
  hostPlayerId: string;
  phase: RoomPhase;
  topic: TopicCategory;
  difficulty: DifficultyLevel;
  players: RoomPlayer[];
  playerUids: string[];
  currentPlayerIndex: number;
  diceValue: number;
  highlightedTile: number | null;
  explodingBombTile: number | null;
  bombTiles: number[];
  bonusTiles: number[];
  boardLinks: BoardLink[];
  shiftedLinkIds: string[];
  activeChallenge: ActiveRoomChallenge | null;
  lastMove: RoomLastMove | null;
  turnLogs: TurnLogEntry[];
  turnNotice: TurnNoticeState | null;
  chatMessages?: RoomChatMessage[];
  winnerId: string | null;
  stateVersion: number;
  usedQuestionIds: string[];
  lastQuestionId: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

interface AnimationOverlay {
  moveId: string;
  playerId: string;
  playerIndex: number;
  diceValue: number;
  isRolling: boolean;
  isMoving: boolean;
  playerTile: number;
  highlightedTile: number | null;
  explodingBombTile: number | null;
}

class RoomActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomActionError';
  }
}

const SESSION_STORAGE_KEY = 'ulartangga_room_session_v2';

function readStoredSession(): StoredRoomSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string'
    ) {
      return { roomCode: parsed.roomCode, playerId: parsed.playerId };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredSession(session: StoredRoomSession | null) {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(session)
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return /^[A-Z0-9]{4,12}$/.test(code) ? code : '';
  } catch {
    return '';
  }
}

function updateRoomUrlParam(roomCode: string | null) {
  try {
    const url = new URL(window.location.href);
    if (roomCode) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history errors
  }
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function sanitizeName(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned || fallback;
}

function sanitizeQuestionForFirestore(q: PLSVQuestion): PLSVQuestion {
  const clean: PLSVQuestion = {
    id: q.id,
    category: q.category,
    difficulty: q.difficulty,
    prompt: q.prompt,
    options: [q.options[0], q.options[1], q.options[2], q.options[3]],
    correctIndex: q.correctIndex,
    hint: q.hint,
    steps: Array.isArray(q.steps) ? q.steps : [],
  };
  if (q.equation && q.equation.trim().length > 0) {
    clean.equation = q.equation;
  }
  return clean;
}

function createRoomPlayer(
  id: string,
  uid: string,
  name: string,
  slotIndex: number,
  isHost: boolean
): RoomPlayer {
  const preset = TOKEN_PRESETS[slotIndex % TOKEN_PRESETS.length];
  return {
    id,
    uid,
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
    lastSeenMs: Date.now(),
  };
}

function resetPlayerStats(p: RoomPlayer): RoomPlayer {
  return {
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

function buildRoundRelocation(data: FirestoreRoomDoc, currentPlayers: RoomPlayer[]) {
  const rule = DIFFICULTY_RULES[data.difficulty];
  const occupied = currentPlayers.map((p) => p.position);
  let nextLinks = data.boardLinks;
  let movedIds: string[] = [];

  if (rule.movingSnakes > 0 || rule.movingLadders > 0) {
    const relocated = relocateBoardLinks(
      data.boardLinks,
      rule.movingSnakes,
      rule.movingLadders,
      [],
      occupied,
      []
    );
    nextLinks = relocated.links;
    movedIds = relocated.movedIds;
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

  const linkNotice =
    movedIds.length > 0
      ? rule.movingLadders > 0
        ? `, ${rule.movingSnakes} ular & ${rule.movingLadders} tangga`
        : `, & ${rule.movingSnakes} ular`
      : '';

  const roundLog: TurnLogEntry | null = currentPlayers[0]
    ? {
        id: generateId('log-round'),
        playerName: currentPlayers[0].name,
        playerColor: currentPlayers[0].colorHex,
        playerShape: currentPlayers[0].shape,
        message: `Putaran baru: ${rule.questionTileCount} kotak harta karun, ${rule.bombCount} bom${linkNotice} berpindah posisi secara acak!`,
        outcome: 'normal',
      }
    : null;

  return {
    nextLinks,
    movedIds,
    nextBonus,
    nextBombs,
    roundLog,
  };
}

export function useMultiplayerRoom(questions: PLSVQuestion[] = ALL_QUESTIONS) {
  const [authUser, setAuthUser] = useState<User | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('idle');
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [rawRoom, setRawRoom] = useState<FirestoreRoomDoc | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [animOverlay, setAnimOverlay] = useState<AnimationOverlay | null>(null);

  const questionsRef = useRef<PLSVQuestion[]>(questions);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  const animTimersRef = useRef<number[]>([]);
  const seenMoveIdRef = useRef<string | null>(null);
  const joiningOrCreatingRef = useRef<number>(0);

  const clearAnimTimers = useCallback(() => {
    animTimersRef.current.forEach((id) => window.clearTimeout(id));
    animTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAnimTimers();
  }, [clearAnimTimers]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setActiveRoomCode(null);
        setMyPlayerId(null);
        setRawRoom(null);
        setAnimOverlay(null);
        setConnectionStatus('idle');
        return;
      }

      // Auto-reattach stored room session on reload if URL matches
      const stored = readStoredSession();
      const urlCode = getInitialRoomCodeFromUrl();
      if (stored && (!urlCode || urlCode === stored.roomCode)) {
        setActiveRoomCode(stored.roomCode);
        setMyPlayerId(stored.playerId);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to Firestore room document ONLY when authReady && authUser && activeRoomCode
  useEffect(() => {
    if (!authReady || !authUser || !activeRoomCode) {
      return;
    }

    setConnectionStatus('connecting');
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    const unsub = onSnapshot(
      roomRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          if (Date.now() - joiningOrCreatingRef.current < 2500) {
            return;
          }
          writeStoredSession(null);
          updateRoomUrlParam(null);
          setActiveRoomCode(null);
          setMyPlayerId(null);
          setRawRoom(null);
          setAnimOverlay(null);
          setConnectionStatus('idle');
          setRoomError('Room tidak ditemukan atau telah ditutup oleh Host.');
          return;
        }

        const data = snapshot.data() as FirestoreRoomDoc;
        setRawRoom(data);
        setConnectionStatus('connected');

        if (myPlayerId && !data.players.some((p) => p.id === myPlayerId)) {
          writeStoredSession(null);
          updateRoomUrlParam(null);
          setActiveRoomCode(null);
          setMyPlayerId(null);
          setRawRoom(null);
          setAnimOverlay(null);
          setConnectionStatus('idle');
          setRoomError('Anda telah keluar dari room.');
        }
      },
      (error) => {
        setConnectionStatus('error');
        setRoomError(
          'Gagal terhubung ke room Firestore. Periksa koneksi internet Anda.'
        );
        try {
          handleFirestoreError(error, OperationType.GET, roomPath);
        } catch {
          // Structured error already logged by handleFirestoreError
        }
      }
    );

    return () => {
      unsub();
    };
  }, [authReady, authUser, activeRoomCode, myPlayerId]);

  // Synchronized visual animation playback whenever rawRoom.lastMove changes
  useEffect(() => {
    if (!rawRoom || !rawRoom.lastMove) {
      clearAnimTimers();
      setAnimOverlay(null);
      seenMoveIdRef.current = null;
      return;
    }

    const move = rawRoom.lastMove;
    if (seenMoveIdRef.current === move.id) {
      return;
    }
    seenMoveIdRef.current = move.id;

    // Skip stale animations on refresh/late snapshot (> 4s old)
    if (Date.now() - move.createdAtMs > 4000) {
      clearAnimTimers();
      setAnimOverlay(null);
      return;
    }

    clearAnimTimers();

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      animTimersRef.current.push(id);
      return id;
    };

    // Phase 1: Dice roll animation (650ms)
    setAnimOverlay({
      moveId: move.id,
      playerId: move.playerId,
      playerIndex: move.playerIndex,
      diceValue: move.roll,
      isRolling: true,
      isMoving: false,
      playerTile: move.fromTile,
      highlightedTile: null,
      explodingBombTile: null,
    });

    // Phase 2: Step-by-step hop along path
    schedule(() => {
      setAnimOverlay((prev) =>
        prev && prev.moveId === move.id
          ? { ...prev, isRolling: false, isMoving: true }
          : prev
      );

      move.path.forEach((stepTile, idx) => {
        schedule(() => {
          setAnimOverlay((prev) =>
            prev && prev.moveId === move.id
              ? {
                  ...prev,
                  playerTile: stepTile,
                  highlightedTile: stepTile,
                }
              : prev
          );
        }, (idx + 1) * 145);
      });

      const landedAtMs = move.path.length * 145 + 160;
      schedule(() => {
        if (move.outcomeType === 'bomb') {
          setAnimOverlay((prev) =>
            prev && prev.moveId === move.id
              ? {
                  ...prev,
                  playerTile: move.landedTile,
                  highlightedTile: move.landedTile,
                  explodingBombTile: move.landedTile,
                }
              : prev
          );
          schedule(() => {
            setAnimOverlay((prev) =>
              prev && prev.moveId === move.id
                ? {
                    ...prev,
                    playerTile: move.finalTile,
                    highlightedTile: move.finalTile,
                    explodingBombTile: null,
                  }
                : prev
            );
            schedule(() => {
              setAnimOverlay(null);
            }, 350);
          }, 950);
          return;
        }

        if (move.outcomeType === 'snake') {
          setAnimOverlay((prev) =>
            prev && prev.moveId === move.id
              ? {
                  ...prev,
                  playerTile: move.landedTile,
                  highlightedTile: move.landedTile,
                }
              : prev
          );
          schedule(() => {
            setAnimOverlay((prev) =>
              prev && prev.moveId === move.id
                ? {
                    ...prev,
                    playerTile: move.finalTile,
                    highlightedTile: move.finalTile,
                  }
                : prev
            );
            schedule(() => {
              setAnimOverlay(null);
            }, 380);
          }, 500);
          return;
        }

        // Normal, Ladder challenge, Bonus challenge, or Win
        schedule(() => {
          setAnimOverlay(null);
        }, 220);
      }, landedAtMs);
    }, 650);
  }, [rawRoom, clearAnimTimers]);

  // Compose effective RoomPublicState combining Firestore snapshot + smooth local animation overlay
  const roomState: RoomPublicState | null = useMemo(() => {
    if (!rawRoom) return null;

    if (!animOverlay) {
      return {
        code: rawRoom.code,
        hostUid: rawRoom.hostUid,
        hostPlayerId: rawRoom.hostPlayerId,
        phase: rawRoom.phase,
        topic: rawRoom.topic,
        difficulty: rawRoom.difficulty,
        players: rawRoom.players,
        currentPlayerIndex: rawRoom.currentPlayerIndex,
        diceValue: rawRoom.diceValue,
        isRolling: false,
        isMoving: false,
        highlightedTile: rawRoom.highlightedTile,
        explodingBombTile: rawRoom.explodingBombTile,
        bombTiles: rawRoom.bombTiles,
        bonusTiles: rawRoom.bonusTiles,
        boardLinks: rawRoom.boardLinks,
        shiftedLinkIds: rawRoom.shiftedLinkIds,
        activeChallenge: rawRoom.activeChallenge,
        lastMove: rawRoom.lastMove,
        turnLogs: rawRoom.turnLogs,
        turnNotice: rawRoom.turnNotice,
        chatMessages: Array.isArray(rawRoom.chatMessages)
          ? rawRoom.chatMessages
          : [],
        winnerId: rawRoom.winnerId,
        stateVersion: rawRoom.stateVersion,
      };
    }

    const overlaidPlayers = rawRoom.players.map((p) =>
      p.id === animOverlay.playerId
        ? { ...p, position: animOverlay.playerTile }
        : p
    );

    return {
      code: rawRoom.code,
      hostUid: rawRoom.hostUid,
      hostPlayerId: rawRoom.hostPlayerId,
      phase:
        rawRoom.phase === 'GAME_OVER' && animOverlay.isMoving
          ? 'PLAYING'
          : rawRoom.phase,
      topic: rawRoom.topic,
      difficulty: rawRoom.difficulty,
      players: overlaidPlayers,
      currentPlayerIndex: animOverlay.playerIndex,
      diceValue: animOverlay.diceValue,
      isRolling: animOverlay.isRolling,
      isMoving: animOverlay.isMoving,
      highlightedTile: animOverlay.highlightedTile,
      explodingBombTile: animOverlay.explodingBombTile,
      bombTiles: rawRoom.bombTiles,
      bonusTiles: rawRoom.bonusTiles,
      boardLinks: rawRoom.boardLinks,
      shiftedLinkIds: rawRoom.shiftedLinkIds,
      activeChallenge: null,
      lastMove: rawRoom.lastMove,
      turnLogs: rawRoom.turnLogs,
      turnNotice: null,
      chatMessages: Array.isArray(rawRoom.chatMessages)
        ? rawRoom.chatMessages
        : [],
      winnerId: null,
      stateVersion: rawRoom.stateVersion,
    };
  }, [rawRoom, animOverlay]);

  const signInGoogle = useCallback(async () => {
    setRoomError(null);
    setAuthLoading(true);
    try {
      const user = await signInWithGoogleForMultiplayer();
      setAuthUser(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setRoomError(
          'Gagal masuk dengan akun Google. Pastikan pop-up diizinkan lalu coba lagi.'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    setRoomError(null);
    await signOutFirebaseUser();
  }, []);

  const handleOpError = useCallback(
    (err: unknown, op: OperationType, path: string, fallbackMsg: string) => {
      if (err instanceof RoomActionError) {
        setRoomError(err.message);
        return;
      }
      setRoomError(fallbackMsg);
      try {
        handleFirestoreError(err, op, path);
      } catch {
        // Logged via handleFirestoreError
      }
    },
    []
  );

  const createRoom = useCallback(
    async (params: {
      playerName: string;
      topic: TopicCategory;
      difficulty: DifficultyLevel;
    }) => {
      const user = auth.currentUser;
      if (!user) {
        setRoomError('Silakan masuk dengan Google terlebih dahulu.');
        return;
      }

      setRoomError(null);
      setConnectionStatus('connecting');

      let code = generateRoomCode();
      for (let i = 0; i < 6; i++) {
        const checkSnap = await getDoc(doc(db, 'rooms', code)).catch(() => null);
        if (!checkSnap || !checkSnap.exists()) break;
        code = generateRoomCode();
      }

      const roomPath = `rooms/${code}`;
      const roomRef = doc(db, 'rooms', code);
      const playerId = generateId('p');
      const hostName = sanitizeName(params.playerName, 'Pemain 1');
      const hostPlayer = createRoomPlayer(playerId, user.uid, hostName, 0, true);

      try {
        await runTransaction(db, async (tx) => {
          const existingSnap = await tx.get(roomRef);
          if (existingSnap.exists()) {
            throw new RoomActionError('Kode room bentrok, silakan coba lagi.');
          }

          tx.set(roomRef, {
            code,
            hostUid: user.uid,
            hostPlayerId: playerId,
            phase: 'LOBBY',
            topic: params.topic,
            difficulty: params.difficulty,
            players: [hostPlayer],
            playerUids: [user.uid],
            currentPlayerIndex: 0,
            diceValue: 1,
            highlightedTile: null,
            explodingBombTile: null,
            bombTiles: [],
            bonusTiles: BONUS_TILES,
            boardLinks: BOARD_LINKS,
            shiftedLinkIds: [],
            activeChallenge: null,
            lastMove: null,
            turnLogs: [],
            turnNotice: null,
            chatMessages: [],
            winnerId: null,
            stateVersion: 1,
            usedQuestionIds: [],
            lastQuestionId: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        writeStoredSession({ roomCode: code, playerId });
        updateRoomUrlParam(code);
        setMyPlayerId(playerId);
        joiningOrCreatingRef.current = Date.now();
        setActiveRoomCode(code);
      } catch (err) {
        setConnectionStatus('idle');
        handleOpError(
          err,
          OperationType.CREATE,
          roomPath,
          'Gagal membuat room baru. Periksa koneksi internet lalu coba lagi.'
        );
      }
    },
    [handleOpError]
  );

  const joinRoom = useCallback(
    async (params: { roomCode: string; playerName: string }) => {
      const user = auth.currentUser;
      if (!user) {
        setRoomError('Silakan masuk dengan Google terlebih dahulu.');
        return;
      }

      const code = params.roomCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        setRoomError('Format kode room tidak valid.');
        return;
      }

      setRoomError(null);
      setConnectionStatus('connecting');
      const roomPath = `rooms/${code}`;
      const roomRef = doc(db, 'rooms', code);
      const playerId = generateId('p');

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) {
            throw new RoomActionError(
              'Kode room tidak ditemukan. Periksa kembali kode dari Host.'
            );
          }

          const data = snap.data() as FirestoreRoomDoc;
          if (data.phase !== 'LOBBY') {
            throw new RoomActionError(
              'Permainan di room ini sudah dimulai.'
            );
          }
          if (data.players.length >= 10) {
            throw new RoomActionError(
              'Room sudah penuh (maksimal 10 perangkat).'
            );
          }

          const fallbackName = `Pemain ${data.players.length + 1}`;
          const playerName = sanitizeName(params.playerName, fallbackName);
          const newPlayer = createRoomPlayer(
            playerId,
            user.uid,
            playerName,
            data.players.length,
            false
          );
          const nextPlayers = [...data.players, newPlayer];
          const existingUids = Array.isArray(data.playerUids)
            ? data.playerUids
            : [data.hostUid];
          const nextPlayerUids = existingUids.includes(user.uid)
            ? existingUids
            : [...existingUids, user.uid];

          tx.update(roomRef, {
            players: nextPlayers,
            playerUids: nextPlayerUids,
            updatedAt: serverTimestamp(),
          });
        });

        writeStoredSession({ roomCode: code, playerId });
        updateRoomUrlParam(code);
        setMyPlayerId(playerId);
        joiningOrCreatingRef.current = Date.now();
        setActiveRoomCode(code);
      } catch (err) {
        setConnectionStatus('idle');
        handleOpError(
          err,
          OperationType.UPDATE,
          roomPath,
          'Gagal bergabung ke room. Periksa kode room dan koneksi internet Anda.'
        );
      }
    },
    [handleOpError]
  );

  const leaveRoom = useCallback(async () => {
    const code = activeRoomCode;
    const pid = myPlayerId;
    const user = auth.currentUser;

    clearAnimTimers();
    writeStoredSession(null);
    updateRoomUrlParam(null);
    setActiveRoomCode(null);
    setMyPlayerId(null);
    setRawRoom(null);
    setAnimOverlay(null);
    setRoomError(null);
    setConnectionStatus('idle');

    if (!code || !pid || !user) return;
    const roomPath = `rooms/${code}`;
    const roomRef = doc(db, 'rooms', code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreRoomDoc;
        const remaining = data.players.filter((p) => p.id !== pid);

        if (remaining.length === 0) {
          if (data.hostUid === user.uid) {
            tx.delete(roomRef);
          }
          return;
        }

        const hostGone = !remaining.some((p) => p.id === data.hostPlayerId);
        const nextHost = hostGone
          ? remaining[0]
          : remaining.find((p) => p.id === data.hostPlayerId) || remaining[0];
        const nextPlayers = remaining.map((p) => ({
          ...p,
          isHost: p.id === nextHost.id,
        }));
        const nextUids = Array.from(
          new Set(
            nextPlayers
              .map((p) => p.uid)
              .filter((u): u is string => typeof u === 'string' && u.length > 0)
          )
        );
        const nextIdx =
          data.currentPlayerIndex >= nextPlayers.length
            ? 0
            : data.currentPlayerIndex;

        tx.update(roomRef, {
          players: nextPlayers,
          playerUids: nextUids,
          hostUid: nextHost.uid || data.hostUid,
          hostPlayerId: nextHost.id,
          currentPlayerIndex: nextIdx,
          updatedAt: serverTimestamp(),
        });
      });
    } catch {
      // Ignore leave cleanup errors after disconnecting UI cleanly
    }
  }, [activeRoomCode, myPlayerId, clearAnimTimers]);

  const updateSettings = useCallback(
    async (topic: TopicCategory, difficulty: DifficultyLevel) => {
      const user = auth.currentUser;
      if (!activeRoomCode) return;
      if (!user) {
        setRoomError('Sesi login diperlukan. Silakan masuk terlebih dahulu.');
        return;
      }
      const roomPath = `rooms/${activeRoomCode}`;
      const roomRef = doc(db, 'rooms', activeRoomCode);

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) {
            throw new RoomActionError('Room tidak ditemukan.');
          }
          const data = snap.data() as FirestoreRoomDoc;
          if (data.hostUid !== user.uid) {
            throw new RoomActionError('Hanya Host room yang dapat mengubah pengaturan.');
          }
          if (data.phase !== 'LOBBY') {
            throw new RoomActionError('Permainan sudah dimulai atau berakhir.');
          }

          tx.update(roomRef, {
            topic,
            difficulty,
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (err) {
        handleOpError(
          err,
          OperationType.UPDATE,
          roomPath,
          'Gagal memperbarui pengaturan room.'
        );
      }
    },
    [activeRoomCode, handleOpError]
  );

  const updatePlayerName = useCallback(
    async (rawName: string): Promise<boolean> => {
      const user = auth.currentUser;
      const cleaned = rawName.trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!activeRoomCode || !myPlayerId || !cleaned) return false;
      if (!user) {
        setRoomError('Sesi login diperlukan. Silakan masuk terlebih dahulu.');
        return false;
      }

      const roomPath = `rooms/${activeRoomCode}`;
      const roomRef = doc(db, 'rooms', activeRoomCode);

      try {
        let updated = false;
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) {
            throw new RoomActionError('Room tidak ditemukan.');
          }
          const data = snap.data() as FirestoreRoomDoc;
          if (data.phase !== 'LOBBY') {
            throw new RoomActionError(
              'Nama hanya dapat diubah sebelum permainan dimulai.'
            );
          }

          let found = false;
          const nextPlayers = data.players.map((p) => {
            if (p.id === myPlayerId && (!p.uid || p.uid === user.uid)) {
              found = true;
              return { ...p, name: cleaned };
            }
            return p;
          });

          if (!found) {
            throw new RoomActionError('Data pemain Anda tidak ditemukan di room.');
          }

          tx.update(roomRef, {
            players: nextPlayers,
            updatedAt: serverTimestamp(),
          });
          updated = true;
        });
        return updated;
      } catch (err) {
        handleOpError(
          err,
          OperationType.UPDATE,
          roomPath,
          'Gagal mengubah nama pemain.'
        );
        return false;
      }
    },
    [activeRoomCode, myPlayerId, handleOpError]
  );

  const startGame = useCallback(async () => {
    const user = auth.currentUser;
    if (!activeRoomCode) return;
    if (!user) {
      setRoomError('Sesi login diperlukan. Silakan masuk terlebih dahulu.');
      return;
    }
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          throw new RoomActionError('Room tidak ditemukan.');
        }
        const data = snap.data() as FirestoreRoomDoc;
        if (data.hostUid !== user.uid) {
          throw new RoomActionError('Hanya Host room yang dapat memulai permainan.');
        }
        if (data.phase !== 'LOBBY') {
          throw new RoomActionError('Permainan sudah dimulai.');
        }

        const rule = DIFFICULTY_RULES[data.difficulty];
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

        const resetPlayers = data.players.map((p, idx) => {
          const preset = TOKEN_PRESETS[idx % TOKEN_PRESETS.length];
          return {
            ...resetPlayerStats(p),
            shape: preset.shape,
            colorHex: preset.colorHex,
          };
        });

        const initLog: TurnLogEntry = {
          id: generateId('log-init'),
          playerName: resetPlayers[0].name,
          playerColor: resetPlayers[0].colorHex,
          playerShape: resetPlayers[0].shape,
          message: `Room ${data.code} dimulai (${resetPlayers.length} perangkat · ${TOPIC_SHORT_LABELS[data.topic]} · Level ${rule.label}).`,
          outcome: 'normal',
        };

        tx.update(roomRef, {
          phase: 'PLAYING',
          players: resetPlayers,
          currentPlayerIndex: 0,
          diceValue: 1,
          highlightedTile: null,
          explodingBombTile: null,
          boardLinks: initialLinks,
          shiftedLinkIds: [],
          bonusTiles: initialBonus,
          bombTiles: initialBombs,
          activeChallenge: null,
          lastMove: null,
          winnerId: null,
          turnNotice: null,
          turnLogs: [initLog],
          chatMessages: [],
          usedQuestionIds: [],
          lastQuestionId: null,
          stateVersion: data.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleOpError(
        err,
        OperationType.UPDATE,
        roomPath,
        'Gagal memulai permainan room.'
      );
    }
  }, [activeRoomCode, handleOpError]);

  const restartToLobby = useCallback(async () => {
    const user = auth.currentUser;
    if (!activeRoomCode) return;
    if (!user) {
      setRoomError('Sesi login diperlukan. Silakan masuk terlebih dahulu.');
      return;
    }
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          throw new RoomActionError('Room tidak ditemukan.');
        }
        const data = snap.data() as FirestoreRoomDoc;
        if (data.hostUid !== user.uid) {
          throw new RoomActionError('Hanya Host room yang dapat mengembalikan ke lobi.');
        }

        const resetPlayers = data.players.map(resetPlayerStats);
        tx.update(roomRef, {
          phase: 'LOBBY',
          players: resetPlayers,
          currentPlayerIndex: 0,
          diceValue: 1,
          highlightedTile: null,
          explodingBombTile: null,
          boardLinks: BOARD_LINKS,
          shiftedLinkIds: [],
          bonusTiles: BONUS_TILES,
          bombTiles: [],
          activeChallenge: null,
          lastMove: null,
          winnerId: null,
          turnNotice: null,
          turnLogs: [],
          chatMessages: [],
          usedQuestionIds: [],
          lastQuestionId: null,
          stateVersion: data.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleOpError(
        err,
        OperationType.UPDATE,
        roomPath,
        'Gagal kembali ke lobi room.'
      );
    }
  }, [activeRoomCode, handleOpError]);

  const skipDisconnectedTurn = useCallback(async () => {
    const user = auth.currentUser;
    if (!activeRoomCode || !user) return;
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreRoomDoc;
        if (data.hostUid !== user.uid || data.phase !== 'PLAYING') return;

        const skipped = data.players[data.currentPlayerIndex];
        const nextIdx = (data.currentPlayerIndex + 1) % data.players.length;
        const nextPlayer = data.players[nextIdx];

        let nextLinks = data.boardLinks;
        let movedIds: string[] = [];
        let nextBonus = data.bonusTiles;
        let nextBombs = data.bombTiles;
        let logs = [...data.turnLogs];

        if (skipped) {
          logs = [
            {
              id: generateId('log-skip'),
              playerName: skipped.name,
              playerColor: skipped.colorHex,
              playerShape: skipped.shape,
              message: `Giliran ${skipped.name} dilewati oleh Host.`,
              outcome: 'normal' as const,
            },
            ...logs,
          ];
        }

        if (nextIdx === 0) {
          const reloc = buildRoundRelocation(data, data.players);
          nextLinks = reloc.nextLinks;
          movedIds = reloc.movedIds;
          nextBonus = reloc.nextBonus;
          nextBombs = reloc.nextBombs;
          if (reloc.roundLog) {
            logs = [reloc.roundLog, ...logs];
          }
        }

        let turnNotice: TurnNoticeState | null = null;
        if (nextPlayer) {
          turnNotice = {
            id: generateId('turn'),
            playerId: nextPlayer.id,
            playerName: nextPlayer.name,
            playerShape: nextPlayer.shape,
            playerColor: nextPlayer.colorHex,
            isBot: false,
          };
          logs = [
            {
              id: generateId('log-turn'),
              playerName: nextPlayer.name,
              playerColor: nextPlayer.colorHex,
              playerShape: nextPlayer.shape,
              message: `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
              outcome: 'turn' as const,
            },
            ...logs,
          ];
        }

        tx.update(roomRef, {
          currentPlayerIndex: nextIdx,
          activeChallenge: null,
          lastMove: null,
          highlightedTile: null,
          explodingBombTile: null,
          boardLinks: nextLinks,
          shiftedLinkIds: movedIds,
          bonusTiles: nextBonus,
          bombTiles: nextBombs,
          turnNotice,
          turnLogs: logs.slice(0, 10),
          stateVersion: data.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleOpError(
        err,
        OperationType.UPDATE,
        roomPath,
        'Gagal melewati giliran pemain.'
      );
    }
  }, [activeRoomCode, handleOpError]);

  const rollDice = useCallback(async () => {
    const user = auth.currentUser;
    if (!activeRoomCode || !myPlayerId || !user || animOverlay) return;
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreRoomDoc;
        if (data.phase !== 'PLAYING' || data.activeChallenge) return;

        const playerIdx = data.currentPlayerIndex;
        const activePlayer = data.players[playerIdx];
        if (
          !activePlayer ||
          activePlayer.id !== myPlayerId ||
          activePlayer.uid !== user.uid
        ) {
          return;
        }

        const preRollPos = activePlayer.position;
        const roll = Math.floor(Math.random() * 6) + 1;
        const path = buildStepPath(preRollPos, roll);
        const landedTile = path[path.length - 1];
        const moveId = generateId('mv');
        const nowMs = Date.now();

        // 1. Exact 100 win
        if (landedTile === 100) {
          const updatedPlayers = data.players.map((p, idx) =>
            idx === playerIdx
              ? { ...p, position: 100, score: p.score + 50, lastSeenMs: nowMs }
              : p
          );
          const winLog: TurnLogEntry = {
            id: generateId('log-win'),
            playerName: activePlayer.name,
            playerColor: activePlayer.colorHex,
            playerShape: activePlayer.shape,
            message: `Melempar dadu ${roll} dan tiba tepat di petak 100!`,
            outcome: 'win',
          };
          tx.update(roomRef, {
            phase: 'GAME_OVER',
            players: updatedPlayers,
            diceValue: roll,
            highlightedTile: 100,
            explodingBombTile: null,
            winnerId: activePlayer.id,
            turnNotice: null,
            lastMove: {
              id: moveId,
              playerId: activePlayer.id,
              playerIndex: playerIdx,
              roll,
              fromTile: preRollPos,
              path,
              landedTile: 100,
              outcomeType: 'win',
              finalTile: 100,
              createdAtMs: nowMs,
            },
            turnLogs: [winLog, ...data.turnLogs].slice(0, 10),
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // 2. Bomb tile
        if (data.bombTiles.includes(landedTile)) {
          const updatedPlayers = data.players.map((p, idx) =>
            idx === playerIdx
              ? {
                  ...p,
                  position: preRollPos,
                  bombsHit: p.bombsHit + 1,
                  lastSeenMs: nowMs,
                }
              : p
          );
          const bombLog: TurnLogEntry = {
            id: generateId('log-bomb'),
            playerName: activePlayer.name,
            playerColor: activePlayer.colorHex,
            playerShape: activePlayer.shape,
            message: `Melempar ${roll} dan terkena bom di petak ${landedTile}! Kembali ke petak ${preRollPos}.`,
            outcome: 'bomb',
          };

          const nextIdx = (playerIdx + 1) % updatedPlayers.length;
          const nextPlayer = updatedPlayers[nextIdx];
          let nextLinks = data.boardLinks;
          let movedIds: string[] = [];
          let nextBonus = data.bonusTiles;
          let nextBombs = data.bombTiles;
          let logs = [bombLog, ...data.turnLogs];

          if (nextIdx === 0) {
            const reloc = buildRoundRelocation(data, updatedPlayers);
            nextLinks = reloc.nextLinks;
            movedIds = reloc.movedIds;
            nextBonus = reloc.nextBonus;
            nextBombs = reloc.nextBombs;
            if (reloc.roundLog) logs = [reloc.roundLog, ...logs];
          }

          const turnNotice: TurnNoticeState | null = nextPlayer
            ? {
                id: generateId('turn'),
                playerId: nextPlayer.id,
                playerName: nextPlayer.name,
                playerShape: nextPlayer.shape,
                playerColor: nextPlayer.colorHex,
                isBot: false,
              }
            : null;
          if (nextPlayer && updatedPlayers.length > 1) {
            logs = [
              {
                id: generateId('log-turn'),
                playerName: nextPlayer.name,
                playerColor: nextPlayer.colorHex,
                playerShape: nextPlayer.shape,
                message: `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
                outcome: 'turn',
              },
              ...logs,
            ];
          }

          tx.update(roomRef, {
            players: updatedPlayers,
            currentPlayerIndex: nextIdx,
            diceValue: roll,
            highlightedTile: null,
            explodingBombTile: null,
            boardLinks: nextLinks,
            shiftedLinkIds: movedIds,
            bonusTiles: nextBonus,
            bombTiles: nextBombs,
            turnNotice,
            lastMove: {
              id: moveId,
              playerId: activePlayer.id,
              playerIndex: playerIdx,
              roll,
              fromTile: preRollPos,
              path,
              landedTile,
              outcomeType: 'bomb',
              finalTile: preRollPos,
              createdAtMs: nowMs,
            },
            turnLogs: logs.slice(0, 10),
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // 3. Snake / Ladder / Bonus
        const link = getLinkAtTile(landedTile, data.boardLinks);
        const bonus = isBonusTile(landedTile, data.bonusTiles);

        if (link?.type === 'snake') {
          const updatedPlayers = data.players.map((p, idx) =>
            idx === playerIdx
              ? {
                  ...p,
                  position: link.to,
                  snakesBitten: p.snakesBitten + 1,
                  lastSeenMs: nowMs,
                }
              : p
          );
          const snakeLog: TurnLogEntry = {
            id: generateId('log-snake'),
            playerName: activePlayer.name,
            playerColor: activePlayer.colorHex,
            playerShape: activePlayer.shape,
            message: `Berhenti di kepala ular petak ${link.from}! Turun mengikuti ekor ular (${link.from - link.to} langkah) ke petak ${link.to}.`,
            outcome: 'snake',
          };

          const nextIdx = (playerIdx + 1) % updatedPlayers.length;
          const nextPlayer = updatedPlayers[nextIdx];
          let nextLinks = data.boardLinks;
          let movedIds: string[] = [];
          let nextBonus = data.bonusTiles;
          let nextBombs = data.bombTiles;
          let logs = [snakeLog, ...data.turnLogs];

          if (nextIdx === 0) {
            const reloc = buildRoundRelocation(data, updatedPlayers);
            nextLinks = reloc.nextLinks;
            movedIds = reloc.movedIds;
            nextBonus = reloc.nextBonus;
            nextBombs = reloc.nextBombs;
            if (reloc.roundLog) logs = [reloc.roundLog, ...logs];
          }

          const turnNotice: TurnNoticeState | null = nextPlayer
            ? {
                id: generateId('turn'),
                playerId: nextPlayer.id,
                playerName: nextPlayer.name,
                playerShape: nextPlayer.shape,
                playerColor: nextPlayer.colorHex,
                isBot: false,
              }
            : null;
          if (nextPlayer && updatedPlayers.length > 1) {
            logs = [
              {
                id: generateId('log-turn'),
                playerName: nextPlayer.name,
                playerColor: nextPlayer.colorHex,
                playerShape: nextPlayer.shape,
                message: `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
                outcome: 'turn',
              },
              ...logs,
            ];
          }

          tx.update(roomRef, {
            players: updatedPlayers,
            currentPlayerIndex: nextIdx,
            diceValue: roll,
            highlightedTile: null,
            explodingBombTile: null,
            boardLinks: nextLinks,
            shiftedLinkIds: movedIds,
            bonusTiles: nextBonus,
            bombTiles: nextBombs,
            turnNotice,
            lastMove: {
              id: moveId,
              playerId: activePlayer.id,
              playerIndex: playerIdx,
              roll,
              fromTile: preRollPos,
              path,
              landedTile,
              outcomeType: 'snake',
              finalTile: link.to,
              createdAtMs: nowMs,
            },
            turnLogs: logs.slice(0, 10),
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        if (link || bonus) {
          const usedSet = new Set(data.usedQuestionIds || []);
          const rawQ = pickRandomQuestion(
            data.topic,
            data.difficulty,
            usedSet,
            questionsRef.current,
            data.lastQuestionId
          );
          const cleanQ = sanitizeQuestionForFirestore(rawQ);
          const nextUsed = usedSet.has(cleanQ.id)
            ? data.usedQuestionIds
            : [...(data.usedQuestionIds || []), cleanQ.id].slice(-400);

          const challenge: ActiveRoomChallenge = {
            reason: link ? 'ladder' : 'bonus',
            ...(link ? { link } : {}),
            tile: landedTile,
            question: cleanQ,
            playerId: activePlayer.id,
            playerName: activePlayer.name,
            startedAt: nowMs + path.length * 145 + 850,
            submittedIndex: null,
            timedOut: false,
            isCorrect: null,
            revealedCorrectIndex: null,
          };

          const updatedPlayers = data.players.map((p, idx) =>
            idx === playerIdx
              ? { ...p, position: landedTile, lastSeenMs: nowMs }
              : p
          );

          tx.update(roomRef, {
            players: updatedPlayers,
            diceValue: roll,
            highlightedTile: landedTile,
            explodingBombTile: null,
            activeChallenge: challenge,
            usedQuestionIds: nextUsed,
            lastQuestionId: cleanQ.id,
            lastMove: {
              id: moveId,
              playerId: activePlayer.id,
              playerIndex: playerIdx,
              roll,
              fromTile: preRollPos,
              path,
              landedTile,
              outcomeType: link ? 'ladder' : 'bonus',
              finalTile: landedTile,
              createdAtMs: nowMs,
            },
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        // 4. Normal tile
        const updatedPlayers = data.players.map((p, idx) =>
          idx === playerIdx
            ? { ...p, position: landedTile, lastSeenMs: nowMs }
            : p
        );
        const normalLog: TurnLogEntry = {
          id: generateId('log-norm'),
          playerName: activePlayer.name,
          playerColor: activePlayer.colorHex,
          playerShape: activePlayer.shape,
          message: `Melempar dadu ${roll} dan maju ke petak ${landedTile}.`,
          outcome: 'normal',
        };

        const nextIdx = (playerIdx + 1) % updatedPlayers.length;
        const nextPlayer = updatedPlayers[nextIdx];
        let nextLinks = data.boardLinks;
        let movedIds: string[] = [];
        let nextBonus = data.bonusTiles;
        let nextBombs = data.bombTiles;
        let logs = [normalLog, ...data.turnLogs];

        if (nextIdx === 0) {
          const reloc = buildRoundRelocation(data, updatedPlayers);
          nextLinks = reloc.nextLinks;
          movedIds = reloc.movedIds;
          nextBonus = reloc.nextBonus;
          nextBombs = reloc.nextBombs;
          if (reloc.roundLog) logs = [reloc.roundLog, ...logs];
        }

        const turnNotice: TurnNoticeState | null = nextPlayer
          ? {
              id: generateId('turn'),
              playerId: nextPlayer.id,
              playerName: nextPlayer.name,
              playerShape: nextPlayer.shape,
              playerColor: nextPlayer.colorHex,
              isBot: false,
            }
          : null;
        if (nextPlayer && updatedPlayers.length > 1) {
          logs = [
            {
              id: generateId('log-turn'),
              playerName: nextPlayer.name,
              playerColor: nextPlayer.colorHex,
              playerShape: nextPlayer.shape,
              message: `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
              outcome: 'turn',
            },
            ...logs,
          ];
        }

        tx.update(roomRef, {
          players: updatedPlayers,
          currentPlayerIndex: nextIdx,
          diceValue: roll,
          highlightedTile: null,
          explodingBombTile: null,
          boardLinks: nextLinks,
          shiftedLinkIds: movedIds,
          bonusTiles: nextBonus,
          bombTiles: nextBombs,
          turnNotice,
          lastMove: {
            id: moveId,
            playerId: activePlayer.id,
            playerIndex: playerIdx,
            roll,
            fromTile: preRollPos,
            path,
            landedTile,
            outcomeType: 'normal',
            finalTile: landedTile,
            createdAtMs: nowMs,
          },
          turnLogs: logs.slice(0, 10),
          stateVersion: data.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleOpError(
        err,
        OperationType.UPDATE,
        roomPath,
        'Gagal melempar dadu. Periksa koneksi internet Anda.'
      );
    }
  }, [activeRoomCode, myPlayerId, animOverlay, handleOpError]);

  const submitAnswer = useCallback(
    async (optionIndex: number | null, timedOut = false) => {
      const user = auth.currentUser;
      if (!activeRoomCode || !myPlayerId || !user) return;
      const roomPath = `rooms/${activeRoomCode}`;
      const roomRef = doc(db, 'rooms', activeRoomCode);

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as FirestoreRoomDoc;
          const ch = data.activeChallenge;
          if (
            data.phase !== 'PLAYING' ||
            !ch ||
            ch.playerId !== myPlayerId ||
            ch.submittedIndex !== null ||
            ch.timedOut
          ) {
            return;
          }

          const isCorrect = !timedOut && optionIndex === ch.question.correctIndex;
          tx.update(roomRef, {
            activeChallenge: {
              ...ch,
              submittedIndex: timedOut ? null : optionIndex,
              timedOut,
              isCorrect,
              revealedCorrectIndex: ch.question.correctIndex,
            },
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (err) {
        handleOpError(
          err,
          OperationType.UPDATE,
          roomPath,
          'Gagal mengirim jawaban soal.'
        );
      }
    },
    [activeRoomCode, myPlayerId, handleOpError]
  );

  const continueAfterChallenge = useCallback(async () => {
    const user = auth.currentUser;
    if (!activeRoomCode || !myPlayerId || !user) return;
    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreRoomDoc;
        const ch = data.activeChallenge;
        if (data.phase !== 'PLAYING' || !ch) return;
        if (ch.submittedIndex === null && !ch.timedOut) return;

        const playerIdx = data.players.findIndex((p) => p.id === ch.playerId);
        if (playerIdx === -1) return;
        const targetPlayer = data.players[playerIdx];
        if (targetPlayer.uid !== user.uid && data.hostUid !== user.uid) return;

        const isCorrect = Boolean(ch.isCorrect);
        const qCat = ch.question.category;
        const qDiff = ch.question.difficulty;
        const rule = DIFFICULTY_RULES[data.difficulty];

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
            logMessage = `Jawaban belum tepat di petak tantangan. Mundur ${rule.wrongStepsBack} kotak ke petak ${finalPos} (-${rule.wrongPoints} poin).`;
            logOutcome = 'normal';
          }
        }

        const updatedPlayers = data.players.map((p, idx) => {
          if (idx !== playerIdx) return p;
          return {
            ...p,
            position: finalPos,
            score: p.score + scoreDelta,
            correctCount: p.correctCount + (isCorrect ? 1 : 0),
            wrongCount: p.wrongCount + (isCorrect ? 0 : 1),
            laddersClimbed: p.laddersClimbed + climbed,
            treasuresHit: p.treasuresHit + (ch.reason === 'bonus' ? 1 : 0),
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
            lastSeenMs: Date.now(),
          };
        });

        const outcomeLog: TurnLogEntry = {
          id: generateId('log-ch'),
          playerName: targetPlayer.name,
          playerColor: targetPlayer.colorHex,
          playerShape: targetPlayer.shape,
          message: logMessage,
          outcome: logOutcome,
        };

        if (finalPos === 100) {
          tx.update(roomRef, {
            phase: 'GAME_OVER',
            players: updatedPlayers,
            activeChallenge: null,
            lastMove: null,
            highlightedTile: 100,
            winnerId: targetPlayer.id,
            turnNotice: null,
            turnLogs: [outcomeLog, ...data.turnLogs].slice(0, 10),
            stateVersion: data.stateVersion + 1,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const nextIdx = (playerIdx + 1) % updatedPlayers.length;
        const nextPlayer = updatedPlayers[nextIdx];
        let nextLinks = data.boardLinks;
        let movedIds: string[] = [];
        let nextBonus = data.bonusTiles;
        let nextBombs = data.bombTiles;
        let logs = [outcomeLog, ...data.turnLogs];

        if (nextIdx === 0) {
          const reloc = buildRoundRelocation(data, updatedPlayers);
          nextLinks = reloc.nextLinks;
          movedIds = reloc.movedIds;
          nextBonus = reloc.nextBonus;
          nextBombs = reloc.nextBombs;
          if (reloc.roundLog) logs = [reloc.roundLog, ...logs];
        }

        const turnNotice: TurnNoticeState | null = nextPlayer
          ? {
              id: generateId('turn'),
              playerId: nextPlayer.id,
              playerName: nextPlayer.name,
              playerShape: nextPlayer.shape,
              playerColor: nextPlayer.colorHex,
              isBot: false,
            }
          : null;
        if (nextPlayer && updatedPlayers.length > 1) {
          logs = [
            {
              id: generateId('log-turn'),
              playerName: nextPlayer.name,
              playerColor: nextPlayer.colorHex,
              playerShape: nextPlayer.shape,
              message: `Giliran berpindah ke ${nextPlayer.name} (Petak ${nextPlayer.position}).`,
              outcome: 'turn',
            },
            ...logs,
          ];
        }

        tx.update(roomRef, {
          players: updatedPlayers,
          currentPlayerIndex: nextIdx,
          activeChallenge: null,
          lastMove: null,
          highlightedTile: null,
          explodingBombTile: null,
          boardLinks: nextLinks,
          shiftedLinkIds: movedIds,
          bonusTiles: nextBonus,
          bombTiles: nextBombs,
          turnNotice,
          turnLogs: logs.slice(0, 10),
          stateVersion: data.stateVersion + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleOpError(
        err,
        OperationType.UPDATE,
        roomPath,
        'Gagal melanjutkan giliran setelah soal.'
      );
    }
  }, [activeRoomCode, myPlayerId, handleOpError]);

  const sendChatMessage = useCallback(
    async (rawText: string): Promise<boolean> => {
      const user = auth.currentUser;
      const text = rawText.trim().replace(/\s+/g, ' ').slice(0, 220);
      if (!activeRoomCode || !user || text.length === 0) {
        return false;
      }

      const roomPath = `rooms/${activeRoomCode}`;
      const roomRef = doc(db, 'rooms', activeRoomCode);

      try {
        let sent = false;
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as FirestoreRoomDoc;
          let sender = myPlayerId
            ? data.players.find((p) => p.id === myPlayerId)
            : undefined;
          if (!sender) {
            sender = data.players.find((p) => p.uid === user.uid);
          }
          if (!sender) {
            sender = {
              id: myPlayerId || generateId('p'),
              uid: user.uid,
              name: user.displayName || 'Pemain',
              isBot: false,
              shape: 'triangle',
              colorHex: '#10b981',
              position: 1,
              score: 0,
              correctCount: 0,
              wrongCount: 0,
              laddersClimbed: 0,
              snakesDodged: 0,
              snakesBitten: 0,
              bombsHit: 0,
              treasuresHit: 0,
              topicStats: { plsv: { correct: 0, total: 0 }, pangkat: { correct: 0, total: 0 }, pythagoras: { correct: 0, total: 0 } },
              difficultyStats: { mudah: { correct: 0, total: 0 }, sedang: { correct: 0, total: 0 }, sulit: { correct: 0, total: 0 } },
              connected: true,
              isHost: false,
              lastSeenMs: Date.now(),
            };
          }

          const cleanSenderName =
            (sender.name && sender.name.trim()) ||
            (user.displayName && user.displayName.trim()) ||
            'Pemain';
          const cleanSenderColor =
            (sender.colorHex && sender.colorHex.trim()) || '#10b981';
          const cleanSenderShape: PlayerTokenShape =
            sender.shape || 'triangle';
          const cleanSenderId =
            (sender.id && sender.id.trim()) ||
            myPlayerId ||
            generateId('p');

          const nextMessage: RoomChatMessage = {
            id: generateId('chat'),
            senderId: cleanSenderId.slice(0, 64),
            senderUid: user.uid,
            senderName: cleanSenderName.slice(0, 32),
            senderColor: cleanSenderColor.slice(0, 32),
            senderShape: cleanSenderShape,
            text,
            createdAtMs: Math.floor(Date.now()),
          };
          const prevMessages = Array.isArray(data.chatMessages)
            ? data.chatMessages
            : [];
          const nextMessages = [...prevMessages, nextMessage].slice(-30);

          tx.update(roomRef, {
            chatMessages: nextMessages,
            updatedAt: serverTimestamp(),
          });
          sent = true;
        });
        return sent;
      } catch (err) {
        handleOpError(
          err,
          OperationType.UPDATE,
          roomPath,
          'Gagal mengirim pesan obrolan.'
        );
        return false;
      }
    },
    [activeRoomCode, myPlayerId, handleOpError]
  );

  return {
    authUser,
    authReady,
    authLoading,
    signInGoogle,
    signOutGoogle,
    connectionStatus,
    roomState,
    myPlayerId,
    roomError,
    clearRoomError: () => setRoomError(null),
    createRoom,
    joinRoom,
    leaveRoom,
    updateSettings,
    updatePlayerName,
    startGame,
    restartToLobby,
    rollDice,
    submitAnswer,
    continueAfterChallenge,
    skipDisconnectedTurn,
    sendChatMessage,
  };
}
