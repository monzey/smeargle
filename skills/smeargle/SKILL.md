---
name: smeargle
description: Concevoir et affiner une maquette visuelle (web, app lourde, DE, HUD/menu jeu vidéo) via le mini-DSL smeargle et une boucle de critique visuelle isolée.
---

# Skill Smeargle — Boucle de maquettage visuel

Ce skill orchestre la création d'une maquette en combinant :
1. Le **mini-DSL YAML** validé par la CLI `smeargle`.
2. Un **linter géométrique déterministe** (`lint.json`).
3. Une **critique visuelle isolée** sur `render.png` + `debug.png`.

## Prérequis

- CLI globale `smeargle` dans le `PATH` (`smeargle render`, `smeargle preset`, `smeargle report`).

## Grammaire du mini-DSL (V1)

```yaml
name: nom-de-la-maquette
preset: web # web | desktop | de | game-hud | game-menu
tokens:
  colors:
    bg: "#0b1020"
    surface: "#141b2d"
    border: "#2a3554"
    text: "#e2e8f0"
    muted: "#94a3b8"
    accent: "#38bdf8"
  font: "DejaVu Sans"
  monoFont: "FiraCode Nerd Font"
canvas:
  width: 1440
  height: 900
  bg: $bg
  backdrop: ./screenshot.png # optionnel (DE / HUD jeu)
  direction: col # col | row
  p: 24
  gap: 16
  children: [...]
```

### Mode multi-écrans (`screens:`)

Remplace `canvas:` par `screens:` pour maquetter plusieurs vues/états d'une même app, plusieurs tailles, des keyframes d'animation, ou comparer plusieurs directions artistiques (chaque écran peut surcharger `tokens:`) :

```yaml
name: mon-app-vues
preset: web
tokens:
  colors: { bg: "#11121a", surface: "#1b1d29", text: "#f3f1fa", accent: "#c9b9ff" }
screens:
  - id: ops
    title: "Vue Opérations"
    canvas: { width: 1440, height: 900, bg: $bg, p: 20, gap: 14, children: [...] }
  - id: empty
    title: "État vide"
    canvas: { width: 1440, height: 900, bg: $bg, p: 20, gap: 14, children: [...] }
  - id: alt-da
    title: "Variante DA claire"
    tokens:
      colors: { bg: "#f8fafc", surface: "#ffffff", text: "#0f172a", accent: "#4f46e5" }
    canvas: { width: 1440, height: 900, bg: $bg, p: 20, gap: 14, children: [...] }
```

En mode `screens:`, `smeargle render` génère `sheet.svg` / `sheet.png` (planche contact) ainsi que `screens/<id>/render.png` et `debug.png` pour chaque écran.

### Transitions interactives

Pour comparer deux états, donne des identifiants stables aux nœuds communs et
ajoute une liste `transitions` à la racine avec `screens` (voir `examples/motion.yaml`).

```yaml
transitions:
  - { id: show-empty, from: ops, to: empty, duration: 240, easing: ease-out, interruptible: true }
```

Utilise un `id` unique par transition et des écrans existants pour `from` et `to`.
Les trois derniers champs montrent les valeurs par défaut. La durée est en ms
et la courbe accepte aussi `ease-in`, `ease-in-out`, `linear` ou `spring`.

Conserve `sheet.png` pour la critique visuelle et `transitions.json` pour
`smeargle report <run-dir>`. Dans **Aperçu Motion (interactif)** de `report.html`,
sélectionne la transition, teste **Play** et **Reverse** à 1x puis à 0.5x ou 0.25x.
Vérifie les déplacements, changements d’échelle et d’opacité des nœuds communs,
les fondus des autres nœuds et l’inversion en plein mouvement si elle est activée.

### Primitives de nœud

Chaque nœud DOIT avoir un `id` unique et parlant (ex. `header`, `sidebar`, `kpi-latency`).

- **Conteneurs** :
  - `row` : flux horizontal (`children`, `wrap?`)
  - `col` : flux vertical (`children`)
  - `stack` : superposition Z (`children` positionnés par `anchor` + `offset: [dx, dy]`)
  - `box` : carte / conteneur / badge (`direction?: col|row`, `children?`)
