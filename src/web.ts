import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { inlineIconsInHtml } from "./icons.js";
import type { ContactSheetItem } from "./svg.js";

const ViewportSchema = z.object({
  width: z.number().int().positive().default(1440),
  height: z.number().int().positive().default(900),
});

const ActionSchema = z.union([
  z.object({ hover: z.string().min(1) }),
  z.object({ click: z.string().min(1) }),
  z.object({ fill: z.object({ selector: z.string().min(1), value: z.string() }) }),
  z.object({ press: z.string().min(1) }),
  z.object({ wait: z.number().int().nonnegative() }),
]);

const ExpectSchema = z.object({
  selector: z.string().min(1),
  textIncludes: z.string().optional(),
  visible: z.boolean().optional(),
});

const StateSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  viewport: ViewportSchema.optional(),
  actions: z.array(ActionSchema).optional(),
  expect: ExpectSchema.optional(),
});

export const WebProtoSpecSchema = z
  .object({
    name: z.string().min(1),
    html: z.string().min(1).optional(),
    url: z.string().url().optional(),
    viewport: ViewportSchema.optional(),
    states: z.array(StateSchema).min(1).optional(),
  })
  .refine((data) => Boolean(data.html) !== Boolean(data.url), {
    message: 'Définir exactement un champ parmi "html" ou "url".',
  });

export type WebProtoSpec = z.infer<typeof WebProtoSpecSchema>;
export type WebState = z.infer<typeof StateSchema>;
export type WebAction = z.infer<typeof ActionSchema>;

export interface WebLintIssue {
  state?: string;
  id: string;
  severity: "error" | "warning";
  rule: string;
  message: string;
}

export interface WebCaptureResult {
  name: string;
  target: string;
  states: Array<{
    id: string;
    title: string;
    width: number;
    height: number;
    pngBuffer: Buffer;
  }>;
  debugPngBuffer: Buffer;
  issues: WebLintIssue[];
}

function findBrowserBinary(): string {
  const fromEnv = process.env.SMEARGLE_BROWSER;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const candidates = [
    "chromium",
    "chromium-browser",
    "google-chrome",
    "google-chrome-stable",
  ];
  for (const bin of candidates) {
    const res = spawnSync("which", [bin], { encoding: "utf8" });
    if (res.status === 0 && res.stdout.trim()) {
      return res.stdout.trim();
    }
  }
  throw new Error(
    "Aucun navigateur Chromium/Chrome trouvé dans le PATH. Installe Chromium ou définis SMEARGLE_BROWSER=/chemin/vers/chromium."
  );
}

interface CdpEvent {
  method: string;
  params?: Record<string, unknown>;
  sessionId?: string;
}

