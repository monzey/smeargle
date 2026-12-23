import type { LayoutBox } from "./layout.js";
import type { ResolvedScreen, Transition } from "./schema.js";
import { renderSvg } from "./svg.js";

interface Layer {
  id: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
  padding: number;
  image: string;
}

export interface MotionScreen {
  id: string;
  layers: Layer[];
}

export interface MotionData {
  transitions: Transition[];
  screens: MotionScreen[];
}

export function motionScreen(screen: ResolvedScreen, boxes: LayoutBox[], baseDir: string): MotionScreen {
  const { width, height } = screen.canvas;
  const encode = (svg: string) => Buffer.from(svg).toString("base64");
  const layers: Layer[] = [{
    id: null, x: 0, y: 0, w: width, h: height, opacity: 1, padding: 0,
    image: encode(renderSvg(screen, [], baseDir)),
  }];

  // Coordinates are absolute. Paint each node once, without transforming its children twice.
  function visit(box: LayoutBox, inherited: number) {
    const { id, x, y, w, h, node } = box;
    const opacity = inherited * (node.opacity ?? 1);
    const padding = Math.ceil(Math.max(32, (node.border?.width ?? 0) / 2));
    const canvas = { ...screen.canvas, width: w + padding * 2, height: h + padding * 2 };
    const local = { ...box, x: padding, y: padding, children: [], node: { ...node, opacity: 1 } };
    const svg = renderSvg({ ...screen, canvas }, [local], baseDir, { transparent: true });
    layers.push({ id, x, y, w, h, opacity, padding, image: encode(svg) });
    for (const child of box.children) visit(child, opacity);
  }
  for (const box of boxes) visit(box, 1);
  return { id: screen.id, layers };
}

// Embedded verbatim in report.html. Keep all browser-side dependencies local.
export function initMotion(root: HTMLElement) {
  const data: MotionData = JSON.parse(root.querySelector("script")!.textContent!);
  const screens = new Map(data.screens.map(s => [s.id, s.layers]));
  const [choice, speed] = root.querySelectorAll("select");
  const [play, reverse] = root.querySelectorAll("button");
  const stage = root.querySelector("svg")!;
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const curves = {
    linear: (t: number) => t,
    "ease-in": (t: number) => t * t,
    "ease-out": (t: number) => t * (2 - t),
    "ease-in-out": (t: number) => t * t * (3 - 2 * t),
    spring: (t: number) => 1 - (1 - t) ** 4 * (Math.cos(11 * t) + 4 / 11 * Math.sin(11 * t)),
  };
  let frame = 0;
  for (const t of data.transitions) {
    choice.add(new Option(t.id + " · " + t.from + " → " + t.to + " · " + t.duration + " ms · " + t.easing));
  }

  function select() {
    cancelAnimationFrame(frame);
    stage.replaceChildren();
    play.disabled = reverse.disabled = false;
    const transition = data.transitions[choice.selectedIndex];
    const from = screens.get(transition.from)!;
    const to = screens.get(transition.to)!;
    const source = new Map(from.map(l => [l.id, l]));
    const target = new Map(to.map(l => [l.id, l]));
    const draws: Array<(t: number) => void> = [];

    function add(layer: Layer, a: Layer, b: Layer, fade: (t: number) => number) {
      // SVG images stay isolated from the report DOM, including rawSvg content.
      const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
      image.setAttribute("href", "data:image/svg+xml;base64," + layer.image);
      image.setAttribute("width", String(layer.w + layer.padding * 2));
      image.setAttribute("height", String(layer.h + layer.padding * 2));
      image.setAttribute("x", String(-layer.padding));
      image.setAttribute("y", String(-layer.padding));
      stage.append(image);
      draws.push(t => {
        const mix = (x: number, y: number) => x + (y - x) * t;
        const w = Math.max(0, mix(a.w, b.w));
        const h = Math.max(0, mix(a.h, b.h));
        if (layer.id === null) stage.setAttribute("viewBox", [0, 0, w, h].join(" "));
        const move = "translate(" + mix(a.x, b.x) + " " + mix(a.y, b.y) + ")";
        const scale = "scale(" + (layer.w ? w / layer.w : 1) + " " + (layer.h ? h / layer.h : 1) + ")";
        image.setAttribute("transform", move + " " + scale);
        image.style.opacity = String(clamp(mix(a.opacity, b.opacity)) * fade(clamp(t)));
      });
    }

    // Insert departing layers immediately before their next surviving sibling.
    const order = to.map(l => l.id);
    let next = order.length;
    for (const { id } of [...from].reverse()) {
      if (target.has(id)) next = order.indexOf(id);
      else order.splice(next, 0, id);
    }
    for (const id of order) {
      const a = source.get(id);
      const b = target.get(id);
      if (!a && b) add(b, b, b, t => t);
      else if (a && !b) add(a, a, a, t => 1 - t);
      else if (a && b) {
        if (a.image === b.image) add(a, a, b, () => 1);
        else {
          add(a, a, b, t => 1 - t);
          add(b, a, b, t => t);
        }
      }
    }

    let progress = 0;
    let direction = 0;
    let last = 0;
    function draw() {
      const t = curves[transition.easing](progress);
      for (const paint of draws) paint(t);
    }
    function tick(now: number) {
      progress = clamp(progress + direction * Math.max(0, now - last) * Number(speed.value) / transition.duration);
      last = now;
      draw();
      if (direction > 0 ? progress < 1 : progress > 0) frame = requestAnimationFrame(tick);
      else {
        direction = 0;
        play.disabled = reverse.disabled = false;
      }
    }
    function start(sign: number) {
      if (direction) {
        if (transition.interruptible) direction = sign;
        return;
      }
      if (sign > 0 && progress === 1) progress = 0;
      if (sign < 0 && progress === 0) progress = 1;
      draw();
      direction = sign;
      last = performance.now();
      play.disabled = reverse.disabled = !transition.interruptible;
      frame = requestAnimationFrame(tick);
    }
    play.onclick = () => start(1);
    reverse.onclick = () => start(-1);
    draw();
  }
  choice.onchange = select;
  select();
}
