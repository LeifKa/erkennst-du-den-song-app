// Shared event payload types for client <-> server Socket.IO traffic.
// Will grow as Phase 1 lobby/buzzer logic lands. For now: just the
// minimal shape used by the browser test client.

export interface JoinPayload {
  name: string;
}

export interface BuzzPayload {
  name: string;
}

export interface BuzzAcceptedEvent {
  name: string;
  socketId: string;
  serverTimeMs: number;
}
