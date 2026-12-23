import { z } from "zod";

export const AnchorSchema = z.enum([
  "top-left",
  "top-center",
  "top-right",
  "center-left",
  "center",
  "center-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
]);

export const AlignSchema = z.enum(["start", "center", "end", "stretch"]);
export const JustifySchema = z.enum(["start", "center", "end", "between", "around"]);
export const SizeSchema = z.union([z.number().nonnegative(), z.literal("full"), z.literal("auto"), z.string().regex(/^\d+(\.\d+)?%$/)]);
export const PaddingSchema = z.union([
  z.number().nonnegative(),
  z.tuple([z.number().nonnegative(), z.number().nonnegative()]),
  z.tuple([
    z.number().nonnegative(),
    z.number().nonnegative(),
    z.number().nonnegative(),
    z.number().nonnegative(),
  ]),
]);

export const BorderSchema = z.object({
  color: z.string(),
  width: z.number().positive().optional(),
});

const BaseNodeProps = {
  id: z.string().min(1),
  w: SizeSchema.optional(),
  h: SizeSchema.optional(),
  minW: z.number().nonnegative().optional(),
  minH: z.number().nonnegative().optional(),
  flex: z.number().nonnegative().optional(),
  p: PaddingSchema.optional(),
  gap: z.number().nonnegative().optional(),
  align: AlignSchema.optional(),
  justify: JustifySchema.optional(),
  bg: z.string().optional(),
  border: BorderSchema.optional(),
  radius: z.number().nonnegative().optional(),
  opacity: z.number().min(0).max(1).optional(),
  shadow: z.boolean().optional(),
  anchor: AnchorSchema.optional(),
  offset: z.tuple([z.number(), z.number()]).optional(),
};

export type NodeSpec =
  | (z.infer<typeof BasePropsObject> & {
      type: "row";
      wrap?: boolean;
      children: NodeSpec[];
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "col";
      children: NodeSpec[];
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "stack";
      children: NodeSpec[];
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "box";
      direction?: "col" | "row";
      children?: NodeSpec[];
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "text";
      content: string;
      size?: number;
      weight?: "normal" | "medium" | "bold";
      color?: string;
      font?: "sans" | "mono";
      textAlign?: "left" | "center" | "right";
      maxLines?: number;
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "image";
      src?: string;
      label?: string;
      fit?: "cover" | "contain";
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "rawSvg";
      svg: string;
    })
  | (z.infer<typeof BasePropsObject> & {
      type: "icon";
      name: string;
      size?: number;
      color?: string;
      strokeWidth?: number;
    });

const BasePropsObject = z.object(BaseNodeProps);

export const NodeSchema: z.ZodType<NodeSpec> = z.lazy(() =>
  z.discriminatedUnion("type", [
    BasePropsObject.extend({
      type: z.literal("row"),
      wrap: z.boolean().optional(),
      children: z.array(NodeSchema),
    }),
    BasePropsObject.extend({
      type: z.literal("col"),
      children: z.array(NodeSchema),
    }),
    BasePropsObject.extend({
      type: z.literal("stack"),
      children: z.array(NodeSchema),
    }),
    BasePropsObject.extend({
      type: z.literal("box"),
      direction: z.enum(["col", "row"]).optional(),
      children: z.array(NodeSchema).optional(),
    }),
    BasePropsObject.extend({
      type: z.literal("text"),
      content: z.string(),
      size: z.number().positive().optional(),
      weight: z.enum(["normal", "medium", "bold"]).optional(),
      color: z.string().optional(),
      font: z.enum(["sans", "mono"]).optional(),
      textAlign: z.enum(["left", "center", "right"]).optional(),
      maxLines: z.number().int().positive().optional(),
    }),
    BasePropsObject.extend({
      type: z.literal("image"),
      src: z.string().optional(),
      label: z.string().optional(),
      fit: z.enum(["cover", "contain"]).optional(),
    }),
    BasePropsObject.extend({
      type: z.literal("rawSvg"),
      svg: z.string(),
    }),
    BasePropsObject.extend({
      type: z.literal("icon"),
      name: z.string().min(1),
      size: z.number().positive().optional(),
      color: z.string().optional(),
      strokeWidth: z.number().positive().optional(),
    }),
  ])
);

