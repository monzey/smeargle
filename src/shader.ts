import fs from "node:fs";
import path from "node:path";

export type UniformValue = number | string | number[];

export interface WgslUniformField {
  name: string;
  type: "f32" | "u32" | "i32" | "vec2f" | "vec3f" | "vec4f";
  offset: number;
  size: number;
  align: number;
}

export interface WgslUniformLayout {
  structName: string;
  byteLength: number;
  fields: WgslUniformField[];
}

const WGSL_TYPE_INFO: Record<
  WgslUniformField["type"],
  { size: number; align: number }
> = {
  f32: { size: 4, align: 4 },
  u32: { size: 4, align: 4 },
  i32: { size: 4, align: 4 },
  vec2f: { size: 8, align: 8 },
  vec3f: { size: 12, align: 16 },
  vec4f: { size: 16, align: 16 },
};

function normalizeWgslType(raw: string): WgslUniformField["type"] | null {
  const cleaned = raw.replace(/\s+/g, "");
  if (cleaned === "f32") return "f32";
  if (cleaned === "u32") return "u32";
  if (cleaned === "i32") return "i32";
  if (cleaned === "vec2f" || cleaned === "vec2<f32>") return "vec2f";
  if (cleaned === "vec3f" || cleaned === "vec3<f32>") return "vec3f";
  if (cleaned === "vec4f" || cleaned === "vec4<f32>") return "vec4f";
  return null;
}

function alignUp(value: number, align: number): number {
  return Math.ceil(value / align) * align;
}

/**
 * Parse le premier struct utilisé par `var<uniform>` dans un shader WGSL
 * afin de calculer les offsets mémoire exacts selon les règles d'alignement WGSL.
 */
export function parseWgslUniformLayout(wgsl: string): WgslUniformLayout | null {
  const stripped = wgsl
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

  const uniformMatch = stripped.match(/var\s*<\s*uniform\s*>\s*\w+\s*:\s*(\w+)/);
  const structName = uniformMatch ? uniformMatch[1] : "Uniforms";

  const structRe = new RegExp(`struct\\s+${structName}\\s*\\{([^}]*)\\}`, "m");
  const structMatch = stripped.match(structRe);
  if (!structMatch) return null;

  const body = structMatch[1];
  const fields: WgslUniformField[] = [];
  let offset = 0;
  let maxAlign = 4;

  const parts = body
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    // Ignore optional @align/@size/@location attributes
    const noAttr = part.replace(/@\w+(?:\([^)]*\))?\s*/g, "");
    const m = noAttr.match(/^(\w+)\s*:\s*([\w<>]+)$/);
    if (!m) continue;
    const name = m[1];
    const type = normalizeWgslType(m[2]);
    if (!type) continue;

    const info = WGSL_TYPE_INFO[type];
    offset = alignUp(offset, info.align);
    fields.push({ name, type, offset, size: info.size, align: info.align });
    offset += info.size;
    if (info.align > maxAlign) maxAlign = info.align;
  }

  if (fields.length === 0) return null;
  // WebGPU uniform buffer size must be a multiple of 16 bytes (or struct alignment).
  const byteLength = alignUp(Math.max(16, offset), Math.max(16, maxAlign));
  return { structName, byteLength, fields };
}

