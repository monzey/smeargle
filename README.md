# smeargle

Harness de maquettage visuel multi-domaines (`web`, `desktop`, `de`, `game-hud`, `game-menu`) combinant :

1. Un **mini-DSL déclaratif** (`spec.yaml`) validé par schéma (`zod`).
2. Une **CLI TypeScript déterministe** : calcul de layout (Yoga), génération SVG + overlay debug, rendu PNG (`@resvg/resvg-js`), linter géométrique (`lint.json`) et rapport HTML (`report.html`).
3. Un **skill d'agent** ([`skills/smeargle/SKILL.md`](skills/smeargle/SKILL.md)) orchestrant la boucle de critique visuelle isolée.

## Commandes CLI

```bash
smeargle render <spec.yaml|json> --out <dir>
smeargle preset [web|desktop|de|game-hud|game-menu]
smeargle report <run-dir>
```

## Installation

### En local (npm)

```bash
npm install
npm run build
npm link
ln -s "$PWD/skills/smeargle" "$HOME/.agents/skills/smeargle"
```

### En déclaratif (Nix / Home Manager)

Le flake expose `packages.<system>.default` et `homeModules.default` (qui installe le binaire `smeargle` et le skill `~/.agents/skills/smeargle`) :

```nix
# flake.nix
inputs.smeargle.url = "github:monzey/smeargle";

# Dans un module Home Manager
imports = [ inputs.smeargle.homeModules.default ];
```
