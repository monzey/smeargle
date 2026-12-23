import Yoga, {
  Align,
  Direction,
  Edge,
  FlexDirection,
  Gutter,
  Justify,
  MeasureMode,
  PositionType,
  Wrap,
  type Node as YogaNode,
} from "yoga-layout";
import type { NodeSpec, ResolvedScreen } from "./schema.js";

export interface LayoutBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  node: NodeSpec;
  wrappedLines?: string[];
  truncated?: boolean;
  children: LayoutBox[];
}

export function normalizePadding(
  p: number | [number, number] | [number, number, number, number] | undefined
): [number, number, number, number] {
  if (p === undefined) return [0, 0, 0, 0];
  if (typeof p === "number") return [p, p, p, p];
  if (p.length === 2) return [p[0], p[1], p[0], p[1]];
  return p;
}

export function measureStringWidth(
  text: string,
  fontSize: number,
  font: "sans" | "mono",
  weight: "normal" | "medium" | "bold"
): number {
  const weightMul = weight === "bold" ? 1.12 : weight === "medium" ? 1.05 : 1.0;
  if (font === "mono") {
    return text.length * fontSize * 0.62 * weightMul;
  }
  let units = 0;
  for (const ch of text) {
    if (ch === " ") units += 0.34;
    else if ("ilI1!|.,:;·'`’".includes(ch)) units += 0.32;
    else if ("ftjr()-/".includes(ch)) units += 0.42;
    else if ("mwMW@#%&".includes(ch)) units += 0.94;
    else if (ch >= "A" && ch <= "Z") units += 0.76;
    else if ("ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ".includes(ch)) units += 0.76;
    else if (ch >= "0" && ch <= "9") units += 0.64;
    else units += 0.63;
  }
  return units * fontSize * weightMul;
}

