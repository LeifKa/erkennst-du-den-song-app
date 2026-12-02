import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseJoinRoute, type JoinRouteInput } from "../../app/src/net/joinRoute";

const base: JoinRouteInput = { code: "ABCD", typedAddress: "", target: null, found: null, canSearch: true };
const target = { host: "192.168.0.5", port: 3000, code: "ABCD" };

describe("chooseJoinRoute", () => {
  it("uses the scanned address even if mDNS finds nothing", () => {
    assert.deepEqual(chooseJoinRoute({ ...base, target }), { kind: "address", address: "192.168.0.5:3000" });
  });

  it("ignores the scanned address once another code is typed", () => {
    assert.deepEqual(chooseJoinRoute({ ...base, code: "WXYZ", target }), { kind: "search" });
  });

  it("prefers a typed address, then the QR code, then mDNS", () => {
    const found = { host: "192.168.0.9", port: 4000 };
    const address = (input: Partial<JoinRouteInput>) => {
      const route = chooseJoinRoute({ ...base, ...input });
      return route.kind === "address" ? route.address : route.kind;
    };
    assert.equal(address({ typedAddress: " 10.0.0.1 ", target, found }), "10.0.0.1");
    assert.equal(address({ target, found }), "192.168.0.5:3000");
    assert.equal(address({ found }), "192.168.0.9:4000");
  });

  it("searches without any address, or asks for one where search is unavailable", () => {
    assert.deepEqual(chooseJoinRoute(base), { kind: "search" });
    assert.deepEqual(chooseJoinRoute({ ...base, canSearch: false }), { kind: "needs-address" });
  });
});
