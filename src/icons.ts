import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

let cachedIconsDir: string | null = null;
let cachedNames: string[] | null = null;

function getIconsDir(): string {
  if (cachedIconsDir) return cachedIconsDir;
  const pkgPath = require.resolve("lucide-static/package.json");
  cachedIconsDir = path.join(path.dirname(pkgPath), "icons");
  return cachedIconsDir;
}

function normalizeName(name: string): string | null {
  const clean = name.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(clean)) return null;
  return clean;
}

export function listIcons(query?: string): string[] {
  if (!cachedNames) {
    cachedNames = fs
      .readdirSync(getIconsDir())
      .filter((f) => f.endsWith(".svg"))
      .map((f) => f.slice(0, -4))
      .sort();
  }
  if (!query || !query.trim()) return cachedNames;
  const q = query.trim().toLowerCase();
  return cachedNames.filter((name) => name.includes(q));
}

export function hasIcon(name: string): boolean {
  const clean = normalizeName(name);
  if (!clean) return false;
  return fs.existsSync(path.join(getIconsDir(), `${clean}.svg`));
}

export function getIconInnerSvg(name: string): string | null {
  const clean = normalizeName(name);
  if (!clean) return null;
  const filePath = path.join(getIconsDir(), `${clean}.svg`);
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, "utf8");
  const start = raw.indexOf("<svg");
  if (start < 0) return null;
  const openEnd = raw.indexOf(">", start);
  const closeStart = raw.lastIndexOf("</svg>");
  if (openEnd < 0 || closeStart <= openEnd) return null;
  return raw.slice(openEnd + 1, closeStart).trim();
}

export function renderIconSvg(
  name: string,
  opts: {
    size?: number;
    strokeWidth?: number;
    color?: string;
    className?: string;
    x?: number;
    y?: number;
  } = {}
): string | null {
  const inner = getIconInnerSvg(name);
  if (!inner) return null;
  const size = opts.size ?? 16;
  const strokeWidth = opts.strokeWidth ?? 1.75;
  const color = opts.color ?? "currentColor";
  const posAttr =
    opts.x !== undefined && opts.y !== undefined ? ` x="${opts.x}" y="${opts.y}"` : "";
  const clsAttr = opts.className ? ` class="${opts.className}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${posAttr}${clsAttr} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

function readAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2]) : undefined;
}

/**
 * Replaces the inner HTML of `<i data-icon="...">...</i>` or `<span data-icon="...">...</span>`
 * with inline Lucide `<svg>` markup. Idempotent: keeps the wrapper tag and attributes intact.
 */
export function inlineIconsInHtml(html: string): {
  html: string;
  replaced: number;
  missing: string[];
} {
  let replaced = 0;
  const missing: string[] = [];

  const pattern = /<(i|span)(\s[^>]*\bdata-icon\s*=\s*(?:"[^"]*"|'[^']*')[^>]*)>([\s\S]*?)<\/\1>/gi;
  const out = html.replace(pattern, (full, tag: string, attrs: string) => {
    const name = readAttr(attrs, "data-icon");
    if (!name) return full;
    const sizeRaw = readAttr(attrs, "data-size");
    const strokeRaw = readAttr(attrs, "data-stroke");
    const size = sizeRaw ? Number.parseFloat(sizeRaw) : 16;
    const strokeWidth = strokeRaw ? Number.parseFloat(strokeRaw) : 1.75;
    const svg = renderIconSvg(name, {
      size: Number.isFinite(size) && size > 0 ? size : 16,
      strokeWidth: Number.isFinite(strokeWidth) && strokeWidth > 0 ? strokeWidth : 1.75,
    });
    if (!svg) {
      missing.push(name);
      return full;
    }
    replaced++;
    return `<${tag}${attrs}>${svg}</${tag}>`;
  });

  return { html: out, replaced, missing };
}
