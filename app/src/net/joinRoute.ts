// How the join button reaches the lobby with the typed code. Pure logic, kept
// out of the screen so it can be tested (server/test/joinRoute.test.ts).

export interface JoinRouteInput {
  code: string;
  /** Address typed by hand; "" while the field is hidden or empty. */
  typedAddress: string;
  /** Lobby from a scanned QR code / link, if any. */
  target: { host: string; port: number; code: string } | null;
  /** Lobby with this code found via mDNS, if any. */
  found: { host: string; port: number } | null;
  /** Is mDNS available (not in Expo Go)? */
  canSearch: boolean;
}

export type JoinRoute = { kind: "address"; address: string } | { kind: "search" } | { kind: "needs-address" };

/**
 * Anything that names an address beats the mDNS search: many routers do not
 * forward multicast, so the search may find nothing although the host is
 * perfectly reachable. A QR code stays valid for a second attempt, e.g. after
 * the team name was missing on the first one.
 */
export function chooseJoinRoute({ code, typedAddress, target, found, canSearch }: JoinRouteInput): JoinRoute {
  const typed = typedAddress.trim();
  if (typed) return { kind: "address", address: typed };
  if (target && target.code === code) return { kind: "address", address: `${target.host}:${target.port}` };
  if (found) return { kind: "address", address: `${found.host}:${found.port}` };
  return canSearch ? { kind: "search" } : { kind: "needs-address" };
}
