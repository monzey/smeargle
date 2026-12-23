#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { Resvg } from "@resvg/resvg-js";
import { SpecSchema } from "./schema.js";
import { computeLayout } from "./layout.js";
import { renderSvg } from "./svg.js";
import { lintLayout } from "./lint.js";
import { generateReport } from "./report.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, "..");
const PRESETS_DIR = path.join(PACKAGE_ROOT, "presets");

function usage(): never {
  console.error(`Usage:
  smeargle render <spec.yaml|json> --out <dir>
  smeargle preset [name]
  smeargle report <run-dir>`);
  process.exit(1);
}

function renderPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "DejaVu Sans",
    },
  });
  return resvg.render().asPng();
}

function cmdRender(args: string[]) {
  const specPath = args[0];
  const outIdx = args.indexOf("--out");
  const outDir = outIdx >= 0 ? args[outIdx + 1] : undefined;
  if (!specPath || !outDir) usage();

  const absSpec = path.resolve(specPath);
  if (!fs.existsSync(absSpec)) {
    console.error(`Fichier introuvable: ${absSpec}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(absSpec, "utf8");
  const parsedRaw = absSpec.endsWith(".json") ? JSON.parse(raw) : YAML.parse(raw);
  const parsed = SpecSchema.safeParse(parsedRaw);

  if (!parsed.success) {
    console.error("Erreur de validation du spec:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".") || "(racine)"}: ${issue.message}`);
    }
    process.exit(2);
  }

  const spec = parsed.data;
  const baseDir = path.dirname(absSpec);
  const boxes = computeLayout(spec);
  const issues = lintLayout(spec, boxes);

  const svg = renderSvg(spec, boxes, baseDir, { debug: false });
  const debugSvg = renderSvg(spec, boxes, baseDir, { debug: true });

  const absOut = path.resolve(outDir);
  fs.mkdirSync(absOut, { recursive: true });

  fs.writeFileSync(path.join(absOut, "render.svg"), svg, "utf8");
  fs.writeFileSync(path.join(absOut, "debug.svg"), debugSvg, "utf8");
  fs.writeFileSync(path.join(absOut, "render.png"), renderPng(svg));
  fs.writeFileSync(path.join(absOut, "debug.png"), renderPng(debugSvg));
  fs.writeFileSync(
    path.join(absOut, "lint.json"),
    JSON.stringify({ spec: spec.name, preset: spec.preset, issues }, null, 2),
    "utf8"
  );

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;

  console.log(`Rendu terminé -> ${absOut}`);
  console.log(`  - render.svg / render.png`);
  console.log(`  - debug.svg  / debug.png`);
  console.log(`  - lint.json  (${errors} erreurs, ${warnings} avertissements)`);
}

function cmdPreset(args: string[]) {
  if (!fs.existsSync(PRESETS_DIR)) {
    console.error(`Dossier presets introuvable: ${PRESETS_DIR}`);
    process.exit(1);
  }
  const available = fs
    .readdirSync(PRESETS_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.slice(0, -3))
    .sort();

  const name = args[0];
  if (!name) {
    console.log(available.join("\n"));
    return;
  }
  if (!available.includes(name)) {
    console.error(`Preset inconnu "${name}". Disponibles: ${available.join(", ")}`);
    process.exit(1);
  }
  console.log(fs.readFileSync(path.join(PRESETS_DIR, `${name}.md`), "utf8"));
}

function cmdReport(args: string[]) {
  const runDir = args[0];
  if (!runDir) usage();
  const outPath = generateReport(runDir);
  console.log(`Rapport généré -> ${outPath}`);
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "render") cmdRender(rest);
  else if (cmd === "preset") cmdPreset(rest);
  else if (cmd === "report") cmdReport(rest);
  else usage();
}

main();
