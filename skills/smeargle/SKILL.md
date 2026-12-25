---
name: smeargle
description: Concevoir et affiner une maquette visuelle (web, app lourde, DE, HUD/menu jeu vidéo, shaders GPU WGSL) via smeargle et une boucle de critique visuelle isolée.
---

# Skill Smeargle — Boucle de maquettage visuel

Ce skill orchestre la création d'une maquette en combinant :
1. **Un moteur choisi automatiquement selon le besoin** :
   - **Cadrage rapide de layout, wireframes ou exploration de 3 DA** → **Mini-DSL YAML (`smeargle render`)** : rapide, déterministe, multi-domaines (`web`, `desktop`, `de`, `game-hud`, `game-menu`).
   - **App web interactive, dashboard, micro-interactions ou handoff précis** → **Prototype HTML/CSS/JS (`smeargle capture`)** : sans shaders sauf besoin visuel explicite (ne pas ajouter de shaders par défaut sur un outil métier/CRUD).
   - **DE avec effets GPU, HUD/menu de jeu vidéo, ou effet visuel shader demandé** → **Prototype hybride HTML/CSS + Shaders WGSL (`smeargle capture --gpu` / `gpu: true`)** (WebGL2 en repli), avec filmstrip déterministe et `handoff.md`.
   - **Itération sur un shader pur (sans couche UI)** → **Harnais `.wgsl` autonome (`shader:`)**, avec `shader-preview.html` interactif.
2. Un **linter déterministe** (`lint.json`).
3. Une **critique visuelle isolée** sur `render.png` / `sheet.png` + `debug.png`.

## Prérequis

- CLI globale `smeargle` dans le `PATH` (`smeargle render`, `smeargle capture`, `smeargle preset`, `smeargle report`).
- Pour `smeargle capture` : Chromium ou Chrome disponible dans le `PATH` (ou `SMEARGLE_BROWSER`).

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
  - `icon` : `name` (nom Lucide, ex. `refresh-cw`, `git-branch` — lister via `smeargle icons <mot-clé>`), `size?`, `color?`, `strokeWidth?` (recommandé pour `web`, `desktop`, `de` ; pour `game-hud`/`game-menu`, préférer `rawSvg` ou `image`)
  - `image` : `src?`, `label?`, `fit?: cover|contain`
  - `rawSvg` : `svg` (formes libres : graphiques, icônes custom jeu, minimap)
- **Propriétés communes** : `w`, `h` (`number | "full" | "auto" | "50%"`), `minW`, `minH`, `flex`, `p` (`n | [v, h] | [t, r, b, l]`), `gap`, `align` (`start|center|end|stretch`), `justify` (`start|center|end|between|around`), `bg`, `border: { color, width? }`, `radius`, `opacity`, `shadow`, `anchor`, `offset`.

## Protocole de la boucle (3 à 5 itérations max)

