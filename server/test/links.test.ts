import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BUZZER_PAGE_HTML } from "../../app/src/net/buzzerPage";
import { buildJoinLink, buildWebJoinLink, parseJoinLink } from "../../app/src/net/links";

describe("join links", () => {
  const target = { host: "192.168.0.5", port: 3000, code: "ABCD" };

  it("round-trips the web link (QR code) and the app link", () => {
    assert.equal(buildWebJoinLink(target), "http://192.168.0.5:3000/join?code=ABCD");
    assert.deepEqual(parseJoinLink(buildWebJoinLink(target)), target);
    assert.deepEqual(parseJoinLink(buildJoinLink(target)), target);
  });

  it("accepts variants and the old lobby:// form", () => {
    assert.deepEqual(parseJoinLink("http://10.0.0.2:4000/join/?code=wxyz&x=1"), { host: "10.0.0.2", port: 4000, code: "WXYZ" });
    assert.deepEqual(parseJoinLink("http://10.0.0.2/join?code=WXYZ"), { host: "10.0.0.2", port: 80, code: "WXYZ" });
    assert.deepEqual(parseJoinLink("lobby://10.0.0.2:3000/ABCD"), { host: "10.0.0.2", port: 3000, code: "ABCD" });
  });

  it("rejects links that are not lobby links", () => {
    assert.equal(parseJoinLink("https://example.com/"), null);
    assert.equal(parseJoinLink("http://10.0.0.2:3000/join"), null);
    assert.equal(parseJoinLink("http://10.0.0.2:3000/other?code=ABCD"), null);
  });
});

describe("browser buzzer page", () => {
  it("is a complete page whose script parses", () => {
    assert.match(BUZZER_PAGE_HTML, /^<!doctype html>/);
    const script = BUZZER_PAGE_HTML.match(/<script>([\s\S]*)<\/script>/)?.[1];
    assert.ok(script);
    assert.doesNotThrow(() => new Function(script)); // syntax check only, not executed
    assert.match(script, /"palette":\[\["#2F6BFF"/); // config was injected
  });
});
