export type GameState = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

export type ActiveTab = 'game' | 'bank' | 'rules' | 'stats';

export type QuestionTopic = 'plsv' | 'pangkat' | 'pythagoras';

export type TopicCategory = 'all' | QuestionTopic;

export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';

export type DifficultyFilter = 'all' | DifficultyLevel;

export type PlayerTokenShape = 'circle' | 'triangle' | 'square' | 'diamond';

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
  outcome: 'normal' | 'ladder' | 'snake' | 'shield' | 'bonus' | 'bomb' | 'win';
}

export interface DifficultyRule {
  level: DifficultyFilter;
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

