import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_MS, MIN_MS, STABLE_MS, nextReconnect } from "../public/lib/backoff.js";

const top = () => 1; // the top of the jitter range: the wait is the whole backoff
const closes = (n, openFor, random = top) => {
  let backoff = MIN_MS;
  const waits = [];
  for (let i = 0; i < n; i++) {
    const r = nextReconnect(backoff, openFor, random);
    waits.push(r.wait);
    backoff = r.backoff;
  }
  return { waits, backoff };
};

test("the delays grow up to the 30 s cap when the socket never opens", () => {
  assert.equal(MIN_MS, 1000);
  assert.equal(MAX_MS, 30_000);
  assert.deepEqual(closes(8, 0).waits, [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]);
});

test("a socket closed 1 s after opening does not reset the delay", () => {
  assert.deepEqual(closes(6, 1000).waits, [1000, 2000, 4000, 8000, 16_000, 30_000]);
  const r = nextReconnect(16_000, 1000, top);
  assert.equal(r.wait, 16_000);
  assert.equal(r.backoff, 30_000);
});

test("a socket that stayed open long enough resets the delay", () => {
  assert.equal(STABLE_MS, 30_000);
  const r = nextReconnect(30_000, STABLE_MS, top);
  assert.equal(r.wait, MIN_MS);
  assert.equal(r.backoff, 2000);
  assert.equal(nextReconnect(30_000, 5 * 60_000, top).wait, MIN_MS);
  assert.equal(nextReconnect(30_000, STABLE_MS - 1, top).wait, 30_000, "just short of it does not");
});

test("jitter: the wait lies between half and all of the backoff, and two random values give two waits", () => {
  const a = nextReconnect(8000, 0, () => 0);
  const b = nextReconnect(8000, 0, () => 0.5);
  const c = nextReconnect(8000, 0, () => 0.999);
  assert.equal(a.wait, 4000);
  assert.equal(b.wait, 6000);
  assert.notEqual(a.wait, b.wait);
  assert.ok(c.wait > b.wait && c.wait <= 8000);
  // the jitter changes only the wait, never how the backoff grows
  assert.equal(a.backoff, 16_000);
  assert.equal(b.backoff, 16_000);
});

test("bad input still gives a wait inside the range", () => {
  for (const backoff of [NaN, -5, 0, Infinity, undefined]) {
    const r = nextReconnect(backoff, NaN, () => 0.5);
    assert.ok(r.wait >= MIN_MS / 2 && r.wait <= MAX_MS, `${backoff}: ${r.wait}`);
    assert.ok(r.backoff >= MIN_MS && r.backoff <= MAX_MS, `${backoff}: ${r.backoff}`);
  }
  const r = nextReconnect(4000, 0, () => 7);
  assert.ok(r.wait <= 4000, "a random value past 1 is clamped");
});

test("the page reconnects only through nextReconnect, timed from when the socket opened", () => {
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(app, /import \{ nextReconnect \} from "\/lib\/backoff\.js";/);
  const calls = app.match(/setTimeout\(connect[^)]*\)/g) || [];
  assert.equal(calls.length, 1, "one reconnect");
  assert.match(app, /const next = nextReconnect\(backoff, opened \? Date\.now\(\) - opened : 0, Math\.random\);\s*backoff = next\.backoff;\s*setTimeout\(connect, next\.wait\);/);
  assert.doesNotMatch(app, /onopen = \(\) => \{[^}]*backoff = /, "opening the socket does not reset the backoff");
});
