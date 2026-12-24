// When the page reconnects its WebSocket (pure, tested in test/backoff.test.mjs).
// The backoff doubles on each close up to MAX_MS, and goes back to MIN_MS only when the socket that
// closed had stayed open for STABLE_MS: a Hub that accepts the upgrade and then drops it (a deploy, a
// restart) must not keep every page reconnecting each second. The wait is a random point between half
// and all of the backoff, so pages that lost their sockets together don't all come back together.
export const MIN_MS = 1000;
export const MAX_MS = 30_000;
export const STABLE_MS = 30_000;

// backoff: the current backoff in ms (MIN_MS at first); openFor: how long the socket that closed was
// open, in ms (0 if it never opened); random: a source of numbers in [0, 1), such as Math.random.
// Returns { wait, backoff }: how long to wait before connecting again, and the backoff for the close after.
export function nextReconnect(backoff, openFor, random) {
  let base = Number.isFinite(backoff) ? Math.min(Math.max(backoff, MIN_MS), MAX_MS) : MIN_MS;
  if (openFor >= STABLE_MS) base = MIN_MS;
  const r = Number(random());
  const j = Number.isFinite(r) ? Math.min(Math.max(r, 0), 1) : 1;
  return { wait: Math.round(base / 2 + (j * base) / 2), backoff: Math.min(base * 2, MAX_MS) };
}
