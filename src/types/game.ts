export type GameState = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

export type ActiveTab = 'game' | 'treasure' | 'bank' | 'rules' | 'stats';

export type QuestionTopic = 'plsv' | 'pangkat' | 'pythagoras';

export type TopicCategory = 'all' | QuestionTopic;

export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';

export type DifficultyFilter = 'all' | DifficultyLevel;

export type PlayerTokenShape =
  | 'circle'
  | 'triangle'
  | 'square'
  | 'diamond'
  | 'star'
  | 'hexagon';

export interface TopicStat {
  correct: number;
  total: number;
}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  shape: PlayerTokenShape;
  colorHex: string;
  position: number; // 1 to 100
  score: number;
  correctCount: number;
  wrongCount: number;
  laddersClimbed: number;
  snakesDodged: number;
  snakesBitten: number;
  bombsHit: number;
  treasuresHit: number;
  topicStats: Record<QuestionTopic, TopicStat>;
  difficultyStats: Record<DifficultyLevel, TopicStat>;
}

export interface BoardLink {
  id: string;
  type: 'ladder' | 'snake';
  from: number;
  to: number;
  label: string;
}

export interface PLSVQuestion {
  id: string;
  category: QuestionTopic;
  difficulty: DifficultyLevel;
  prompt: string;
  equation?: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
  steps: string[];
}

export interface ChallengeContext {
  reason: 'ladder' | 'bonus';
  link?: BoardLink;
  tile: number;
  question: PLSVQuestion;
}

export interface TurnLogEntry {
  id: string;
  playerName: string;
  playerColor: string;
  playerShape: PlayerTokenShape;
  message: string;
  outcome: 'normal' | 'turn' | 'ladder' | 'snake' | 'shield' | 'bonus' | 'bomb' | 'win';
}

export interface DifficultyRule {
  level: DifficultyLevel;
  label: string;
  correctPoints: number;
  wrongStepsBack: number;
  wrongPoints: number;
  timeLimitSeconds: number | null;
  timeLimitLabel: string;
  bombCount: number;
  questionTileCount: number;
  movingSnakes: number;
  movingLadders: number;
  summary: string;
}

export interface RoomPlayer extends Player {
  uid?: string;
  connected: boolean;
  isHost: boolean;
  lastSeenMs?: number;
}

export interface ActiveRoomChallenge extends ChallengeContext {
  playerId: string;
  playerName: string;
  startedAt: number;
  submittedIndex: number | null;
  timedOut: boolean;
  isCorrect: boolean | null;
  revealedCorrectIndex: 0 | 1 | 2 | 3 | null;
}

export interface RoomLastMove {
  id: string;
  playerId: string;
  playerIndex: number;
  roll: number;
  fromTile: number;
  path: number[];
  landedTile: number;
  outcomeType: 'normal' | 'bomb' | 'snake' | 'ladder' | 'bonus' | 'win';
  finalTile: number;
  createdAtMs: number;
}

export interface TurnNoticeState {
  id: string;
  playerId: string;
  playerName: string;
  playerShape: PlayerTokenShape;
  playerColor: string;
  isBot?: boolean;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderUid?: string;
  senderName: string;
  senderColor: string;
  senderShape: PlayerTokenShape;
  text: string;
  createdAtMs: number;
}

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'GAME_OVER';

export interface RoomPublicState {
  code: string;
  hostUid?: string;
  hostPlayerId: string;
  phase: RoomPhase;
  topic: TopicCategory;
  difficulty: DifficultyLevel;
  players: RoomPlayer[];
  currentPlayerIndex: number;
  diceValue: number;
  isRolling: boolean;
  isMoving: boolean;
  highlightedTile: number | null;
  explodingBombTile: number | null;
  bombTiles: number[];
  bonusTiles: number[];
  boardLinks: BoardLink[];
  shiftedLinkIds: string[];
  activeChallenge: ActiveRoomChallenge | null;
  lastMove?: RoomLastMove | null;
  turnLogs: TurnLogEntry[];
  turnNotice: TurnNoticeState | null;
  chatMessages?: RoomChatMessage[];
  winnerId: string | null;
  stateVersion: number;
}
