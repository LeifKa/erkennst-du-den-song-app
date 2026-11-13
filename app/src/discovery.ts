import { useEffect, useState } from "react";
import { SERVICE_TYPE } from "./engine/protocol";
import { canDiscover, loadZeroconf } from "./native";

// Lobby browser: lists lobbies advertised via mDNS/Bonjour
// (_erkennstdudensong._tcp) in the local network — by hosting phones and by
// the PC dev server alike. Each lobby is its own service, the code is in TXT.

export interface FoundLobby {
  /** mDNS service name, unique per network. */
  name: string;
  code: string;
  host: string;
  port: number;
}

/**
 * The lobby with this code among the found ones. Codes are unique per host,
 * but two hosts in one WiFi could draw the same one — then the newest
 * announcement wins (the old lobby is most likely a leftover anyway).
 */
export function findLobby(lobbies: FoundLobby[], code: string): FoundLobby | null {
  const wanted = code.trim().toUpperCase();
  return lobbies.filter((l) => l.code === wanted).at(-1) ?? null;
}

export function useLobbyBrowser(enabled: boolean): { lobbies: FoundLobby[]; available: boolean; error: string | null } {
  const [lobbies, setLobbies] = useState<FoundLobby[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !canDiscover) return;
    const Zeroconf = loadZeroconf();
    const zc = new Zeroconf();
    const offResolved = zc.subscribe("resolved", (service) => {
      const host = service.ipv4?.[0] ?? service.addresses?.[0];
      const code = service.txt?.code;
      if (!host || !code) return;
      setLobbies((prev) => [
        ...prev.filter((l) => l.name !== service.name),
        { name: service.name, code: code.toUpperCase(), host, port: service.port },
      ]);
    });
    const offRemove = zc.subscribe("remove", (name) => setLobbies((prev) => prev.filter((l) => l.name !== name)));
    const offError = zc.subscribe("error", (e) => {
      // Resolve timeouts of single services are normal noise; only report real failures.
      if (e.code !== "TIMEOUT") setError("Lobby-Suche fehlgeschlagen");
    });
    zc.scan({ type: SERVICE_TYPE, protocol: "tcp", domain: "local." });
    return () => {
      offResolved();
      offRemove();
      offError();
      zc.stop();
      zc.removeDeviceListeners();
    };
  }, [enabled]);

  return { lobbies, available: canDiscover, error };
}
