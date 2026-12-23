#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { Resvg } from "@resvg/resvg-js";
import { getScreens, SpecSchema } from "./schema.js";
import { computeLayout } from "./layout.js";
import { renderContactSheetSvg, renderSvg, type ContactSheetItem } from "./svg.js";
import { lintLayout, type LintIssue } from "./lint.js";
import { motionScreen, type MotionScreen } from "./motion.js";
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
  const screens = getScreens(spec);
  const absOut = path.resolve(outDir);
  fs.mkdirSync(absOut, { recursive: true });

  const motionPath = path.join(absOut, "transitions.json");
  fs.rmSync(motionPath, { force: true });
  if (spec.canvas) {
    const screen = screens[0];
    const boxes = computeLayout(screen);
    const issues = lintLayout(screen, boxes, false);

    const svg = renderSvg(screen, boxes, baseDir, { debug: false });
    const debugSvg = renderSvg(screen, boxes, baseDir, { debug: true });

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
    return;
  }

  const allIssues: LintIssue[] = [];
  const seenScreenIds = new Set<string>();
  const sheetItems: ContactSheetItem[] = [];

  const motionIds = new Set(spec.transitions?.flatMap(t => [t.from, t.to]));
  const motionScreens: MotionScreen[] = [];
  for (const screen of screens) {
    if (seenScreenIds.has(screen.id)) {
      allIssues.push({
        screen: screen.id,
        id: screen.id,
        severity: "error",
        rule: "duplicate-screen-id",
        message: `L'identifiant d'écran "${screen.id}" est dupliqué.`,
      });
    }
    seenScreenIds.add(screen.id);

    const boxes = computeLayout(screen);
    if (motionIds.has(screen.id)) motionScreens.push(motionScreen(screen, boxes, baseDir));
    const issues = lintLayout(screen, boxes, true);
    allIssues.push(...issues);

    const svg = renderSvg(screen, boxes, baseDir, { debug: false });
    const debugSvg = renderSvg(screen, boxes, baseDir, { debug: true });
    const pngBuffer = renderPng(svg);
    const debugPngBuffer = renderPng(debugSvg);

    const screenOut = path.join(absOut, "screens", screen.id);
    fs.mkdirSync(screenOut, { recursive: true });
    fs.writeFileSync(path.join(screenOut, "render.svg"), svg, "utf8");
    fs.writeFileSync(path.join(screenOut, "debug.svg"), debugSvg, "utf8");
    fs.writeFileSync(path.join(screenOut, "render.png"), pngBuffer);
    fs.writeFileSync(path.join(screenOut, "debug.png"), debugPngBuffer);

    sheetItems.push({
      id: screen.id,
      title: screen.title,
      width: screen.canvas.width,
      height: screen.canvas.height,
      pngBuffer,
    });
  }

  if (motionScreens.length) {
    fs.writeFileSync(motionPath, JSON.stringify({ transitions: spec.transitions, screens: motionScreens }));
  }
  const sheetSvg = renderContactSheetSvg(spec.name, sheetItems);
  fs.writeFileSync(path.join(absOut, "sheet.svg"), sheetSvg, "utf8");
  fs.writeFileSync(path.join(absOut, "sheet.png"), renderPng(sheetSvg));
  fs.writeFileSync(
    path.join(absOut, "lint.json"),
    JSON.stringify(
      { spec: spec.name, preset: spec.preset, screens: screens.map((s) => s.id), issues: allIssues },
      null,
      2
    ),
    "utf8"
  );

  const errors = allIssues.filter((i) => i.severity === "error").length;
  const warnings = allIssues.filter((i) => i.severity === "warning").length;

  console.log(`Rendu multi-écrans terminé (${screens.length} écrans) -> ${absOut}`);
  console.log(`  - sheet.svg / sheet.png`);
  for (const s of screens) {
    console.log(`  - screens/${s.id}/render.png (+ debug.png)`);
  }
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
