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
import { listIcons } from "./icons.js";
import { motionScreen, type MotionScreen } from "./motion.js";
import { generateReport } from "./report.js";
import {
  captureWebPrototype,
  statesToContactSheetItems,
  WebProtoSpecSchema,
} from "./web.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, "..");
const PRESETS_DIR = path.join(PACKAGE_ROOT, "presets");

function usage(): never {
  console.error(`Usage:
  smeargle render <spec.yaml|json> --out <dir>
  smeargle capture <prototype.html|url|proto.yaml|json> --out <dir> [--width 1440] [--height 900] [--inline]
  smeargle icons [query]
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

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

async function cmdCapture(args: string[]) {
  const inputPath = args[0];
  const outDir = getFlagValue(args, "--out");
  if (!inputPath || !outDir) usage();

  const isUrl = /^https?:\/\//i.test(inputPath);
  const absInput = isUrl ? inputPath : path.resolve(inputPath);
  if (!isUrl && !fs.existsSync(absInput)) {
    console.error(`Fichier introuvable: ${absInput}`);
    process.exit(1);
  }

  const widthArg = getFlagValue(args, "--width");
  const heightArg = getFlagValue(args, "--height");
  const cliWidth = widthArg ? Number.parseInt(widthArg, 10) : 1440;
  const cliHeight = heightArg ? Number.parseInt(heightArg, 10) : 900;

  let name: string;
  let htmlPath: string | undefined;
  let targetUrl: string | undefined;
  let defaultViewport = { width: cliWidth, height: cliHeight };
  let states: Array<{
    id: string;
    title?: string;
    viewport?: { width: number; height: number };
    actions?: any[];
    expect?: any;
  }>;

  if (isUrl) {
    name = new URL(inputPath).hostname || "live-capture";
    targetUrl = inputPath;
    states = [{ id: "default", title: "Capture live" }];
  } else if (absInput.endsWith(".html") || absInput.endsWith(".htm")) {
    name = path.basename(absInput, path.extname(absInput));
    htmlPath = absInput;
    states = [{ id: "default", title: "Vue initiale" }];
  } else {
    const raw = fs.readFileSync(absInput, "utf8");
    const parsedRaw = absInput.endsWith(".json") ? JSON.parse(raw) : YAML.parse(raw);
    const parsed = WebProtoSpecSchema.safeParse(parsedRaw);
    if (!parsed.success) {
      console.error("Erreur de validation du spec web:");
      for (const issue of parsed.error.issues) {
        console.error(`  - ${issue.path.join(".") || "(racine)"}: ${issue.message}`);
      }
      process.exit(2);
    }
    const spec = parsed.data;
    name = spec.name;
    htmlPath = spec.html ? path.resolve(path.dirname(absInput), spec.html) : undefined;
    targetUrl = spec.url;
    if (spec.viewport) defaultViewport = spec.viewport;
    states = spec.states ?? [{ id: "default", title: "Vue initiale" }];
  }

  const absOut = path.resolve(outDir);
  fs.mkdirSync(absOut, { recursive: true });
  const inlineIcons = args.includes("--inline");

  const result = await captureWebPrototype({
    name,
    htmlPath,
    url: targetUrl,
    inlineIcons,
    defaultViewport,
    states,
  });

  fs.writeFileSync(path.join(absOut, "render.png"), result.states[0].pngBuffer);
  fs.writeFileSync(path.join(absOut, "debug.png"), result.debugPngBuffer);

  if (result.states.length > 1) {
    const statesDir = path.join(absOut, "states");
    fs.mkdirSync(statesDir, { recursive: true });
    for (const st of result.states) {
      fs.writeFileSync(path.join(statesDir, `${st.id}.png`), st.pngBuffer);
    }
    const sheetSvg = renderContactSheetSvg(
      result.name,
      statesToContactSheetItems(result.states)
    );
    fs.writeFileSync(path.join(absOut, "sheet.svg"), sheetSvg, "utf8");
    fs.writeFileSync(path.join(absOut, "sheet.png"), renderPng(sheetSvg));
  }

  fs.writeFileSync(
    path.join(absOut, "lint.json"),
    JSON.stringify(
      {
        mode: "web-prototype",
        spec: result.name,
        target: targetUrl ? result.target : path.relative(absOut, result.target),
        states: result.states.map((s) => s.id),
        issues: result.issues,
      },
      null,
      2
    ),
    "utf8"
  );

  const errors = result.issues.filter((i) => i.severity === "error").length;
  const warnings = result.issues.filter((i) => i.severity === "warning").length;

  console.log(`Capture web terminée (${result.states.length} état(s)) -> ${absOut}`);
  console.log(`  - render.png / debug.png`);
  if (result.states.length > 1) {
    console.log(`  - sheet.svg / sheet.png`);
    for (const s of result.states) {
      console.log(`  - states/${s.id}.png`);
    }
  }
  console.log(`  - lint.json  (${errors} erreurs, ${warnings} avertissements)`);
}

function cmdIcons(args: string[]) {
  const query = args[0];
  const matches = listIcons(query);
  if (matches.length === 0) {
    console.error(`Aucune icône Lucide trouvée pour "${query}".`);
    process.exit(1);
  }
  const limit = query ? 80 : 40;
  console.log(matches.slice(0, limit).join("\n"));
  if (matches.length > limit) {
    console.error(`... (${matches.length} icônes au total — affine avec: smeargle icons <mot-clé>)`);
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "render") cmdRender(rest);
  else if (cmd === "capture") await cmdCapture(rest);
  else if (cmd === "icons") cmdIcons(rest);
  else if (cmd === "preset") cmdPreset(rest);
  else if (cmd === "report") cmdReport(rest);
  else usage();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
