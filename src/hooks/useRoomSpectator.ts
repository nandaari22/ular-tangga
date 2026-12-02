import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { RoomPublicState } from '../types/game';
import type { ConnectionStatus } from './useMultiplayerRoom';

interface UseRoomSpectatorOptions {
  authUser: User | null;
  authReady: boolean;
  enabled: boolean;
}

interface FirestoreRoomSnapshotData extends Omit<RoomPublicState, 'isRolling' | 'isMoving'> {
  updatedAt?: Timestamp | null;
}

export function useRoomSpectator({
  authUser,
  authReady,
  enabled,
}: UseRoomSpectatorOptions) {
  const [spectatorStatus, setSpectatorStatus] =
    useState<ConnectionStatus>('idle');
  const [spectatedRoom, setSpectatedRoom] = useState<RoomPublicState | null>(
    null
  );
  const [spectatorError, setSpectatorError] = useState<string | null>(null);
  const [targetRoomCode, setTargetRoomCode] = useState<string | null>(null);
  const [activeRoomCodes, setActiveRoomCodes] = useState<string[]>([]);

  // Subscribe to all currently playing rooms in Firestore when viewing Statistik
  useEffect(() => {
    if (!enabled || !authReady || !authUser) {
      setActiveRoomCodes([]);
      return;
    }

    const activeRoomsQuery = query(
      collection(db, 'rooms'),
      where('phase', '==', 'PLAYING'),
      limit(50)
    );

    const unsub = onSnapshot(
      activeRoomsQuery,
      (snapshot) => {
        const items: Array<{ code: string; updatedMs: number }> = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Partial<FirestoreRoomSnapshotData>;
          const code =
            typeof data.code === 'string' && data.code.trim().length > 0
              ? data.code.trim().toUpperCase()
              : docSnap.id.toUpperCase();
          const updatedMs =
            data.updatedAt && typeof data.updatedAt.toMillis === 'function'
              ? data.updatedAt.toMillis()
              : 0;
          items.push({ code, updatedMs });
        });

        items.sort((a, b) => b.updatedMs - a.updatedMs);
        setActiveRoomCodes(items.map((item) => item.code));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'rooms');
        } catch {
          // Structured error logged via handleFirestoreError
        }
      }
    );

    return () => {
      unsub();
    };
  }, [enabled, authReady, authUser]);

  // Clear active spectation if user signs out
  useEffect(() => {
    if (authReady && !authUser) {
      setTargetRoomCode(null);
      setSpectatedRoom(null);
      setSpectatorStatus('idle');
    }
  }, [authReady, authUser]);

  // Subscribe to the selected room document in real time
  useEffect(() => {
    if (!authReady || !authUser || !targetRoomCode) {
      return;
    }

    setSpectatorStatus('connecting');
    const roomPath = `rooms/${targetRoomCode}`;
    const roomRef = doc(db, 'rooms', targetRoomCode);

    const unsub = onSnapshot(
      roomRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setSpectatedRoom(null);
          setTargetRoomCode(null);
          setSpectatorStatus('error');
          setSpectatorError(
            'Kode room tidak ditemukan atau room sudah berakhir.'
          );
          return;
        }

        const raw = snapshot.data() as FirestoreRoomSnapshotData;
        setSpectatorError(null);
        setSpectatorStatus('connected');
        setSpectatedRoom({
          code: raw.code,
          hostUid: raw.hostUid,
          hostPlayerId: raw.hostPlayerId,
          phase: raw.phase,
          topic: raw.topic,
          difficulty: raw.difficulty,
          players: raw.players,
          currentPlayerIndex: raw.currentPlayerIndex,
          diceValue: raw.diceValue,
          isRolling: false,
          isMoving: false,
          highlightedTile: raw.highlightedTile,
          explodingBombTile: raw.explodingBombTile,
          bombTiles: raw.bombTiles,
          bonusTiles: raw.bonusTiles,
          boardLinks: raw.boardLinks,
          shiftedLinkIds: raw.shiftedLinkIds,
          activeChallenge: raw.activeChallenge,
          lastMove: raw.lastMove,
          turnLogs: raw.turnLogs,
          turnNotice: raw.turnNotice,
          chatMessages: Array.isArray(raw.chatMessages) ? raw.chatMessages : [],
          winnerId: raw.winnerId,
          stateVersion: raw.stateVersion,
        });
      },
      (error) => {
        setSpectatorStatus('error');
        setSpectatedRoom(null);
        setTargetRoomCode(null);
        setSpectatorError(
          'Gagal terhubung ke room online. Pastikan kode benar dan koneksi stabil.'
        );
        try {
          handleFirestoreError(error, OperationType.GET, roomPath);
        } catch {
          // Structured error logged via handleFirestoreError
        }
      }
    );

    return () => {
      unsub();
    };
  }, [authReady, authUser, targetRoomCode]);

  const startSpectating = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim().toUpperCase();
      if (!code) {
        setSpectatorError('Masukkan kode room terlebih dahulu.');
        return;
      }
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        setSpectatorError('Format kode room tidak valid.');
        return;
      }
      if (!authUser) {
        setSpectatorError(
          'Silakan masuk dengan akun Google terlebih dahulu untuk memantau room.'
        );
        return;
      }
      setSpectatorError(null);
      setTargetRoomCode(code);
    },
    [authUser]
  );

  const stopSpectating = useCallback(() => {
    setTargetRoomCode(null);
    setSpectatedRoom(null);
    setSpectatorError(null);
    setSpectatorStatus('idle');
  }, []);

  return {
    spectatorStatus,
    spectatedRoom,
    spectatorError,
    activeRoomCodes,
    clearSpectatorError: () => setSpectatorError(null),
    startSpectating,
    stopSpectating,
  };
}
