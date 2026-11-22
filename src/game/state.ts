import type { Cell, GameMode, Participant, PcId, Phase, Turn } from "./types";

export type HistEventType = "place" | "select" | "quake" | "taniwha";

export interface HistEvent {
  readonly curPlayer: Turn;
  readonly eventType: HistEventType;
  readonly turnId: number;
  readonly returnedPiece?: PcId;
}

export function getHistoryTarget(idx: number, length: number, direction: -1 | 1): number {
  return Math.min(length, Math.max(0, idx + direction));
}

export type StepAI = "select-open" | "place" | "select" | null;

export interface GameState {
  readonly activeTurn: Turn;
  readonly nxtPieceAI: PcId | null;
  readonly stepAI: StepAI;
  readonly board: readonly Cell[];
  readonly pendingPiece: PcId | null;
  readonly phase: Phase;
  readonly remaining: readonly PcId[];
  readonly turnId: number;
  readonly winner: Turn | "draw" | null;
}

export function toggleTurn(turn: Turn): Turn {
  return turn === "player1" ? "player2" : "player1";
}

export function getTurnPlayer(mode: GameMode, turn: Turn): Participant {
  if (mode === "human-human") return "human";
  if (mode === "ai-ai") return "ai";
  return turn === "player1" ? "human" : "ai";
}