class CdpPipeClient {
  private proc: ChildProcess;
  private tmpDir: string;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (value: any) => void; reject: (err: Error) => void }
  >();
  private eventListeners: Array<(evt: CdpEvent) => void> = [];
  private buffer = Buffer.alloc(0);
  private writeStream: NodeJS.WritableStream;
  private closed = false;

  constructor(browserBin: string) {
    this.tmpDir = path.join(
      os.tmpdir(),
      `smeargle-cdp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`
    );
    fs.mkdirSync(this.tmpDir, { recursive: true });

    const args = [
      "--headless=new",
      "--remote-debugging-pipe",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-crash-reporter",
      "--disable-extensions",
      "--disable-background-networking",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${path.join(this.tmpDir, "profile")}`,
      "about:blank",
    ];

    this.proc = spawn(browserBin, args, {
      stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        HOME: this.tmpDir,
        XDG_CONFIG_HOME: this.tmpDir,
        XDG_CACHE_HOME: this.tmpDir,
      },
    });

    const cdpOut = this.proc.stdio[3] as NodeJS.WritableStream | null;
    const cdpIn = this.proc.stdio[4] as NodeJS.ReadableStream | null;
    if (!cdpOut || !cdpIn) {
      this.close();
      throw new Error("Impossible d'ouvrir le pipe CDP de Chromium.");
    }
    this.writeStream = cdpOut;

    cdpIn.on("data", (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      let zeroIdx = this.buffer.indexOf(0);
      while (zeroIdx !== -1) {
        const msgStr = this.buffer.subarray(0, zeroIdx).toString("utf8");
        this.buffer = this.buffer.subarray(zeroIdx + 1);
        if (msgStr.trim()) {
          this.handleMessage(msgStr);
        }
        zeroIdx = this.buffer.indexOf(0);
      }
    });

    this.proc.on("exit", (code) => {
      this.closed = true;
      for (const [, p] of this.pending) {
        p.reject(new Error(`Chromium s'est arrêté prématurément (code ${code ?? "null"}).`));
      }
      this.pending.clear();
    });
  }

  private handleMessage(raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof msg.id === "number") {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        if (msg.error) {
          p.reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
        } else {
          p.resolve(msg.result);
        }
      }
    } else if (typeof msg.method === "string") {
      for (const listener of this.eventListeners) {
        listener(msg as CdpEvent);
      }
    }
  }

  onEvent(fn: (evt: CdpEvent) => void): () => void {
    this.eventListeners.push(fn);
    return () => {
      const idx = this.eventListeners.indexOf(fn);
      if (idx >= 0) this.eventListeners.splice(idx, 1);
    };
  }

  send<T = any>(
    method: string,
    params?: Record<string, unknown>,
    sessionId?: string
  ): Promise<T> {
    if (this.closed) {
      return Promise.reject(new Error("Session CDP fermée."));
    }
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method };
    if (params) payload.params = params;
    if (sessionId) payload.sessionId = sessionId;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Timeout CDP sur ${method}`));
        }
      }, 20000);

      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.writeStream.write(JSON.stringify(payload) + "\0");
    });
  }

  async close() {
    if (!this.closed) {
      this.closed = true;
      try {
        this.proc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    await new Promise((r) => setTimeout(r, 80));
    try {
      fs.rmSync(this.tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function evalInPage<T>(
  cdp: CdpPipeClient,
  sessionId: string,
  expression: string
): Promise<T> {
  const res = await cdp.send<{
    result?: { value?: T };
    exceptionDetails?: { text?: string; exception?: { description?: string } };
  }>(
    "Runtime.evaluate",
    {
      expression,
      returnByValue: true,
      awaitPromise: true,
    },
    sessionId
  );
  if (res.exceptionDetails) {
    throw new Error(
      res.exceptionDetails.exception?.description ??
        res.exceptionDetails.text ??
        "Erreur d'évaluation JS"
    );
  }
  return res.result?.value as T;
}

async function getElementCenter(
  cdp: CdpPipeClient,
  sessionId: string,
  selector: string
): Promise<{ x: number; y: number } | null> {
  const expr = `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`;
  return evalInPage<{ x: number; y: number } | null>(cdp, sessionId, expr);
}

async function runAction(
  cdp: CdpPipeClient,
  sessionId: string,
  action: WebAction,
  stateId: string,
  issues: WebLintIssue[]
) {
  if ("wait" in action) {
    await sleep(action.wait);
    return;
  }

  if ("hover" in action) {
    const pt = await getElementCenter(cdp, sessionId, action.hover);
    if (!pt) {
      issues.push({
        state: stateId,
        id: action.hover,
        severity: "error",
        rule: "action-target-missing",
        message: `Sélecteur introuvable ou invisible pour hover: ${action.hover}`,
      });
      return;
    }
    await cdp.send(
      "Input.dispatchMouseEvent",
      { type: "mouseMoved", x: pt.x, y: pt.y },
      sessionId
    );
    return;
  }

  if ("click" in action) {
    const pt = await getElementCenter(cdp, sessionId, action.click);
    if (!pt) {
      issues.push({
        state: stateId,
        id: action.click,
        severity: "error",
        rule: "action-target-missing",
        message: `Sélecteur introuvable ou invisible pour click: ${action.click}`,
      });
      return;
    }
    await cdp.send(
      "Input.dispatchMouseEvent",
      { type: "mouseMoved", x: pt.x, y: pt.y },
      sessionId
    );
    await cdp.send(
      "Input.dispatchMouseEvent",
      { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 },
      sessionId
    );
    await cdp.send(
      "Input.dispatchMouseEvent",
      { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 },
      sessionId
    );
    return;
  }

  if ("fill" in action) {
    const ok = await evalInPage<boolean>(
      cdp,
      sessionId,
      `(() => {
        const el = document.querySelector(${JSON.stringify(action.fill.selector)});
        if (!el) return false;
        el.focus();
        el.value = ${JSON.stringify(action.fill.value)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`
    );
    if (!ok) {
      issues.push({
        state: stateId,
        id: action.fill.selector,
        severity: "error",
        rule: "action-target-missing",
        message: `Sélecteur introuvable pour fill: ${action.fill.selector}`,
      });
    }
    return;
  }

  if ("press" in action) {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: action.press }, sessionId);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: action.press }, sessionId);
  }
}

async function runDomLint(
  cdp: CdpPipeClient,
  sessionId: string,
  stateId: string
): Promise<WebLintIssue[]> {
  const expr = `(() => {
    const issues = [];
    const vw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw > vw + 1) {
      issues.push({
        id: 'viewport',
        severity: 'error',
        rule: 'horizontal-overflow',
        message: 'Débordement horizontal détecté (' + sw + 'px > ' + vw + 'px).'
      });
    }

    const imgs = Array.from(document.querySelectorAll('img'));
    imgs.forEach((img, i) => {
      if (img.complete && img.naturalWidth === 0) {
        issues.push({
          id: img.getAttribute('data-smeargle-id') || img.id || 'img-' + i,
          severity: 'error',
          rule: 'broken-image',
          message: 'Image cassée ou introuvable: ' + (img.getAttribute('src') || '(sans src)')
        });
      }
    });

    const tagged = Array.from(document.querySelectorAll('[data-smeargle-id]'));
    if (tagged.length === 0) {
      issues.push({
        id: 'document',
        severity: 'warning',
        rule: 'missing-smeargle-ids',
        message: 'Aucun élément annoté avec data-smeargle-id (utile pour debug.png et la critique visuelle).'
      });
    }

    for (const el of tagged) {
      const id = el.getAttribute('data-smeargle-id') || 'unknown';
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > vw + 2 || r.left < -2) {
        issues.push({
          id,
          severity: 'warning',
          rule: 'out-of-bounds',
          message: 'Élément "' + id + '" dépasse horizontalement du viewport.'
        });
      }
      const fs = parseFloat(style.fontSize);
      if (!Number.isNaN(fs) && fs < 10.5 && (el.textContent || '').trim().length > 0) {
        issues.push({
          id,
          severity: 'warning',
          rule: 'tiny-text',
          message: 'Texte très petit (' + fs.toFixed(1) + 'px) sur "' + id + '".'
        });
      }
    }
    return issues;
  })()`;

  const raw = await evalInPage<Array<Omit<WebLintIssue, "state">>>(cdp, sessionId, expr);
  return (raw ?? []).map((i) => ({ ...i, state: stateId }));
}

async function captureDebugPng(
  cdp: CdpPipeClient,
  sessionId: string
): Promise<Buffer> {
  await evalInPage(
    cdp,
    sessionId,
    `(() => {
      const old = document.getElementById('__smeargle_debug_overlay__');
      if (old) old.remove();
      const overlay = document.createElement('div');
      overlay.id = '__smeargle_debug_overlay__';
      overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      const tagged = Array.from(document.querySelectorAll('[data-smeargle-id]'));
      for (const el of tagged) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const id = el.getAttribute('data-smeargle-id') || '';
        const box = document.createElement('div');
        box.style.cssText =
          'position:fixed;box-sizing:border-box;border:1px dashed #ec4899;' +
          'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;';
        const tag = document.createElement('span');
        tag.textContent = id;
        tag.style.cssText =
          'position:absolute;left:0;top:' + (r.top > 16 ? '-15px' : '0') + ';' +
          'background:rgba(236,72,153,0.92);color:#fff;font:700 10px/14px monospace;' +
          'padding:0 4px;border-radius:2px;white-space:nowrap;';
        box.appendChild(tag);
        overlay.appendChild(box);
      }
      document.body.appendChild(overlay);
    })()`
  );

  const shot = await cdp.send<{ data: string }>(
    "Page.captureScreenshot",
    { format: "png" },
    sessionId
  );

  await evalInPage(
    cdp,
    sessionId,
    `(() => { const o = document.getElementById('__smeargle_debug_overlay__'); if (o) o.remove(); })()`
  );

  return Buffer.from(shot.data, "base64");
}

async function navigateAndWaitLoad(
  cdp: CdpPipeClient,
  sessionId: string,
  url: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`Timeout au chargement de ${url}`));
    }, 15000);

    const off = cdp.onEvent((evt) => {
      if (evt.sessionId === sessionId && evt.method === "Page.loadEventFired") {
        clearTimeout(timer);
        off();
        resolve();
      }
    });

    cdp.send("Page.navigate", { url }, sessionId).catch((err) => {
      clearTimeout(timer);
      off();
      reject(err);
    });
  });
  await sleep(120);
}

export async function captureWebPrototype(options: {
  name: string;
  htmlPath?: string;
  url?: string;
  inlineIcons?: boolean;
  defaultViewport: { width: number; height: number };
  states: WebState[];
}): Promise<WebCaptureResult> {
  let targetUrl: string;
  let targetLabel: string;
  let tempHtmlPath: string | null = null;
  const preIssues: WebLintIssue[] = [];

  if (options.url) {
    targetUrl = options.url;
    targetLabel = options.url;
  } else if (options.htmlPath) {
    const absHtml = path.resolve(options.htmlPath);
    if (!fs.existsSync(absHtml)) {
      throw new Error(`Fichier HTML introuvable: ${absHtml}`);
    }
    targetLabel = absHtml;
    const rawHtml = fs.readFileSync(absHtml, "utf8");
    const inlined = inlineIconsInHtml(rawHtml);
    for (const missingName of inlined.missing) {
      preIssues.push({
        id: `icon:${missingName}`,
        severity: "error",
        rule: "unknown-icon",
        message: `Icône Lucide inconnue "${missingName}". Utilise "smeargle icons <mot-clé>" pour trouver un nom valide.`,
      });
    }
    if (inlined.replaced > 0) {
      if (options.inlineIcons) {
        fs.writeFileSync(absHtml, inlined.html, "utf8");
        targetUrl = pathToFileURL(absHtml).href;
      } else {
        tempHtmlPath = path.join(
          path.dirname(absHtml),
          `.smeargle-tmp-${process.pid}-${crypto.randomBytes(3).toString("hex")}.html`
        );
        fs.writeFileSync(tempHtmlPath, inlined.html, "utf8");
        targetUrl = pathToFileURL(tempHtmlPath).href;
      }
    } else {
      targetUrl = pathToFileURL(absHtml).href;
    }
  } else {
    throw new Error("Cible manquante: fournir htmlPath ou url.");
  }
  const browserBin = findBrowserBinary();
  const cdp = new CdpPipeClient(browserBin);

  const capturedStates: WebCaptureResult["states"] = [];
  const allIssues: WebLintIssue[] = [...preIssues];
  let debugPngBuffer: Buffer | null = null;

  try {
    const { targetId } = await cdp.send<{ targetId: string }>("Target.createTarget", {
      url: "about:blank",
    });
    const { sessionId } = await cdp.send<{ sessionId: string }>("Target.attachToTarget", {
      targetId,
      flatten: true,
    });

    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);

    let currentStateId = "init";
    const offLogs = cdp.onEvent((evt) => {
      if (evt.sessionId !== sessionId) return;
      if (evt.method === "Runtime.consoleAPICalled") {
        const type = String(evt.params?.type ?? "");
        if (type === "error") {
          const args = (evt.params?.args as Array<{ value?: unknown; description?: string }>) ?? [];
          const msg = args.map((a) => a.value ?? a.description ?? "").join(" ");
          allIssues.push({
            state: currentStateId,
            id: "console",
            severity: "error",
            rule: "console-error",
            message: msg || "Erreur console navigateur",
          });
        }
      } else if (evt.method === "Runtime.exceptionThrown") {
        const details = evt.params?.exceptionDetails as
          | { text?: string; exception?: { description?: string } }
          | undefined;
        allIssues.push({
          state: currentStateId,
          id: "runtime",
          severity: "error",
          rule: "js-exception",
          message:
            details?.exception?.description ?? details?.text ?? "Exception JavaScript non gérée",
        });
      }
    });

    try {
      for (let i = 0; i < options.states.length; i++) {
        const st = options.states[i];
        currentStateId = st.id;
        const vp = st.viewport ?? options.defaultViewport;

        await cdp.send(
          "Emulation.setDeviceMetricsOverride",
          {
            width: vp.width,
            height: vp.height,
            deviceScaleFactor: 1,
            mobile: vp.width < 600,
          },
          sessionId
        );

        await navigateAndWaitLoad(cdp, sessionId, targetUrl);

        if (st.actions && st.actions.length > 0) {
          for (const action of st.actions) {
            await runAction(cdp, sessionId, action, st.id, allIssues);
          }
          await sleep(100);
        }

        if (st.expect) {
          const check = await evalInPage<{ found: boolean; text: string; visible: boolean }>(
            cdp,
            sessionId,
            `(() => {
              const el = document.querySelector(${JSON.stringify(st.expect.selector)});
              if (!el) return { found: false, text: '', visible: false };
              const s = window.getComputedStyle(el);
              const r = el.getBoundingClientRect();
              const visible = s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0' && r.width > 0 && r.height > 0;
              return { found: true, text: (el.textContent || '').trim(), visible };
            })()`
          );

          if (!check.found) {
            allIssues.push({
              state: st.id,
              id: st.expect.selector,
              severity: "error",
              rule: "expect-failed",
              message: `Élément attendu introuvable: ${st.expect.selector}`,
            });
          } else {
            if (st.expect.visible !== undefined && check.visible !== st.expect.visible) {
              allIssues.push({
                state: st.id,
                id: st.expect.selector,
                severity: "error",
                rule: "expect-failed",
                message: `Visibilité attendue=${st.expect.visible}, obtenue=${check.visible} sur ${st.expect.selector}`,
              });
            }
            if (
              st.expect.textIncludes !== undefined &&
              !check.text.includes(st.expect.textIncludes)
            ) {
              allIssues.push({
                state: st.id,
                id: st.expect.selector,
                severity: "error",
                rule: "expect-failed",
                message: `Texte attendu contenant "${st.expect.textIncludes}", obtenu "${check.text}" sur ${st.expect.selector}`,
              });
            }
          }
        }

        const lintIssues = await runDomLint(cdp, sessionId, st.id);
        allIssues.push(...lintIssues);

        const shot = await cdp.send<{ data: string }>(
          "Page.captureScreenshot",
          { format: "png" },
          sessionId
        );
        const pngBuffer = Buffer.from(shot.data, "base64");

        if (i === 0) {
          debugPngBuffer = await captureDebugPng(cdp, sessionId);
        }

        capturedStates.push({
          id: st.id,
          title: st.title ?? st.id,
          width: vp.width,
          height: vp.height,
          pngBuffer,
        });
      }
    } finally {
      offLogs();
    }
  } finally {
    await cdp.close();
    if (tempHtmlPath) {
      try {
        fs.unlinkSync(tempHtmlPath);
      } catch {
        // ignore
      }
    }
  }

  return {
    name: options.name,
    target: targetLabel,
    states: capturedStates,
    debugPngBuffer: debugPngBuffer ?? capturedStates[0].pngBuffer,
    issues: allIssues,
  };
}

export function statesToContactSheetItems(
  states: WebCaptureResult["states"]
): ContactSheetItem[] {
  return states.map((s) => ({
    id: s.id,
    title: s.title,
    width: s.width,
    height: s.height,
    pngBuffer: s.pngBuffer,
  }));
}
