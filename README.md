# smeargle

Harness de maquettage visuel multi-domaines (`web`, `desktop`, `de`, `game-hud`, `game-menu`) avec boucle de validation visuelle par LLM.

Il combine :
1. Un **mini-DSL déclaratif** (`spec.yaml`) validé par schéma (`zod`).
2. Une **CLI TypeScript déterministe** : calcul de layout Flexbox (`yoga-layout`), génération SVG + calque debug (grille + IDs), rendu PNG (`@resvg/resvg-js`), linter géométrique (`lint.json`) et rapport HTML (`report.html`).
3. Un **skill d'agent** ([`skills/smeargle/SKILL.md`](skills/smeargle/SKILL.md)) qui orchestre la boucle génération → lint → critique visuelle isolée → patch ciblé.

---

## Installation (standard — Linux / macOS)

### Prérequis
- **Node.js 22+** et `npm`
- Un agent CLI compatible skills (Antigravity, Claude Code, Codex, Grok…)

### 1. Installer la CLI `smeargle`

```bash
git clone https://github.com/monzey/smeargle.git
cd smeargle
npm install
npm run build
npm link
```

Vérifier que la commande répond :

```bash
smeargle preset
```

### 2. Installer le skill pour ton agent

Copier ou lier `skills/smeargle` dans le dossier de skills de ton agent :

```bash
# Agents compatibles ~/.agents/skills (Antigravity, Codex…)
mkdir -p ~/.agents/skills
ln -s "$PWD/skills/smeargle" ~/.agents/skills/smeargle

# Claude Code (optionnel)
mkdir -p ~/.claude/skills
ln -s "$PWD/skills/smeargle" ~/.claude/skills/smeargle
```

---

## Installation déclarative (Nix / Home Manager)

Le flake expose `packages.<system>.default` et `homeModules.default` (qui installe la CLI `smeargle` et le skill dans `.agents/skills`, `.claude/skills` et `.grok/skills`) :

```nix
# flake.nix
inputs.smeargle.url = "github:monzey/smeargle";

# Dans un module Home Manager
imports = [ inputs.smeargle.homeModules.default ];
```

---

## Utilisation

### Avec un agent

Dans n'importe quel projet, demande simplement à ton agent :
> « Utilise smeargle pour maquetter le tableau de bord en améliorant l'UX. »

L'agent lit le contexte du projet, charge le preset adapté (`smeargle preset <domaine>`), génère `iter-01.yaml`, corrige les erreurs de `lint.json`, lance un critique visuel isolé sur `render.png` + `debug.png`, et itère jusqu'à `0 blocker` et `0 major`.

### En ligne de commande directement

```bash
# Rendre une maquette (écran unique -> render.svg/png, multi-écrans -> sheet.svg/png + screens/<id>/)
smeargle render examples/sample.yaml --out runs/sample
smeargle render examples/multi-screen.yaml --out runs/multi

# Lister ou afficher un preset de critique visuelle
smeargle preset
smeargle preset web

# Générer un rapport HTML comparant toutes les itérations d'un run
smeargle report runs/mon-projet
```
