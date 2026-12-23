import fs from "node:fs";
import path from "node:path";
import type { LayoutBox } from "./layout.js";
import { renderIconSvg } from "./icons.js";
import { resolveColor, type ResolvedScreen } from "./schema.js";

function esc(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fileToDataUri(filePath: string, baseDir: string): string | null {
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(baseDir, filePath);
  if (!fs.existsSync(resolved)) return null;
  const ext = path.extname(resolved).toLowerCase().slice(1);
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
  const b64 = fs.readFileSync(resolved).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function renderNodeSvg(box: LayoutBox, screen: ResolvedScreen, baseDir: string): string {
  const { node, x, y, w, h } = box;
  const parts: string[] = [];
  const opacityAttr = node.opacity !== undefined ? ` opacity="${node.opacity}"` : "";

  parts.push(`<g id="${esc(box.id)}"${opacityAttr}>`);

  const bg = resolveColor(node.bg, screen.tokens);
  const borderColor = resolveColor(node.border?.color, screen.tokens);
  const borderWidth = node.border ? node.border.width ?? 1 : 0;
  const radius = node.radius ? Math.min(node.radius, w / 2, h / 2) : 0;
  const filterAttr = node.shadow ? ` filter="url(#smeargle-shadow)"` : "";

  if (bg || borderColor) {
    const fill = bg ?? "none";
    const stroke = borderColor ? ` stroke="${esc(borderColor)}" stroke-width="${borderWidth}"` : "";
    const rx = radius ? ` rx="${radius}" ry="${radius}"` : "";
    parts.push(
      `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${esc(fill)}"${stroke}${rx}${filterAttr} />`
    );
  }

  if (node.type === "text") {
    const fontSize = node.size ?? 14;
    const lineHeight = Math.ceil(fontSize * 1.35);
    const fontFamily = node.font === "mono" ? screen.tokens.monoFont : screen.tokens.font;
    const fontWeight =
      node.weight === "bold" ? "700" : node.weight === "medium" ? "500" : "400";
    const color = resolveColor(node.color, screen.tokens) ?? "#e2e8f0";
    const textAlign = node.textAlign ?? "left";
    const anchor = textAlign === "center" ? "middle" : textAlign === "right" ? "end" : "start";
    const tx = textAlign === "center" ? x + w / 2 : textAlign === "right" ? x + w : x;
    const lines = box.wrappedLines ?? [node.content];

    parts.push(
      `  <text x="${tx}" y="${y + fontSize}" fill="${esc(color)}" font-family="${esc(fontFamily)}, sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" text-anchor="${anchor}">`
    );
    lines.forEach((line, idx) => {
      const dy = idx === 0 ? 0 : lineHeight;
      parts.push(`    <tspan x="${tx}" dy="${dy}">${esc(line)}</tspan>`);
    });
    parts.push(`  </text>`);
  } else if (node.type === "image") {
    const uri = node.src ? fileToDataUri(node.src, baseDir) : null;
    if (uri) {
      const par = node.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice";
      parts.push(
        `  <image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${par}" />`
      );
    } else {
      parts.push(
        `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1e293b" stroke="#475569" stroke-dasharray="6 4" rx="${radius}" />`
      );
      parts.push(
        `  <line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" stroke="#334155" stroke-width="1" />`
      );
      parts.push(
        `  <line x1="${x + w}" y1="${y}" x2="${x}" y2="${y + h}" stroke="#334155" stroke-width="1" />`
      );
      const label = node.label ?? node.src ?? "image";
      parts.push(
        `  <text x="${x + w / 2}" y="${y + h / 2 + 4}" fill="#94a3b8" font-family="${esc(screen.tokens.monoFont)}, monospace" font-size="12" text-anchor="middle">${esc(label)}</text>`
      );
    }
  } else if (node.type === "rawSvg") {
    parts.push(`  <g transform="translate(${x}, ${y})">${node.svg}</g>`);
  } else if (node.type === "icon") {
    const size = node.size ?? Math.min(w, h) ?? 16;
    const color = resolveColor(node.color, screen.tokens) ?? "#e2e8f0";
    const ix = x + (w - size) / 2;
    const iy = y + (h - size) / 2;
    const svg = renderIconSvg(node.name, {
      size,
      color,
      strokeWidth: node.strokeWidth ?? 1.75,
      x: ix,
      y: iy,
    });
    if (svg) {
      parts.push(`  ${svg}`);
    } else {
      parts.push(
        `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#f43f5e" stroke-dasharray="3 2" rx="3" />`
      );
    }
  }

  for (const child of box.children) {
    parts.push(renderNodeSvg(child, screen, baseDir));
  }

  parts.push(`</g>`);
  return parts.join("\n");
}

function renderDebugBoxes(boxes: LayoutBox[]): string {
  const parts: string[] = [];
  const walk = (box: LayoutBox) => {
    const { id, x, y, w, h, node } = box;
    const stroke = node.type === "text" ? "#f59e0b" : "#ec4899";
    parts.push(
      `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="1" stroke-dasharray="4 2" opacity="0.85" />`
    );
    const labelW = Math.min(220, id.length * 6.5 + 10);
    parts.push(
      `  <rect x="${x}" y="${Math.max(0, y - 14)}" width="${labelW}" height="14" fill="${stroke}" opacity="0.88" rx="2" />`
    );
    parts.push(
      `  <text x="${x + 4}" y="${Math.max(10, y - 3)}" fill="#ffffff" font-family="monospace" font-size="10">${esc(id)}</text>`
    );
    for (const c of box.children) walk(c);
  };
  for (const b of boxes) walk(b);
  return parts.join("\n");
}

function renderDebugGrid(width: number, height: number, step = 64): string {
  const lines: string[] = [];
  for (let x = 0; x <= width; x += step) {
    lines.push(
      `  <line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="#38bdf8" stroke-width="0.5" opacity="0.22" />`
    );
    if (x > 0 && x % (step * 2) === 0) {
      lines.push(
        `  <text x="${x + 2}" y="12" fill="#38bdf8" font-family="monospace" font-size="10" opacity="0.7">${x}</text>`
      );
    }
  }
  for (let y = 0; y <= height; y += step) {
    lines.push(
      `  <line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#38bdf8" stroke-width="0.5" opacity="0.22" />`
    );
    if (y > 0 && y % (step * 2) === 0) {
      lines.push(
        `  <text x="4" y="${y - 2}" fill="#38bdf8" font-family="monospace" font-size="10" opacity="0.7">${y}</text>`
      );
    }
  }
  return lines.join("\n");
}

export function renderSvg(
  screen: ResolvedScreen,
  boxes: LayoutBox[],
  baseDir: string,
  options: { debug?: boolean; transparent?: boolean } = {}
): string {
  const { width, height } = screen.canvas;
  const bg = resolveColor(screen.canvas.bg, screen.tokens) ?? "#0f172a";
  const backdropUri = !options.transparent && screen.canvas.backdrop ? fileToDataUri(screen.canvas.backdrop, baseDir) : null;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <defs>`,
    `    <filter id="smeargle-shadow" x="-10%" y="-10%" width="120%" height="130%">`,
    `      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.35" />`,
    `    </filter>`,
    `  </defs>`,
  ];
  if (!options.transparent) {
    lines.push(`  <rect width="${width}" height="${height}" fill="${esc(bg)}" />`);
  }

  if (backdropUri) {
    lines.push(
      `  <image href="${backdropUri}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" />`
    );
  }

  for (const box of boxes) {
    lines.push(renderNodeSvg(box, screen, baseDir));
  }

  if (options.debug) {
    lines.push(`  <g id="__smeargle_debug">`);
    lines.push(renderDebugGrid(width, height));
    lines.push(renderDebugBoxes(boxes));
    lines.push(`  </g>`);
  }

  lines.push(`</svg>`);
  return lines.join("\n");
}

export interface ContactSheetItem {
  id: string;
  title: string;
  width: number;
  height: number;
  pngBuffer: Buffer;
}

export function renderContactSheetSvg(
  specName: string,
  items: ContactSheetItem[]
): string {
  const cols = items.length === 3 ? 3 : Math.min(2, Math.max(1, items.length));
  const pad = 32;
  const gap = 28;
  const headerH = 44;
  const labelH = 28;
  const cellW = cols === 3 ? 560 : 760;

  const rows: ContactSheetItem[][] = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }

  const rowHeights = rows.map((row) =>
    row.reduce((maxH, item) => {
      const scaledH = Math.round((item.height / item.width) * cellW);
      return Math.max(maxH, scaledH);
    }, 0)
  );

  const totalW = pad * 2 + cols * cellW + (cols - 1) * gap;
  const totalH =
    pad * 2 +
    headerH +
    rowHeights.reduce((sum, h) => sum + labelH + h, 0) +
    Math.max(0, rows.length - 1) * gap;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">`,
    `  <rect width="${totalW}" height="${totalH}" fill="#0a0c14" />`,
    `  <text x="${pad}" y="${pad + 22}" fill="#c9b9ff" font-family="DejaVu Sans, sans-serif" font-size="20" font-weight="700">${esc(specName)}</text>`,
    `  <text x="${totalW - pad}" y="${pad + 22}" fill="#94a3b8" font-family="FiraCode Nerd Font, monospace" font-size="13" text-anchor="end">${items.length} écran(s)</text>`,
  ];

  let curY = pad + headerH;
  rows.forEach((row, rIdx) => {
    const rowH = rowHeights[rIdx];
    row.forEach((item, cIdx) => {
      const x = pad + cIdx * (cellW + gap);
      const scaledH = Math.round((item.height / item.width) * cellW);
      const b64 = item.pngBuffer.toString("base64");
      lines.push(
        `  <text x="${x}" y="${curY + 18}" fill="#e2e8f0" font-family="DejaVu Sans, sans-serif" font-size="14" font-weight="700">${esc(item.title)}</text>`
      );
      lines.push(
        `  <text x="${x + cellW}" y="${curY + 18}" fill="#94a3b8" font-family="FiraCode Nerd Font, monospace" font-size="11" text-anchor="end">${esc(item.id)} · ${item.width}×${item.height}</text>`
      );
      lines.push(
        `  <rect x="${x - 1}" y="${curY + labelH - 1}" width="${cellW + 2}" height="${scaledH + 2}" fill="none" stroke="#334155" stroke-width="1" rx="6" />`
      );
      lines.push(
        `  <image href="data:image/png;base64,${b64}" x="${x}" y="${curY + labelH}" width="${cellW}" height="${scaledH}" />`
      );
    });
    curY += labelH + rowH + gap;
  });

  lines.push(`</svg>`);
  return lines.join("\n");
}