1. **Cadrage, Direction Artistique & Design System (Phase 0)**
   - Lire le brief utilisateur, les fichiers UI/spec pertinents du dépôt courant et les sources de marque/DS disponibles (`DESIGN.md`, `PRODUCT.md`, `tokens/brand.tokens.json`, `art-direction.md`, `token-contract.md`, ou un DS externe désigné par l'utilisateur).
   - **Règle DA & Design System** :
     - **Si une DA ou un DS existe** : **reprendre strictement** ses tokens (couleurs, typo, rayons, espacements, durées/courbes motion) et règles d'identité ; ne pas réinventer la palette ni dévier des composants établis.
     - **Si aucune DA n'existe (ou si l'utilisateur demande des propositions)** : explorer **3 variantes de DA radicalement divergentes** (pas un simple swap de palette dark/light sur le même layout). Chaque variante doit proposer un vrai parti pris sur 4 axes : **géométrie/silhouette** (anguleux/chanfreiné, organique/fluide, brutaliste/éditorial…), **matière & lumière** (shader WGSL, verre, grain, phosphor, mat minéral, métal…), **typographie & rythme**, et **signature d'animation**. Inclure obligatoirement **au moins une piste audacieuse/inattendue**. Rendre `sheet.png` (en `da-explore.yaml` ou en prototypes HTML/WGSL selon le besoin), puis faire choisir/mixer l'utilisateur avant de figer les tokens.
     - **Niveau d'audace** : consigner dans `brief.md` le curseur visé (`sobre` pour un outil dense existant, `affirmé` par défaut pour une création de DA/DS/DE, ou `expérimental` pour une recherche créative forte).
     - **Si aucun DS n'existe** : définir un socle cohérent minimal (surfaces, hiérarchie typo, boutons, inputs, badges, états hover/focus/active/disabled) et le documenter dans `handoff.md` pour réutilisation.
     - **Si la cible finale est native** (ex. `Iced/wgpu`, `QML/Quickshell`) : le noter dans `brief.md` et éviter la « magie CSS » difficile à porter (`mix-blend-mode` complexes, `backdrop-filter` empilés) en mettant les effets GPU dans un `.wgsl` portable.
   - **En cas d'amélioration d'une interface existante**, consigner obligatoirement dans `brief.md` avant la première itération :
     1. **Identité existante** : tokens CSS / couleurs / typo / framework UI déjà utilisés.
     2. **Inventaire fonctionnel réel** : données affichées, endpoints/événements et actions réellement câblés (pour ne rien supprimer ni halluciner).
     3. **Frictions UX observées** dans l'existant (empilement, modales bloquantes, manque de feedback, etc.).
     4. **Capture « avant » (si l'app web tourne en local ou qu'une URL est fournie)** : exécuter `smeargle capture <url> --out <run-dir>/before`, observer `before/render.png` et `before/lint.json` pour diagnostiquer le rendu réel (et fournir `before/render.png` au critique visuel en référence avant/après).
     5. **Points d'ancrage prod** : chemins exacts des fichiers/composants cibles (réutilisés ensuite dans `handoff.md`).
   - **Checkpoints utilisateur (mode conversationnel)** :
     - **Avant le premier rendu (1 à 3 questions max, uniquement si l'info ne se lit pas dans le dépôt)** : utiliser des questions courtes à choix multiples seulement si un point structurant reste ambigu (cible technique web vs Iced/QML/HUD, périmètre du lot de 2–5 écrans, ou présence souhaitée d'effets shaders GPU). Ne pas interroger l'utilisateur sur des détails abstraits (rayons, densité fine) avant d'avoir montré un rendu concret.
     - **En cours de boucle technique** : corriger `lint.json`, erreurs WGSL et blockers visuels en autonomie sans interrompre l'utilisateur entre deux micro-itérations.
   - Choisir le moteur adapté selon la règle en tête de document, choisir le domaine et charger son preset via `smeargle preset <domaine>` (liste via `smeargle preset`).
   - Créer un dossier de run temporaire **neuf et daté** : `/tmp/smeargle/<projet>/<YYYYMMDD-HHMM>/` (ou `.smeargle/runs/<projet>/<YYYYMMDD-HHMM>/`), et y écrire `brief.md`. Ne réutiliser un dossier de run existant **que** si l'utilisateur demande explicitement de reprendre ou affiner un run précédent.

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
   - Demander au critique un JSON strict (en lui rappelant que si le brief vise une DA `affirmée` ou `expérimentale`, un rendu générique « template Tailwind / SaaS par défaut » sans singularité visuelle doit être sanctionné en `major`) :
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
   - Sélectionner le **meilleur snapshot** (score le plus élevé sans blocker), copier ses `render.svg` / `render.png` (et `sheet.png` si multi-écrans) vers `<run-dir>/final.svg` / `final.png`, rédiger `<run-dir>/handoff.md` (voir la section **Handoff Pack & Vérification post-implémentation**), puis générer le rapport :
     ```bash
     smeargle report <run-dir>
     ```
   - **Checkpoint humain** : présenter le rendu propre (`sheet.png` / `final.png` + liens `report.html`, `prototype.html` ou `shader-preview.html`) et demander à l'utilisateur s'il valide ce lot, souhaite ajuster un axe précis (densité, contraste, motion, shader) dans le même run, ou enchaîner sur le lot suivant.
   - Sinon, copier `iter-0N.yaml` vers `iter-0(N+1).yaml` et **patcher uniquement les blocs cités** (ne pas tout réécrire).

