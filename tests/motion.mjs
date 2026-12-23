import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { SpecSchema } from "../dist/schema.js";

const canvas = { width: 10, height: 10, children: [] };
const screens = ["a", "b"].map(id => ({ id, canvas }));
const transition = { id: "move", from: "a", to: "b" };
const spec = { name: "test", screens, transitions: [transition] };
assert.deepEqual(SpecSchema.parse(spec).transitions[0], {
  ...transition, duration: 240, easing: "ease-out", interruptible: true,
});
for (const key of ["from", "to"]) {
  assert.equal(SpecSchema.safeParse({ ...spec, transitions: [{ ...transition, [key]: "missing" }] }).success, false);
}
assert.equal(SpecSchema.safeParse({ ...spec, screens: undefined, canvas }).success, false);

const report = readFileSync(process.argv[2] + "/report.html", "utf8");
assert.match(report, /sheet\.png/);
assert.match(report, /Aperçu Motion \(interactif\)/);
const [, json, script] = report.match(/<script type="application\/json">(.*?)<\/script>\s*<script>(.*?)<\/script>/s);
const data = JSON.parse(json);
assert.equal(data.transitions.length, 2);

// Exercise the actual embedded script with a deterministic animation clock.
const choice = { selectedIndex: 0, add() {} };
const speed = { value: "0.5" };
const play = {}, reverse = {};
const element = () => ({ style: {}, setAttribute(key, value) { this[key] = value; } });
const images = [];
const stage = { ...element(), append(image) { images.push(image); }, replaceChildren() { images.length = 0; } };
const root = {
  querySelector: tag => tag === "svg" ? stage : { textContent: json },
  querySelectorAll: tag => tag === "select" ? [choice, speed] : [play, reverse],
};
let tick;
runInNewContext(script, {
  document: { currentScript: { parentElement: root }, createElementNS: element },
  Option: class {}, performance: { now: () => 0 },
  requestAnimationFrame(callback) { tick = callback; },
  cancelAnimationFrame() {},
});
const snapshot = () => images.map(i => [i.transform, i.style.opacity]);
const initial = snapshot();
play.onclick();
tick(100);
const midway = snapshot();
assert.notDeepEqual(midway, initial);
reverse.onclick();
assert.deepEqual(snapshot(), midway);
tick(200);
assert.deepEqual(snapshot(), initial);
choice.selectedIndex = 1;
choice.onchange();
play.onclick();
tick(240);
assert.equal(reverse.disabled, true);
tick(480);
assert.equal(reverse.disabled, false);
