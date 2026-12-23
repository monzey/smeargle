import type { LayoutBox } from "./layout.js";
import { hasIcon } from "./icons.js";
import { resolveColor, type ResolvedScreen } from "./schema.js";

export interface LintIssue {
  screen?: string;
  id: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
}

function parseHexColor(hex: string): [number, number, number] | null {
  const clean = hex.trim();
  if (!clean.startsWith("#")) return null;
  const raw = clean.slice(1);
  if (raw.length === 3) {
    return [
      parseInt(raw[0] + raw[0], 16),
      parseInt(raw[1] + raw[1], 16),
      parseInt(raw[2] + raw[2], 16),
    ];
  }
  if (raw.length === 6 || raw.length === 8) {
    return [
      parseInt(raw.slice(0, 2), 16),
      parseInt(raw.slice(2, 4), 16),
      parseInt(raw.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(c1: string, c2: string): number | null {
  const rgb1 = parseHexColor(c1);
  const rgb2 = parseHexColor(c2);
  if (!rgb1 || !rgb2) return null;
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function overlaps(a: LayoutBox, b: LayoutBox): boolean {
  const eps = 1;
  return (
    a.x < b.x + b.w - eps &&
    a.x + a.w > b.x + eps &&
    a.y < b.y + b.h - eps &&
    a.y + a.h > b.y + eps
  );
}

export function lintLayout(
  screen: ResolvedScreen,
  boxes: LayoutBox[],
  includeScreenTag = false
): LintIssue[] {
  const issues: LintIssue[] = [];
  const seenIds = new Set<string>();
  const { width: canvasW, height: canvasH } = screen.canvas;
  const canvasBg = resolveColor(screen.canvas.bg, screen.tokens) ?? "#0f172a";
  const push = (issue: Omit<LintIssue, "screen">) => {
    issues.push(includeScreenTag ? { screen: screen.id, ...issue } : issue);
  };

  const walk = (box: LayoutBox, inheritedBg: string) => {
    if (seenIds.has(box.id)) {
      push({
        id: box.id,
        severity: "error",
        rule: "duplicate-id",
        message: `L'identifiant "${box.id}" est dupliqué.`,
      });
    }
    seenIds.add(box.id);

    if (box.x < -1 || box.y < -1 || box.x + box.w > canvasW + 1 || box.y + box.h > canvasH + 1) {
      push({
        id: box.id,
        severity: "error",
        rule: "out-of-bounds",
        message: `Le bloc sort du canvas (${box.x}, ${box.y}, ${box.w}x${box.h} vs ${canvasW}x${canvasH}).`,
      });
    }

    const ownBg = resolveColor(box.node.bg, screen.tokens);
    const effectiveBg = ownBg ?? inheritedBg;

    if (box.node.type === "icon" && !hasIcon(box.node.name)) {
      push({
        id: box.id,
        severity: "error",
        rule: "unknown-icon",
        message: `Icône Lucide inconnue "${box.node.name}". Utilise "smeargle icons <mot-clé>" pour lister les noms valides.`,
      });
    }

    if (box.node.type === "text") {
      if (box.truncated) {
        push({
          id: box.id,
          severity: "warning",
          rule: "text-truncated",
          message: `Le texte est tronqué par maxLines=${box.node.maxLines}.`,
        });
      }
      const fg = resolveColor(box.node.color, screen.tokens) ?? "#e2e8f0";
      const ratio = contrastRatio(fg, effectiveBg);
      const isLarge = (box.node.size ?? 14) >= 18;
      const minRatio = isLarge ? 3.0 : 4.5;
      if (ratio !== null && ratio < minRatio) {
        push({
          id: box.id,
          severity: "warning",
          rule: "low-contrast",
          message: `Contraste faible (${ratio.toFixed(2)}:1 < ${minRatio}:1) entre ${fg} et ${effectiveBg}.`,
        });
      }
    }

    if (box.node.type !== "stack") {
      for (let i = 0; i < box.children.length; i++) {
        for (let j = i + 1; j < box.children.length; j++) {
          const a = box.children[i];
          const b = box.children[j];
          if (overlaps(a, b)) {
            push({
              id: a.id,
              severity: "error",
              rule: "sibling-overlap",
              message: `Chevauchement détecté entre "${a.id}" et "${b.id}" (hors conteneur stack).`,
            });
          }
        }
      }
    }

    for (const child of box.children) {
      walk(child, effectiveBg);
    }
  };

  for (const b of boxes) {
    walk(b, canvasBg);
  }

  return issues;
}