export function wrapText(
  content: string,
  maxWidth: number,
  fontSize: number,
  font: "sans" | "mono",
  weight: "normal" | "medium" | "bold",
  maxLines?: number
): { lines: string[]; width: number; height: number; truncated: boolean } {
  const lineHeight = Math.ceil(fontSize * 1.35);
  const paragraphs = content.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    if (!Number.isFinite(maxWidth) || maxWidth <= 0) {
      lines.push(para);
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || measureStringWidth(candidate, fontSize, font, weight) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  let truncated = false;
  let finalLines = lines;
  if (maxLines && lines.length > maxLines) {
    truncated = true;
    finalLines = lines.slice(0, maxLines);
    const last = finalLines[finalLines.length - 1];
    finalLines[finalLines.length - 1] = last.length > 3 ? last.slice(0, -1) + "…" : last + "…";
  }

  const measuredW = Math.ceil(
    finalLines.reduce((acc, l) => Math.max(acc, measureStringWidth(l, fontSize, font, weight)), 0)
  );
  const width = Number.isFinite(maxWidth) ? Math.min(maxWidth, measuredW) : measuredW;
  const height = Math.max(lineHeight, finalLines.length * lineHeight);

  return { lines: finalLines, width, height, truncated };
}

function mapAlign(a?: "start" | "center" | "end" | "stretch"): Align {
  switch (a) {
    case "start":
      return Align.FlexStart;
    case "center":
      return Align.Center;
    case "end":
      return Align.FlexEnd;
    case "stretch":
      return Align.Stretch;
    default:
      return Align.Stretch;
  }
}

function mapJustify(j?: "start" | "center" | "end" | "between" | "around"): Justify {
  switch (j) {
    case "center":
      return Justify.Center;
    case "end":
      return Justify.FlexEnd;
    case "between":
      return Justify.SpaceBetween;
    case "around":
      return Justify.SpaceAround;
    default:
      return Justify.FlexStart;
  }
}

function applySize(
  yn: YogaNode,
  dim: "w" | "h",
  val: number | "full" | "auto" | string | undefined
) {
  if (val === undefined || val === "auto") return;
  if (val === "full") {
    if (dim === "w") yn.setWidthPercent(100);
    else yn.setHeightPercent(100);
    return;
  }
  if (typeof val === "number") {
    if (dim === "w") yn.setWidth(val);
    else yn.setHeight(val);
    return;
  }
  if (val.endsWith("%")) {
    const pct = parseFloat(val);
    if (dim === "w") yn.setWidthPercent(pct);
    else yn.setHeightPercent(pct);
  }
}

interface BuildEntry {
  node: NodeSpec;
  yn: YogaNode;
  children: BuildEntry[];
  isStackChild?: boolean;
}

function buildYogaTree(node: NodeSpec, isStackChild = false): BuildEntry {
  const yn = Yoga.Node.create();

  if (isStackChild) {
    yn.setPositionType(PositionType.Absolute);
  }

  applySize(yn, "w", node.w);
  applySize(yn, "h", node.h);
  if (node.minW !== undefined) yn.setMinWidth(node.minW);
  if (node.minH !== undefined) yn.setMinHeight(node.minH);
  if (node.flex !== undefined) {
    yn.setFlexGrow(node.flex);
    yn.setFlexShrink(1);
    if (node.w === undefined && node.h === undefined) {
      yn.setFlexBasis(0);
    }
  }

  const [pt, pr, pb, pl] = normalizePadding(node.p);
  if (pt) yn.setPadding(Edge.Top, pt);
  if (pr) yn.setPadding(Edge.Right, pr);
  if (pb) yn.setPadding(Edge.Bottom, pb);
  if (pl) yn.setPadding(Edge.Left, pl);

  if (node.gap !== undefined) {
    yn.setGap(Gutter.All, node.gap);
  }

  if (node.type === "row") {
    yn.setFlexDirection(FlexDirection.Row);
    if (node.wrap) yn.setFlexWrap(Wrap.Wrap);
    yn.setAlignItems(mapAlign(node.align));
    yn.setJustifyContent(mapJustify(node.justify));
  } else if (node.type === "col") {
    yn.setFlexDirection(FlexDirection.Column);
    yn.setAlignItems(mapAlign(node.align));
    yn.setJustifyContent(mapJustify(node.justify));
  } else if (node.type === "box") {
    yn.setFlexDirection(node.direction === "row" ? FlexDirection.Row : FlexDirection.Column);
    yn.setAlignItems(mapAlign(node.align));
    yn.setJustifyContent(mapJustify(node.justify));
  } else if (node.type === "stack") {
    yn.setFlexDirection(FlexDirection.Column);
  } else if (node.type === "text") {
    const fontSize = node.size ?? 14;
    const font = node.font ?? "sans";
    const weight = node.weight ?? "normal";
    yn.setMeasureFunc((width, widthMode) => {
      const availW = widthMode === MeasureMode.Undefined ? Infinity : width;
      const res = wrapText(node.content, availW, fontSize, font, weight, node.maxLines);
      return { width: res.width, height: res.height };
    });
  } else if (node.type === "icon") {
    const size = node.size ?? 16;
    if (node.w === undefined) yn.setWidth(size);
    if (node.h === undefined) yn.setHeight(size);
  }

  const childSpecs =
    node.type === "row" || node.type === "col" || node.type === "stack"
      ? node.children
      : node.type === "box"
      ? node.children ?? []
      : [];

  const children: BuildEntry[] = [];
  for (let i = 0; i < childSpecs.length; i++) {
    const childEntry = buildYogaTree(childSpecs[i], node.type === "stack");
    yn.insertChild(childEntry.yn, i);
    children.push(childEntry);
  }

  return { node, yn, children, isStackChild };
}

function applyAnchorOffset(
  parentX: number,
  parentY: number,
  parentW: number,
  parentH: number,
  childW: number,
  childH: number,
  node: NodeSpec
): { x: number; y: number } {
  const anchor = node.anchor ?? "top-left";
  const [ox, oy] = node.offset ?? [0, 0];

  let x = parentX;
  let y = parentY;

  if (anchor.endsWith("center")) {
    x = parentX + (parentW - childW) / 2;
  } else if (anchor.endsWith("right")) {
    x = parentX + parentW - childW;
  }

  if (anchor.startsWith("center")) {
    y = parentY + (parentH - childH) / 2;
  } else if (anchor.startsWith("bottom")) {
    y = parentY + parentH - childH;
  }

  return { x: x + ox, y: y + oy };
}

function extractBoxes(
  entry: BuildEntry,
  parentX: number,
  parentY: number,
  parentW: number,
  parentH: number
): LayoutBox {
  const w = entry.yn.getComputedWidth();
  const h = entry.yn.getComputedHeight();

  let x = parentX + entry.yn.getComputedLeft();
  let y = parentY + entry.yn.getComputedTop();

  if (entry.isStackChild) {
    const pos = applyAnchorOffset(parentX, parentY, parentW, parentH, w, h, entry.node);
    x = pos.x;
    y = pos.y;
  }

  let wrappedLines: string[] | undefined;
  let truncated: boolean | undefined;
  if (entry.node.type === "text") {
    const fontSize = entry.node.size ?? 14;
    const font = entry.node.font ?? "sans";
    const weight = entry.node.weight ?? "normal";
    const res = wrapText(entry.node.content, w, fontSize, font, weight, entry.node.maxLines);
    wrappedLines = res.lines;
    truncated = res.truncated;
  }

  const children = entry.children.map((c) => extractBoxes(c, x, y, w, h));

  return {
    id: entry.node.id,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    w: Math.round(w * 100) / 100,
    h: Math.round(h * 100) / 100,
    node: entry.node,
    wrappedLines,
    truncated,
    children,
  };
}

export function computeLayout(screen: ResolvedScreen): LayoutBox[] {
  const root = Yoga.Node.create();
  root.setWidth(screen.canvas.width);
  root.setHeight(screen.canvas.height);
  root.setFlexDirection(
    screen.canvas.direction === "row" ? FlexDirection.Row : FlexDirection.Column
  );
  const [pt, pr, pb, pl] = normalizePadding(screen.canvas.p);
  if (pt) root.setPadding(Edge.Top, pt);
  if (pr) root.setPadding(Edge.Right, pr);
  if (pb) root.setPadding(Edge.Bottom, pb);
  if (pl) root.setPadding(Edge.Left, pl);
  if (screen.canvas.gap !== undefined) {
    root.setGap(Gutter.All, screen.canvas.gap);
  }

  const entries: BuildEntry[] = [];
  for (let i = 0; i < screen.canvas.children.length; i++) {
    const entry = buildYogaTree(screen.canvas.children[i], false);
    root.insertChild(entry.yn, i);
    entries.push(entry);
  }

  root.calculateLayout(screen.canvas.width, screen.canvas.height, Direction.LTR);

  const boxes = entries.map((e) =>
    extractBoxes(e, 0, 0, screen.canvas.width, screen.canvas.height)
  );

  root.freeRecursive();
  return boxes;
}
