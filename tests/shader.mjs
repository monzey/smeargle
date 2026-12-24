import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseWgslUniformLayout, buildWgslHarnessHtml } from "../dist/shader.js";
import { WebProtoSpecSchema, framesToStates } from "../dist/web.js";
import { generateReport } from "../dist/report.js";

// 1. Alignement WGSL std140/WGSL sur une structure complète (type Milotic aurora.wgsl)
const sampleWgsl = `
struct Uniforms {
  time: f32,
  aspect: f32,
  width: f32,
  height: f32,
  cursor: vec2f,
  pulse: f32,
  padding: f32,
  accent: vec4f,
}
@group(0) @binding(0) var<uniform> scene: Uniforms;
@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(0.0, 0.0, 0.0, 1.0);
}
@fragment fn fragment() -> @location(0) vec4f {
  return scene.accent;
}
`;

const layout = parseWgslUniformLayout(sampleWgsl);
assert.ok(layout, "layout WGSL doit être détecté");
assert.equal(layout.structName, "Uniforms");
assert.equal(layout.byteLength, 48);
assert.deepEqual(
  layout.fields.map((f) => [f.name, f.type, f.offset]),
  [
    ["time", "f32", 0],
    ["aspect", "f32", 4],
    ["width", "f32", 8],
    ["height", "f32", 12],
    ["cursor", "vec2f", 16],
    ["pulse", "f32", 24],
    ["padding", "f32", 28],
    ["accent", "vec4f", 32],
  ]
);

// 2. Schéma WebProtoSpecSchema : mode shader, mode hybride gpu + frames + seek/uniform
const shaderSpec = WebProtoSpecSchema.parse({
  name: "aurora-check",
  shader: "./aurora.wgsl",
  uniforms: { accent: "#38bdf8", cursor: [480, 472] },
  frames: [0, 1, 30],
  states: [
    {
      id: "pulse",
      actions: [{ seek: 1.0 }, { uniform: { name: "pulse", value: 0.35 } }],
    },
  ],
});
assert.equal(shaderSpec.shader, "./aurora.wgsl");
assert.equal(shaderSpec.frames.length, 3);

// Rejette si plusieurs sources sont définies ensemble
assert.equal(
  WebProtoSpecSchema.safeParse({ name: "bad", html: "./a.html", shader: "./a.wgsl" }).success,
  false
);

// 3. framesToStates génère des états seek déterministes
const fStates = framesToStates([0, 0.5, 2]);
assert.deepEqual(
  fStates.map((s) => [s.id, s.actions]),
  [
    ["f01-t0", [{ seek: 0 }]],
    ["f02-t0_5", [{ seek: 0.5 }]],
    ["f03-t2", [{ seek: 2 }]],
  ]
);

// 4. Harnais HTML autonome + lien dans report.html
const html = buildWgslHarnessHtml({
  name: "aurora-check",
  wgsl: sampleWgsl,
  width: 960,
  height: 540,
  uniforms: { accent: "#38bdf8" },
});
assert.match(html, /data-smeargle-shader="wgsl"/);
assert.match(html, /window\.__smeargle =/);
assert.match(html, /getCompilationInfo/);

const tmpRun = fs.mkdtempSync(path.join(os.tmpdir(), "smeargle-shader-test-"));
try {
  const iterDir = path.join(tmpRun, "iter-01");
  fs.mkdirSync(iterDir, { recursive: true });
  fs.writeFileSync(path.join(iterDir, "shader-preview.html"), html, "utf8");
  fs.writeFileSync(path.join(tmpRun, "shader-preview.html"), html, "utf8");
  const reportPath = generateReport(tmpRun);
  const reportHtml = fs.readFileSync(reportPath, "utf8");
  assert.match(reportHtml, /Ouvrir shader-preview\.html/);
  assert.match(reportHtml, /iter-01\/shader-preview\.html/);
} finally {
  fs.rmSync(tmpRun, { recursive: true, force: true });
}

console.log("tests/shader.mjs OK");