- **Contenu** :
  - `text` : `content`, `size?`, `weight?: normal|medium|bold`, `color?`, `font?: sans|mono`, `textAlign?: left|center|right`, `maxLines?`
  - `image` : `src?`, `label?`, `fit?: cover|contain`
  - `rawSvg` : `svg` (formes libres : graphiques, icônes, minimap)
- **Propriétés communes** : `w`, `h` (`number | "full" | "auto" | "50%"`), `minW`, `minH`, `flex`, `p` (`n | [v, h] | [t, r, b, l]`), `gap`, `align` (`start|center|end|stretch`), `justify` (`start|center|end|between|around`), `bg`, `border: { color, width? }`, `radius`, `opacity`, `shadow`, `anchor`, `offset`.

## Protocole de la boucle (3 à 5 itérations max)

1. **Cadrage & Direction Artistique (Phase 0)**
   - Lire le brief utilisateur, les fichiers UI/spec pertinents du dépôt courant et, s'il existe, `DESIGN.md` / `PRODUCT.md`.
   - **Si l'utilisateur n'a pas de DA définie (ou demande des propositions)** : générer d'abord un spec multi-écrans `da-explore.yaml` contenant **3 variantes de DA** (chacune avec son bloc `tokens:` — ex. technique sombre, éditorial clair, contraste fort) sur le même écran-clé, rendre `sheet.png`, et faire choisir/mixer l'utilisateur avant de figer `tokens:` et de passer aux écrans complets.
   - Choisir un domaine et charger son preset via `smeargle preset <domaine>` (liste via `smeargle preset`).
   - Créer un dossier de run temporaire : `.smeargle/runs/<projet>/` (ou `/tmp/smeargle/<projet>/` pour ne pas polluer le dépôt), et y écrire `brief.md`.

2. **Itération N — Écrire et rendre**
   - Écrire `<run-dir>/iter-0N.yaml`.
   - Exécuter :
     ```bash
     smeargle render <run-dir>/iter-0N.yaml --out <run-dir>/iter-0N
     ```
   - Lire `<run-dir>/iter-0N/lint.json`.
   - **Si `lint.json` contient des `error`** (ou des `warning` faciles à corriger) : corriger le YAML et relancer `smeargle render` **avant** d'appeler le critique visuel.

3. **Critique visuelle isolée**
   - Lancer un **subagent frais** (sans l'historique d'édition) avec :
     - le brief (`brief.md`) + la sortie de `smeargle preset <domaine>` (+ `DESIGN.md` si présent) ;
     - en écran unique : `<run-dir>/iter-0N/render.png` et `debug.png` ;
     - en multi-écrans : `<run-dir>/iter-0N/sheet.png` (cohérence globale) + `screens/<id>/render.png` et `debug.png` des écrans à inspecter en détail ;
     - si `N > 1`, l'image précédente (`render.png` ou `sheet.png`) pour vérifier l'absence de régression.
   - Demander au critique un JSON strict :
     ```json
     {
       "score": 7,
       "summary": "Synthèse en 1-2 phrases",
       "issues": [
         {
           "target_id": "id-du-bloc-dans-debug-png",
           "severity": "blocker | major | minor",
           "issue": "Description concrète du défaut observé",
           "fix": "Modification précise à appliquer dans le YAML"
         }
       ]
     }
     ```
   - Enregistrer la réponse dans `<run-dir>/iter-0N/review.json`.

4. **Décision d'arrêt ou patch ciblé**
   - **Arrêter** si `0 blocker` et `0 major`, OU si `N >= 4`.
   - Sélectionner le **meilleur snapshot** (score le plus élevé sans blocker), copier ses `render.svg` / `render.png` vers `<run-dir>/final.svg` / `final.png`, puis générer le rapport :
     ```bash
     smeargle report <run-dir>
     ```
   - Sinon, copier `iter-0N.yaml` vers `iter-0(N+1).yaml` et **patcher uniquement les blocs cités** (ne pas tout réécrire).
