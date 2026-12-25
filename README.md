<p align="center">
  <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/235.png" width="96" alt="Smeargle" />
</p>

<h1 align="center">Smeargle</h1>

<p align="center">
  Harness de maquettage visuel multi-domaines en <strong>TypeScript</strong> (mini-DSL Flexbox et capture web <strong>Chromium</strong> headless), avec boucle de critique visuelle par <strong>LLM</strong> et packaging <strong>Nix</strong>.
</p>

<p align="center">
  <a href="https://github.com/monzey/smeargle/actions/workflows/ci.yml"><img src="https://github.com/monzey/smeargle/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI" /></a>
</p>

---

## En bref

Smeargle permet à un agent IA (ou en CLI) de concevoir, rendre, auditer et affiner une interface sur plusieurs domaines (`web`, `desktop`, `de`, `game-hud`, `game-menu`) avant d’écrire le code final.

- **Mini-DSL déclaratif** — Décrit l’interface en YAML (`spec.yaml` → `smeargle render`), calcule le layout Flexbox (`yoga-layout`), génère SVG/PNG (`@resvg/resvg-js`) + calque debug (grille et IDs) et applique un linter géométrique (`lint.json`).
- **Prototype interactif & Shaders GPU** — Capture un `prototype.html` (avec ou sans WebGPU/WebGL2), un shader `.wgsl` autonome ou un scénario `proto.yaml` (`smeargle capture`) dans Chromium headless via CDP (zéro dépendance npm supplémentaire), simule les interactions (`hover`, `click`, `fill`, `press`, `seek`, `uniform`), produit planche contact / filmstrip (`sheet.png`), `shader-preview.html`, `debug.png` (`[data-smeargle-id]`) et linter DOM/runtime/WGSL (`lint.json`).
- **Rapport HTML & handoff** — `smeargle report` rassemble toutes les itérations, captures, lien `prototype.html` et contrat `handoff.md` (incluant un protocole de vérification visuelle post-implémentation adapté au domaine cible) pour l’agent exécuteur.
- **Skills d’agent intégrés** — [`skills/smeargle/SKILL.md`](skills/smeargle/SKILL.md) orchestre la boucle génération → lint → critique visuelle isolée → promotion du pack dans `docs/design/<lot>/`, et [`skills/smeargle-verify/SKILL.md`](skills/smeargle-verify/SKILL.md) laisse la main au workflow d’implémentation du dépôt puis audite le rendu réel via un critique visuel isolé.
- **Distribution** — Installation standard **Node.js 22+** ou flake **Nix / Home Manager** (`homeModules.default` pour Antigravity, Claude Code, Codex et Grok).

### Navigation rapide

[Installation standard](#installation-standard--linux--macos) · [Installation Nix](#installation-déclarative-nix--home-manager) · [Utilisation avec un agent](#avec-un-agent) · [CLI](#en-ligne-de-commande-directement)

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
# Rendre une maquette statique (écran unique -> render.svg/png, multi-écrans -> sheet.svg/png + screens/<id>/)
smeargle render examples/sample.yaml --out runs/sample
smeargle render examples/multi-screen.yaml --out runs/multi

# Capturer un prototype web interactif (HTML seul, URL locale ou scénario YAML multi-états)
smeargle capture examples/meloetta-proto/proto.yaml --out runs/meloetta-proto/iter-01 --inline
smeargle capture http://localhost:3000 --out runs/mon-projet/before

# Capturer un shader WGSL autonome ou un prototype hybride UI + shaders (WebGPU/WebGL2)
smeargle capture mon-shader.wgsl --out runs/shader/iter-01 --width 960 --height 540 --frames 0,1,30
smeargle capture proto-hud.yaml --out runs/hud/iter-01 --gpu

# Rechercher des icônes Lucide embarquées (offline, utilisables via data-icon="..." ou type: icon)
smeargle icons refresh

# Lister ou afficher un preset de critique visuelle
smeargle preset
smeargle preset web

# Générer un rapport HTML comparant toutes les itérations d'un run
smeargle report runs/mon-projet
```

### Prévisualiser une transition

Dans une spec multi-écrans, ajoute `transitions` au même niveau que `screens`.
Chaque transition a un identifiant unique. `from` et `to` désignent deux écrans existants.

```yaml
transitions:
  - id: open-drawer
    from: closed
    to: open
    duration: 320
    easing: spring
    interruptible: true
```

La durée est positive, en millisecondes (240 par défaut). Les courbes disponibles
sont `ease-out` (par défaut), `ease-in`, `ease-in-out`, `linear` et `spring`.
Réutilise le même `id` pour animer la position, la taille et l’opacité d’un nœud.
Les éléments propres à un écran apparaissent ou disparaissent en fondu.

```sh
smeargle render examples/motion.yaml --out runs/motion/iter-01
smeargle report runs/motion
```

Le rendu conserve `sheet.png` et écrit les calques SVG et leurs boîtes dans
`transitions.json`. Ouvre `runs/motion/report.html` directement dans un navigateur.
Dans **Aperçu Motion (interactif)**, choisis une transition et une vitesse
(1x, 0.5x ou 0.25x). Alterne **Play** et **Reverse** en cours de lecture pour
tester l’interruption. Avec `interruptible: false`, les commandes de direction
restent verrouillées jusqu’à la fin du mouvement. La valeur par défaut est `true`.
