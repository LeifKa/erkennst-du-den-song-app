// Tiny browser client for the game protocol (app/src/engine/protocol.ts):
// JSON over a plain WebSocket, requests carry `rid` and get an `ack` back.
// Shared by host.html and player.html.

// Per tab, so several players can be simulated in one browser.
function clientId() {
  let id = sessionStorage.getItem("clientId");
  if (!id) {
    id = Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem("clientId", id);
  }
  return id;
}

function connectGame({ onOpen, onClose, onMessage }) {
  const ws = new WebSocket(`ws://${location.host}`);
  const pending = new Map();
  let rid = 0;

  ws.onopen = () => onOpen?.();
  ws.onclose = () => onClose?.();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t === "ack") {
      pending.get(msg.rid)?.(msg);
      pending.delete(msg.rid);
    } else onMessage?.(msg);
  };

  return {
    /** Sends a request; resolves with the ack ({ok, data} or {ok:false, error}). */
    request(msg) {
      const id = ++rid;
      ws.send(JSON.stringify({ ...msg, rid: id }));
      return new Promise((resolve) => pending.set(id, resolve));
    },
    send(msg) {
      ws.send(JSON.stringify(msg));
    },
  };
}

function remainingSeconds(round, receivedAt) {
  if (round.answerRemainingMs === null) return null;
  return Math.ceil(Math.max(0, receivedAt + round.answerRemainingMs - Date.now()) / 1000);
}