function fileToDataUri(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase().slice(1);
  const mime =
    ext === "png"
      ? "image/png"
      : ext === "jpg" || ext === "jpeg"
      ? "image/jpeg"
      : ext === "webp"
      ? "image/webp"
      : ext === "svg"
      ? "image/svg+xml"
      : "application/octet-stream";
  const b64 = fs.readFileSync(filePath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

export interface ShaderHarnessOptions {
  name: string;
  wgsl: string;
  width: number;
  height: number;
  vertexEntry?: string;
  fragmentEntry?: string;
  uniforms?: Record<string, UniformValue>;
  backdropPath?: string;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Génère une page HTML autonome exécutant un shader WGSL via WebGPU.
 * - En mode capture (?capture=1) : canvas plein écran sans chrome UI, pilotable par window.__smeargle.
 * - En mode interactif : canvas temps réel + contrôles Play/Pause, vitesse, scrubber et curseur.
 */
export function buildWgslHarnessHtml(options: ShaderHarnessOptions): string {
  const layout = parseWgslUniformLayout(options.wgsl);
  const vertexEntry = options.vertexEntry ?? "vertex";
  const fragmentEntry = options.fragmentEntry ?? "fragment";
  const backdropUri = options.backdropPath ? fileToDataUri(options.backdropPath) : null;

  const configJson = JSON.stringify({
    name: options.name,
    width: options.width,
    height: options.height,
    vertexEntry,
    fragmentEntry,
    layout,
    uniforms: options.uniforms ?? {},
    wgsl: options.wgsl,
  }).replace(/</g, "\\u003c");

  const backdropStyle = backdropUri
    ? `background-image: url("${backdropUri}"); background-size: cover; background-position: center;`
    : `background: #070912;`;

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Smeargle Shader — ${escHtml(options.name)}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; ${backdropStyle} font-family: system-ui, sans-serif; color: #e2e8f0; }
    #stage { position: relative; width: 100vw; height: 100vh; }
    canvas { display: block; width: 100%; height: 100%; }
    #hud {
      position: fixed; left: 16px; bottom: 16px; z-index: 10;
      display: flex; align-items: center; gap: 10px;
      padding: 8px 12px; border-radius: 10px;
      background: rgba(11, 16, 32, 0.82); border: 1px solid rgba(148, 163, 184, 0.25);
      backdrop-filter: blur(10px); font-size: 12px;
    }
    body.capture #hud { display: none; }
    #hud button, #hud select {
      background: rgba(30, 41, 59, 0.9); color: #e2e8f0;
      border: 1px solid rgba(148, 163, 184, 0.3); border-radius: 6px;
      padding: 4px 10px; cursor: pointer; font-size: 12px;
    }
    #hud input[type="range"] { width: 160px; accent-color: #38bdf8; }
    #time-readout { font-family: monospace; min-width: 56px; color: #94a3b8; }
    #err {
      display: none; position: fixed; inset: 16px; z-index: 20;
      background: rgba(30, 10, 18, 0.94); border: 1px solid #f43f5e;
      border-radius: 10px; padding: 16px; overflow: auto;
      font: 13px/1.5 monospace; color: #fecdd3; white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div id="stage" data-smeargle-id="shader-stage">
    <canvas id="canvas" data-smeargle-id="shader-canvas" data-smeargle-shader="wgsl"></canvas>
  </div>
  <div id="hud">
    <button id="btn-play">Pause</button>
    <button id="btn-pulse">Pulse</button>
    <select id="speed" aria-label="Vitesse">
      <option value="1">1x</option>
      <option value="0.5">0.5x</option>
      <option value="0.25">0.25x</option>
    </select>
    <input id="scrubber" type="range" min="0" max="30" step="0.01" value="0" />
    <span id="time-readout">0.00s</span>
  </div>
  <pre id="err"></pre>
  <script id="smeargle-shader-config" type="application/json">${configJson}</script>
  <script>
    window.__smeargleErrors = window.__smeargleErrors || [];
    const cfg = JSON.parse(document.getElementById("smeargle-shader-config").textContent);
    const params = new URLSearchParams(location.search);
    const isCapture = params.has("capture");
    if (isCapture) document.body.classList.add("capture");

    const canvas = document.getElementById("canvas");
    const errBox = document.getElementById("err");
    function reportError(msg) {
      window.__smeargleErrors.push(String(msg));
      console.error("[smeargle-shader]", msg);
      if (!isCapture) {
        errBox.style.display = "block";
        errBox.textContent += msg + "\\n";
      }
    }

    function parseColorToVec4(val) {
      if (Array.isArray(val)) {
        return [val[0] ?? 0, val[1] ?? 0, val[2] ?? 0, val[3] ?? 1];
      }
      if (typeof val === "string") {
        const hex = val.trim().replace(/^#/, "");
        if (hex.length === 6 || hex.length === 8) {
          const r = parseInt(hex.slice(0, 2), 16) / 255;
          const g = parseInt(hex.slice(2, 4), 16) / 255;
          const b = parseInt(hex.slice(4, 6), 16) / 255;
          const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
          return [r, g, b, a];
        }
      }
      return [0.22, 0.74, 0.97, 1.0];
    }

    const state = {
      time: 0,
      playing: !isCapture,
      speed: 1,
      pulse: 0,
      pulseStart: -1,
      cursor: [-1000, -1000],
      custom: Object.assign({}, cfg.uniforms || {}),
    };

    let device = null;
    let context = null;
    let pipeline = null;
    let uniformBuffer = null;
    let bindGroup = null;
    let uniformArray = null;
    let uniformView = null;

    function writeUniforms() {
      if (!cfg.layout || !uniformBuffer || !uniformView) return;
      const w = canvas.width || cfg.width;
      const h = canvas.height || cfg.height;
      const aspect = h > 0 ? w / h : 1;

      for (const f of cfg.layout.fields) {
        let v = state.custom[f.name];
        if (v === undefined) {
          if (f.name === "time" || f.name === "u_time") v = state.time;
          else if (f.name === "aspect" || f.name === "u_aspect") v = aspect;
          else if (f.name === "width" || f.name === "u_width") v = w;
          else if (f.name === "height" || f.name === "u_height") v = h;
          else if (f.name === "resolution" || f.name === "u_resolution") v = [w, h];
          else if (f.name === "cursor" || f.name === "mouse" || f.name === "u_mouse") v = state.cursor;
          else if (f.name === "pulse" || f.name === "progress" || f.name === "u_progress") v = state.pulse;
          else if (f.name === "accent" || f.name === "u_accent") v = "#38bdf8";
          else v = 0;
        } else if (f.name === "time" || f.name === "u_time") {
          v = state.time;
        } else if (f.name === "pulse" || f.name === "progress" || f.name === "u_progress") {
          v = state.pulse;
        }

        if (f.type === "f32") {
          uniformView.setFloat32(f.offset, Number(v) || 0, true);
        } else if (f.type === "u32") {
          uniformView.setUint32(f.offset, Math.max(0, Math.floor(Number(v) || 0)), true);
        } else if (f.type === "i32") {
          uniformView.setInt32(f.offset, Math.floor(Number(v) || 0), true);
        } else if (f.type === "vec2f") {
          const arr = Array.isArray(v) ? v : [Number(v) || 0, 0];
          uniformView.setFloat32(f.offset, Number(arr[0]) || 0, true);
          uniformView.setFloat32(f.offset + 4, Number(arr[1]) || 0, true);
        } else if (f.type === "vec3f") {
          const arr = typeof v === "string" ? parseColorToVec4(v) : (Array.isArray(v) ? v : [Number(v) || 0, 0, 0]);
          uniformView.setFloat32(f.offset, Number(arr[0]) || 0, true);
          uniformView.setFloat32(f.offset + 4, Number(arr[1]) || 0, true);
          uniformView.setFloat32(f.offset + 8, Number(arr[2]) || 0, true);
        } else if (f.type === "vec4f") {
          const arr = parseColorToVec4(v);
          uniformView.setFloat32(f.offset, Number(arr[0]) || 0, true);
          uniformView.setFloat32(f.offset + 4, Number(arr[1]) || 0, true);
          uniformView.setFloat32(f.offset + 8, Number(arr[2]) || 0, true);
          uniformView.setFloat32(f.offset + 12, Number(arr[3]) ?? 1, true);
        }
      }
      device.queue.writeBuffer(uniformBuffer, 0, uniformArray);
    }

    function renderFrame() {
      if (!device || !context || !pipeline) return;
      writeUniforms();
      const encoder = device.createCommandEncoder();
      const view = context.getCurrentTexture().createView();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view,
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: "clear",
          storeOp: "store",
        }],
      });
      pass.setPipeline(pipeline);
      if (bindGroup) pass.setBindGroup(0, bindGroup);
      pass.draw(3, 1, 0, 0);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }

    function presentFrame() {
      return new Promise((resolve) => {
        requestAnimationFrame(() => {
          renderFrame();
          resolve();
        });
      });
    }

    let resolveReady;
    const readyPromise = new Promise((r) => { resolveReady = r; });

    window.__smeargle = {
      ready: readyPromise,
      async seek(t) {
        await readyPromise;
        state.playing = false;
        state.time = Number(t) || 0;
        await presentFrame();
      },
      async setUniform(name, value) {
        await readyPromise;
        if (name === "time" || name === "u_time") state.time = Number(value) || 0;
        else if (name === "pulse" || name === "progress" || name === "u_progress") state.pulse = Number(value) || 0;
        else if (name === "cursor" || name === "mouse" || name === "u_mouse") state.cursor = Array.isArray(value) ? value : [0, 0];
        else state.custom[name] = value;
        await presentFrame();
      },
    };

    async function init() {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width || cfg.width));
      canvas.height = Math.max(1, Math.round(rect.height || cfg.height));

      if (!navigator.gpu) {
        reportError("WebGPU indisponible (navigator.gpu absent).");
        resolveReady();
        return;
      }

      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) {
        reportError("Aucun adaptateur WebGPU disponible.");
        resolveReady();
        return;
      }

      device = await adapter.requestDevice();
      device.addEventListener("uncapturederror", (ev) => {
        reportError("WebGPU uncaptured error: " + (ev.error ? ev.error.message : String(ev)));
      });

      context = canvas.getContext("webgpu");
      if (!context) {
        reportError("Impossible d'obtenir un contexte WebGPU sur le canvas.");
        resolveReady();
        return;
      }

      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device, format, alphaMode: "premultiplied" });

      const module = device.createShaderModule({ code: cfg.wgsl });
      const info = await module.getCompilationInfo();
      let hasError = false;
      for (const m of info.messages) {
        if (m.type === "error") {
          hasError = true;
          reportError("WGSL L" + m.lineNum + ":" + m.linePos + " — " + m.message);
        }
      }
      if (hasError) {
        resolveReady();
        return;
      }

      pipeline = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: cfg.vertexEntry },
        fragment: { module, entryPoint: cfg.fragmentEntry, targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });

      if (cfg.layout) {
        uniformArray = new ArrayBuffer(cfg.layout.byteLength);
        uniformView = new DataView(uniformArray);
        uniformBuffer = device.createBuffer({
          size: cfg.layout.byteLength,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
        bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
        });
      }

      if (typeof state.custom.time === "number") state.time = state.custom.time;
      if (typeof state.custom.pulse === "number") state.pulse = state.custom.pulse;
      if (Array.isArray(state.custom.cursor)) state.cursor = state.custom.cursor;

      await presentFrame();
      resolveReady();

      if (!isCapture) {
        const btnPlay = document.getElementById("btn-play");
        const btnPulse = document.getElementById("btn-pulse");
        const speedSel = document.getElementById("speed");
        const scrubber = document.getElementById("scrubber");
        const readout = document.getElementById("time-readout");

        btnPlay.onclick = () => {
          state.playing = !state.playing;
          btnPlay.textContent = state.playing ? "Pause" : "Play";
        };
        btnPulse.onclick = () => { state.pulseStart = performance.now(); };
        speedSel.onchange = () => { state.speed = Number(speedSel.value) || 1; };
        scrubber.oninput = () => {
          state.playing = false;
          btnPlay.textContent = "Play";
          state.time = Number(scrubber.value) || 0;
          readout.textContent = state.time.toFixed(2) + "s";
          renderFrame();
        };
        canvas.addEventListener("pointermove", (e) => {
          const r = canvas.getBoundingClientRect();
          state.cursor = [e.clientX - r.left, e.clientY - r.top];
          if (!state.playing) renderFrame();
        });
        canvas.addEventListener("pointerleave", () => {
          state.cursor = [-1000, -1000];
          if (!state.playing) renderFrame();
        });
        canvas.addEventListener("pointerdown", () => {
          state.pulseStart = performance.now();
        });

        let last = performance.now();
        function loop(now) {
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          if (state.playing) {
            state.time += dt * state.speed;
            scrubber.value = String(state.time % 30);
          }
          if (state.pulseStart >= 0) {
            const p = (now - state.pulseStart) / 300;
            if (p >= 1) { state.pulse = 0; state.pulseStart = -1; }
            else state.pulse = p;
          }
          readout.textContent = state.time.toFixed(2) + "s";
          renderFrame();
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      }
    }

    init().catch((err) => {
      reportError(err && err.stack ? err.stack : String(err));
      resolveReady();
    });
  </script>
</body>
</html>`;
}
