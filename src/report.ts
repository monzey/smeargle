import { initMotion, type MotionData } from "./motion.js";
import fs from "node:fs";
import path from "node:path";

interface ReviewIssue {
  target_id: string;
  severity: string;
  issue: string;
  fix: string;
}

interface ReviewData {
  score?: number;
  summary?: string;
  issues?: ReviewIssue[];
}

interface LintData {
  spec?: string;
  preset?: string;
  issues?: Array<{ id: string; severity: string; rule: string; message: string }>;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

export function generateReport(runDir: string): string {
  const absRun = path.resolve(runDir);
  if (!fs.existsSync(absRun)) {
    throw new Error(`Dossier introuvable: ${absRun}`);
  }

  const entries = fs
    .readdirSync(absRun, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^iter-\d+/.test(d.name))
    .map((d) => d.name)
    .sort();

  const runName = path.basename(absRun);
  const briefPath = path.join(absRun, "brief.md");
  const brief = fs.existsSync(briefPath) ? fs.readFileSync(briefPath, "utf8") : "";
  const handoffPath = path.join(absRun, "handoff.md");
  const handoff = fs.existsSync(handoffPath) ? fs.readFileSync(handoffPath, "utf8") : "";
  const hasPrototype = fs.existsSync(path.join(absRun, "prototype.html"));
  const hasShaderPreview = fs.existsSync(path.join(absRun, "shader-preview.html"));

  const cards = entries.map((name) => {
    const dir = path.join(absRun, name);
    const lint = readJson<LintData>(path.join(dir, "lint.json"));
    const review = readJson<ReviewData>(path.join(dir, "review.json"));
    const lintCount = lint?.issues?.length ?? 0;
    const score = review?.score !== undefined ? `${review.score}/10` : "—";

    const issuesHtml =
      review?.issues && review.issues.length > 0
        ? `<ul class="issues">${review.issues
            .map(
              (i) =>
                `<li><span class="sev sev-${esc(i.severity)}">${esc(i.severity)}</span> <code>${esc(
                  i.target_id
                )}</code> — ${esc(i.issue)}</li>`
            )
            .join("")}</ul>`
        : `<p class="muted">Aucune anomalie critique enregistrée.</p>`;

    const isMulti = fs.existsSync(path.join(dir, "sheet.png"));
    const iterShaderPreview = fs.existsSync(path.join(dir, "shader-preview.html"));
    const motion = isMulti && readJson<MotionData>(path.join(dir, "transitions.json"));
    const motionHtml = motion && motion.transitions?.length ? `
      <section class="motion">
        <h3>Aperçu Motion (interactif)</h3>
        <div class="badges">
          <select aria-label="Transition"></select>
          <button>Play</button><button>Reverse</button>
          <select aria-label="Vitesse">
            <option value="1">1x</option><option value="0.5">0.5x</option><option value="0.25">0.25x</option>
          </select>
        </div>
        <svg role="img" aria-label="Animation de la transition"></svg>
        <script type="application/json">${JSON.stringify(motion).replace(/</g, "\\u003c")}</script>
        <script>(${initMotion.toString()})(document.currentScript.parentElement)</script>
      </section>` : "";
    const screenDirs = isMulti && fs.existsSync(path.join(dir, "screens"))
      ? fs
          .readdirSync(path.join(dir, "screens"), { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
      : [];
    const stateFiles = isMulti && fs.existsSync(path.join(dir, "states"))
      ? fs
          .readdirSync(path.join(dir, "states"))
          .filter((f) => f.endsWith(".png"))
          .sort()
      : [];

    const visualsHtml = isMulti
      ? `<figure style="margin-bottom: 12px;">
          <figcaption>Planche contact (sheet.png)</figcaption>
          <a href="${esc(name)}/sheet.png"><img src="${esc(name)}/sheet.png" alt="${esc(name)} sheet" /></a>
        </figure>
        <div class="badges" style="margin-bottom: 10px; flex-wrap: wrap;">
          ${screenDirs
            .map(
              (sid) =>
                `<a class="badge" style="color: var(--accent); text-decoration: none;" href="${esc(name)}/screens/${esc(sid)}/render.png">${esc(sid)} (render)</a>
                 <a class="badge" style="color: var(--muted); text-decoration: none;" href="${esc(name)}/screens/${esc(sid)}/debug.png">${esc(sid)} (debug)</a>`
            )
            .join("")}
          ${stateFiles
            .map((file) => {
              const sid = file.slice(0, -4);
              return `<a class="badge" style="color: var(--accent); text-decoration: none;" href="${esc(name)}/states/${esc(file)}">${esc(sid)}</a>`;
            })
            .join("")}
          ${
            stateFiles.length > 0 && fs.existsSync(path.join(dir, "debug.png"))
              ? `<a class="badge" style="color: var(--muted); text-decoration: none;" href="${esc(name)}/debug.png">debug.png</a>`
              : ""
          }
        </div>`
      : `<div class="images">
          <figure>
            <figcaption>Rendu (render.png)</figcaption>
            <a href="${esc(name)}/render.png"><img src="${esc(name)}/render.png" alt="${esc(name)} render" /></a>
          </figure>
          <figure>
            <figcaption>Debug (debug.png)</figcaption>
            <a href="${esc(name)}/debug.png"><img src="${esc(name)}/debug.png" alt="${esc(name)} debug" /></a>
          </figure>
        </div>`;

    return `
    <section class="iter">
      <div class="iter-head">
        <h2>${esc(name)}</h2>
        <div class="badges">
          ${iterShaderPreview ? `<a class="badge" style="color: var(--accent); text-decoration: none;" href="${esc(name)}/shader-preview.html">Aperçu Shader ↗</a>` : ""}
          <span class="badge">Score : ${esc(score)}</span>
          <span class="badge">Lint : ${lintCount}</span>
        </div>
      </div>
      ${review?.summary ? `<p class="summary">${esc(review.summary)}</p>` : ""}
      ${visualsHtml}
      ${motionHtml}
      ${issuesHtml}
    </section>`;
  });

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>Smeargle Report — ${esc(runName)}</title>
  <style>
    :root { color-scheme: dark; --bg: #0f111a; --panel: #191c28; --border: #2e3347; --text: #eef0f8; --muted: #9aa0b8; --accent: #c9b9ff; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: var(--bg); color: var(--text); font: 14px/1.5 system-ui, sans-serif; }
    header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 20px; border-bottom: 1px solid var(--border); padding-bottom: 12px; }
    h1 { margin: 0; font-size: 20px; color: var(--accent); }
    h2 { margin: 0; font-size: 16px; }
    .iter { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 16px; margin-bottom: 20px; }
    .iter-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .badges { display: flex; gap: 8px; }
    .badge { background: #23273a; border: 1px solid var(--border); padding: 3px 10px; border-radius: 999px; font-size: 12px; }
    .summary { color: var(--muted); margin: 0 0 12px; }
    .images { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    figure { margin: 0; }
    figcaption { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
    img { width: 100%; border-radius: 6px; border: 1px solid var(--border); display: block; }
    .motion .badges { flex-wrap: wrap; }
    .motion button, .motion select { max-width: 100%; padding: 6px 12px; border-radius: 6px; cursor: pointer; }
    .motion button:disabled { cursor: wait; }
    .motion svg { display: block; width: 100%; max-height: 65vh; margin: 12px auto; overflow: hidden; }
    .issues { margin: 8px 0 0; padding-left: 18px; }
    .issues li { margin-bottom: 6px; }
    .sev { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .sev-blocker { background: #4a1d28; color: #ffabb8; }
    .sev-major { background: #3b2d18; color: #f7d497; }
    .sev-minor { background: #1e2d45; color: #9dcaff; }
    .muted { color: var(--muted); }
    details { margin-bottom: 16px; background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 10px 14px; }
    pre { white-space: pre-wrap; color: var(--muted); font-size: 12px; margin: 8px 0 0; }
  </style>
</head>
<body>
  <header>
    <h1>smeargle // ${esc(runName)}</h1>
    <div class="badges">
      ${hasPrototype ? `<a class="badge" style="color: var(--accent); text-decoration: none;" href="prototype.html">Ouvrir prototype.html ↗</a>` : ""}
      ${hasShaderPreview ? `<a class="badge" style="color: var(--accent); text-decoration: none;" href="shader-preview.html">Ouvrir shader-preview.html ↗</a>` : ""}
      ${handoff ? `<a class="badge" style="color: var(--text); text-decoration: none;" href="handoff.md">handoff.md</a>` : ""}
      <span class="badge">${entries.length} itération(s)</span>
    </div>
  </header>
  ${brief ? `<details><summary>Brief</summary><pre>${esc(brief)}</pre></details>` : ""}
  ${handoff ? `<details><summary>Handoff (contrat agent exécuteur)</summary><pre>${esc(handoff)}</pre></details>` : ""}
  ${cards.length > 0 ? cards.join("\n") : `<p class="muted">Aucune itération trouvée dans ${esc(absRun)}.</p>`}
</body>
</html>`;

  const outPath = path.join(absRun, "report.html");
  fs.writeFileSync(outPath, html, "utf8");
  return outPath;
}
