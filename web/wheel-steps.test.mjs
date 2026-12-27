import test from "node:test";
import assert from "node:assert/strict";
import { wheelSteps } from "./src/lib/wheel-steps.ts";

/** Runs [dy, ms since the one before, inside?] events and returns the steps taken. */
function run(events, step = wheelSteps(), at = 1000) {
  return events.map(([dy, wait = 16, inside = false]) => step({ dy, at: (at += wait), inside })).filter(Boolean);
}
/** A trackpad flick: a quick push, then over a second of fading momentum. */
const flick = (peak, wait = 16) => [
  [2 * Math.sign(peak), wait], ...[0.2, 0.6, 1].map((x) => [peak * x]),
  ...Array.from({ length: 80 }, (_, i) => [Math.round(peak * 0.95 ** (i + 1)) || Math.sign(peak)]),
];

test("one flick is one item, however hard and in either direction", () => {
  for (const peak of [30, 90, 400]) {
    assert.deepEqual(run(flick(peak)), [1]);
    assert.deepEqual(run(flick(-peak)), [-1]);
  }
});

test("a second flick counts while the first is still fading", () => {
  assert.deepEqual(run([...flick(120).slice(0, 45), ...flick(120)]), [1, 1]);
  assert.deepEqual(run([...flick(120), ...flick(-120, 300)]), [1, -1]);
});

test("each slow notch of a mouse wheel is one item, and holding it turning goes on", () => {
  assert.deepEqual(run([[100, 500], [100, 500], [-100, 500]]), [1, 1, -1]);
  assert.deepEqual(run(Array.from({ length: 20 }, () => [100, 50])), [1, 1, 1]);
});

test("resting fingers do nothing", () => {
  assert.deepEqual(run([[1], [1], [-1], [2], [1, 600], [1]]), []);
});

test("a scroll that reaches the end of a poem stops there, and the next one steps", () => {
  const events = flick(120).map(([dy, wait], i) => [dy, wait, i < 20]);
  assert.deepEqual(run(events), []);
  assert.deepEqual(run([...events, ...flick(120, 300)]), [1]);
});