---

## Mode Prototype Web Interactif (`smeargle capture`)

Utiliser ce mode pour les projets **web** quand l'utilisateur veut tester des comportements réels (survol, animations de panels, boutons à confirmation inline, sélection master-detail, filtres) ou fournir une référence précise à un agent exécuteur.

### 1. Écrire le prototype autonome (`iter-0N.html`) et son scénario (`iter-0N.web.yaml`)

- **Un seul fichier HTML autonome** (CSS avec variables `:root` pour les tokens + JS vanilla propre).
- **Polices expressives (Google Fonts CDN autorisé en maquettage)** : ne pas se limiter à `DejaVu Sans` / `TeX Gyre Heros` quand la DA mérite une typographie de caractère. Charger librement des polices open-source via `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=...&display=swap">` avec un fallback système propre derrière, et consigner les familles + graisses exactes dans `handoff.md` pour l'installation locale (`nixpkgs` / `devenv`) lors de l'implémentation.
- **Icônes Lucide offline** : utiliser `<i data-icon="refresh-cw" data-size="14"></i>` (noms vérifiables via `smeargle icons <mot-clé>`) au lieu d'emojis ou de SVG dessinés à la main. Passer `--inline` à `smeargle capture` pour intégrer les SVG dans le fichier HTML final afin qu'il reste 100 % autonome dans le navigateur.
- Annoter chaque zone et contrôle important avec `data-smeargle-id="..."` pour générer un `debug.png` exploitable par le critique visuel.
- Soigner les micro-interactions :
  - `:hover`, `:active`, `:focus-visible` cohérents et rapides (`150ms–220ms`, `cubic-bezier(0.2, 0.8, 0.2, 1)`).
  - Confirmations inline sur les actions sensibles (clic 1 → « Confirmer ? », timeout 3 s, clic 2 → action + feedback visuel).
  - Transitions fluides lors du changement d'élément dans un inspecteur/panel latéral.
  - `@media (prefers-reduced-motion: reduce)`.
- Déclarer les états à capturer dans `iter-0N.web.yaml` :

```yaml
name: mon-app-proto
html: ./iter-0N.html
viewport: { width: 1440, height: 900 }
states:
  - id: default
    title: "Vue initiale"
  - id: hover-card
    title: "Survol carte"
    actions:
      - hover: '[data-smeargle-id="card-1"]'
      - wait: 220
  - id: confirm-action
    title: "Confirmation inline"
    actions:
      - click: '[data-smeargle-id="btn-retry"]'
      - wait: 220
    expect:
      selector: '[data-smeargle-id="btn-retry"]'
      textIncludes: "Confirmer"
  - id: mobile
    title: "Mobile 390×844"
    viewport: { width: 390, height: 844 }
```

### 2. Capturer, linter et critiquer