export const TokensSchema = z.object({
  colors: z.record(z.string(), z.string()).default({}),
  font: z.string().default("DejaVu Sans"),
  monoFont: z.string().default("FiraCode Nerd Font"),
});

export const PartialTokensSchema = z.object({
  colors: z.record(z.string(), z.string()).optional(),
  font: z.string().optional(),
  monoFont: z.string().optional(),
});

export const CanvasSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  bg: z.string().default("#0f172a"),
  backdrop: z.string().optional(),
  direction: z.enum(["col", "row"]).default("col"),
  p: PaddingSchema.optional(),
  gap: z.number().nonnegative().optional(),
  children: z.array(NodeSchema),
});

export const ScreenSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  tokens: PartialTokensSchema.optional(),
  canvas: CanvasSchema,
});

const TransitionSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  duration: z.number().finite().positive().default(240),
  easing: z.enum(["ease-out", "ease-in", "ease-in-out", "linear", "spring"]).default("ease-out"),
  interruptible: z.boolean().default(true),
});

export type Transition = z.infer<typeof TransitionSchema>;

export const SpecSchema = z
  .object({
    name: z.string().min(1),
    preset: z.enum(["web", "desktop", "de", "game-hud", "game-menu"]).default("web"),
    tokens: TokensSchema.default({}),
    canvas: CanvasSchema.optional(),
    transitions: z.array(TransitionSchema).optional(),
    screens: z.array(ScreenSchema).min(1).optional(),
  })
  .refine((s) => Boolean(s.canvas) !== Boolean(s.screens), {
    message: 'Un spec doit définir soit "canvas" (écran unique), soit "screens" (multi-écrans), mais pas les deux.',
  })
  .superRefine(({ screens, transitions }, ctx) => {
    if (!transitions) return;
    if (!screens) {
      ctx.addIssue({ code: "custom", path: ["transitions"], message: "transitions requiert screens." });
      return;
    }
    const ids = new Set(screens.map(screen => screen.id));
    if (ids.size !== screens.length) {
      ctx.addIssue({ code: "custom", path: ["screens"], message: "Identifiants d’écran dupliqués." });
    }
    const seen = new Set<string>();
    transitions.forEach((transition, index) => {
      if (seen.has(transition.id)) {
        ctx.addIssue({ code: "custom", path: ["transitions", index, "id"], message: "Transition dupliquée." });
      }
      seen.add(transition.id);
      for (const key of ["from", "to"] as const) {
        if (!ids.has(transition[key])) {
          ctx.addIssue({ code: "custom", path: ["transitions", index, key], message: "Écran inconnu : " + transition[key] });
        }
      }
    });
  });

export type Spec = z.infer<typeof SpecSchema>;
export type CanvasSpec = z.infer<typeof CanvasSchema>;

export interface ResolvedScreen {
  id: string;
  title: string;
  tokens: Spec["tokens"];
  canvas: CanvasSpec;
}

export function getScreens(spec: Spec): ResolvedScreen[] {
  if (spec.canvas) {
    return [
      {
        id: "main",
        title: spec.name,
        tokens: spec.tokens,
        canvas: spec.canvas,
      },
    ];
  }
  return (spec.screens ?? []).map((scr) => ({
    id: scr.id,
    title: scr.title ?? scr.id,
    tokens: {
      colors: { ...spec.tokens.colors, ...(scr.tokens?.colors ?? {}) },
      font: scr.tokens?.font ?? spec.tokens.font,
      monoFont: scr.tokens?.monoFont ?? spec.tokens.monoFont,
    },
    canvas: scr.canvas,
  }));
}

export function resolveColor(value: string | undefined, tokens: Spec["tokens"]): string | undefined {
  if (!value) return undefined;
  if (value.startsWith("$")) {
    const key = value.slice(1);
    return tokens.colors[key] ?? value;
  }
  return value;
}