Exécuter `smeargle capture` **hors sandbox** (Chromium + WebGPU et le chargement CDN Google Fonts nécessitent l'accès réseau et les périphériques/IPC non disponibles dans un sandbox restreint) :

```bash
smeargle capture <run-dir>/iter-0N.web.yaml --out <run-dir>/iter-0N
```

- Corriger toute erreur dans `lint.json` (`console-error`, `js-exception`, `horizontal-overflow`, `expect-failed`, `broken-image`) avant d'appeler le critique visuel.
- Lancer le **critique visuel isolé** sur `sheet.png` + `debug.png` (+ `states/<id>.png` si besoin) avec le preset `web`.
- Itérer (max 3 à 4 tours) en patchant uniquement les blocs signalés.

### 3. Produire le Handoff Pack (pour l'agent exécuteur)

À la fin de la boucle, copier le meilleur prototype vers `<run-dir>/prototype.html`, ses visuels vers `<run-dir>/final.png` (et `sheet.png` si multi-états), puis rédiger `<run-dir>/handoff.md` en suivant la section **Handoff Pack & Vérification post-implémentation** ci-dessous.

Terminer par `smeargle report <run-dir>` (le rapport inclut automatiquement le lien vers `prototype.html`, `shader-preview.html` et le `handoff.md`).

### 4. Promotion du pack vers `docs/design/<lot>/` (passation à l'implémentation)

Dès que l'utilisateur valide le rendu au checkpoint humain et souhaite passer à l'implémentation :
1. Copier uniquement le pack validé (jamais les brouillons `iter-*` ni les archives `.zip`) dans `docs/design/<lot>/` du dépôt cible :
   - `handoff.md`
   - `sheet.png` (et/ou `final.png`)
   - `prototype.html` (pour ouvrir en navigateur)
   - `*.wgsl` + assets utiles (`mask.png`, illustrations, `fonts/`, palette JSON)
2. **Générer automatiquement `docs/design/<lot>/prototype-source.html`** en remplaçant les `data:...;base64,...` de `prototype.html` par `DATA_URI_OMITTED` afin que l'agent implémenteur puisse lire 100 % du HTML/CSS/JS et des animations sans troncature.
3. Laisser la main au workflow d'implémentation du dépôt (`AGENTS.md`, Spec Kit, TDD…), puis utiliser le skill **`smeargle-verify`** pour auditer le rendu réel contre `docs/design/<lot>/`.

---

## Mode Shaders GPU — DE, HUD jeu & WebGPU/WGSL (`smeargle capture`)

Utiliser ce mode dès qu'une maquette (DE, HUD/menu jeu vidéo, effet web) comporte des **shaders écrits par l'agent** (aurores, blur/glassmorphism, halos de focus, jauges/énergie animées, ripples, effets de dégâts ou transitions GPU).

Privilégier **WGSL (WebGPU)** par défaut (directement réutilisable dans `wgpu`/Rust) ; **WebGL2 (GLSL)** est aussi supporté en repli.

### Option A — Mode Hybride UI + Shaders (recommandé pour un DE ou un HUD de jeu complet)

Combiner dans un prototype HTML autonome :
- un fond réel (`backdrop` / wallpaper DE / screenshot de jeu),
- un ou plusieurs `<canvas data-smeargle-shader="wgsl" data-smeargle-id="...">` exécutant les shaders WGSL (inline ou chargés via `fetch("./mon-shader.wgsl")`),
- la couche UI HTML/CSS par-dessus (typo nette, icônes Lucide offline, Flexbox/Grid, `data-smeargle-id="..."`).

Exposer un hook déterministe pour la capture en filmstrip et remonter les erreurs shader :
```js
window.__smeargleErrors = [];
window.__smeargle = {
  ready: initPromise,          // résolu quand le premier rendu GPU est prêt
  async seek(t) { /* fige le temps à t (secondes) et redessine dans requestAnimationFrame */ },
  async setUniform(name, val) { /* met à jour un uniform (pulse, cursor, accent…) et redessine */ }
};
```

Déclarer `gpu: true` et un filmstrip (`frames:` ou actions `seek:` / `uniform:`) dans `iter-0N.web.yaml` :
```yaml
name: hud-shader
html: ./iter-0N.html
gpu: true
viewport: { width: 1280, height: 720 }
frames: [0, 0.5, 1.5]
states:
  - id: pulse-hit
    title: "Feedback impact"
    actions:
      - seek: 1.0
      - uniform: { name: pulse, value: 0.35 }
```

### Option B — Harnais `.wgsl` autonome (pour itérer sur un shader pur)

Passer directement un fichier `.wgsl` ou un spec YAML avec `shader:` :
```yaml
name: aurora-test
shader: ./aurora.wgsl
backdrop: ./wallpaper.png # optionnel
viewport: { width: 960, height: 540 }
uniforms:
  accent: "#38bdf8"
  cursor: [480, 472]
frames: [0, 1, 30]
states:
  - id: click-pulse
    title: "Pulse clic (0.35)"
    actions:
      - seek: 1.0
      - uniform: { name: pulse, value: 0.35 }
```

Smeargle analyse automatiquement `struct Uniforms` du `.wgsl`, compile le shader via WebGPU, remonte toute erreur WGSL (`shader-error`) dans `lint.json`, génère la planche contact temporelle `sheet.png` et produit `shader-preview.html` (player temps réel avec Play/Pause, vitesse, scrubber, suivi souris et bouton Pulse) lié dans `report.html`.

Dans `handoff.md`, inclure les chemins exacts des fichiers `.wgsl`, la structure `Uniforms` et les valeurs de tokens/timings validées (en plus des sections communes ci-dessous).

---

## Handoff Pack & Vérification post-implémentation (tous modes)

Chaque maquette validée (mini-DSL YAML, prototype web, hybride UI + shaders ou shader `.wgsl`) doit produire un `<run-dir>/handoff.md` auto-portant destiné à l'agent exécuteur, contenant systématiquement :

1. **Références visuelles** : chemins vers `final.png` / `sheet.png` (et `prototype.html` / `shader-preview.html` / `.wgsl` si présents).
2. **Tokens, typo & motion** : valeurs exactes (couleurs, polices + graisses, rayons, espacements, durées/courbes, et `struct Uniforms` si shaders).
3. **Comportements & états** : liste numérotée des états, variantes et micro-interactions validés (hover, focus, confirmation inline, responsive, raccourcis clavier, états vides/erreur).
4. **Frontière prototype / prod & points d'ancrage** : fichiers/composants cibles exacts du projet ; reprendre le design, les tokens et les interactions, ignorer les données mockées, et brancher sur les vraies données/API.
5. **Protocole de vérification post-implémentation** (consignes explicites pour l'agent exécuteur avant de clore son implémentation) :
   - **Capturer le rendu réel** selon le domaine cible :
     - *Web* : démarrer l'app locale et exécuter `smeargle capture <url>` (ou un scénario YAML reprenant les viewports et états clés de la maquette), puis vérifier `lint.json` (`0` erreur console, `0` exception JS, `0` overflow horizontal, `0` image cassée).
     - *DE / Desktop / Natif (`Iced/wgpu`, `QML/Quickshell`) / Jeu* : lancer la cible et capturer le rendu réel dans les états clés (screenshot de fenêtre/compositor, ex. `grim`, ou capture de frame headless/app).
     - *Si l'environnement ne permet pas d'afficher ou capturer* : ne pas déclarer la conformité visuelle comme vérifiée ; signaler explicitement le blocage et lister les points à contrôler manuellement.
   - **Critique visuelle comparative isolée** : l'agent implémenteur **ne se note pas lui-même**. Il lance un **subagent critique frais** (sans l'historique d'édition du code) avec `final.png` / `sheet.png` (maquette), la capture du rendu réel et `handoff.md`, en demandant un JSON strict (`score`, `summary`, `issues` avec `severity: blocker | major | minor`).
   - **Boucle de correction** : corriger les écarts `blocker` et `major`, puis re-capturer et re-critiquer jusqu'à `0 blocker` et `0 major` (max 3 tours).
   - **Preuve de conformité** : joindre au compte rendu final (ou à la PR) les captures maquette vs implémentation et le résumé du dernier verdict critique.
