---
name: smeargle-verify
description: Orchestrer l'implémentation d'une maquette Smeargle en laissant la main au workflow du dépôt, puis auditer le rendu réel via un critique visuel isolé contre docs/design/<lot>/.
---

# Skill Smeargle Verify — Implémentation & Audit Visuel Isolé

Ce skill assure le pont entre une maquette validée par `smeargle` (dans `docs/design/<lot>/`) et son implémentation réelle dans un projet (Rust/Iced, QML/Quickshell, web, jeu…).

## 1. Localiser la référence

- Chercher le dossier de référence sous `docs/design/<lot>/` (celui indiqué par l'utilisateur, ou le plus récent sous `docs/design/`).
- Lire en priorité :
  1. `docs/design/<lot>/handoff.md` (contrat tokens, états, timings, frontière proto/prod) ;
  2. `docs/design/<lot>/prototype-source.html` (CSS `@keyframes`, `transition`, délais et logique JS sans base64 — préférer ce fichier à `prototype.html` pour la lecture de code) ;
  3. `docs/design/<lot>/sheet.png` et `final.png` (références visuelles figées) ;
  4. les shaders `*.wgsl` et assets présents dans le dossier.

## 2. Laisser la main au workflow natif du dépôt

- Lire `AGENTS.md` et suivre **strictement** le workflow d'implémentation du dépôt courant (Spec Kit, TDD, `devenv`, conventions Git/tests/linters).
- Ne pas remplacer ni contourner les outils du projet.
- Implémenter le lot en réutilisant les tokens, les shaders `.wgsl` et les animations exactes de `prototype-source.html` (sans importer de vieux effets/widgets hérités d'une ancienne DA).
- Faire passer toutes les vérifications techniques du dépôt (`fmt`, `clippy`/`typecheck`, tests unitaires/intégration) **avant** l'audit visuel.

## 3. Produire les captures réelles de l'implémentation

- **App native / DE (ex. Iced, QML)** : exécuter les tests visuels hors écran du projet (ex. `iced_test` écrivant des PNG dans `target/visual-candidates/` à la résolution cible, avec des données réalistes).
- **App web** : exécuter `smeargle capture <url-ou-spec>` **hors sandbox** pour obtenir `render.png` / `sheet.png` + `lint.json` sans erreur.

## 4. Critique visuel isolé obligatoire (boucle 3 passes max)

Ne **jamais** s'auto-valider uniquement parce que la compilation et les tests passent.

1. Lancer un **subagent frais** (sans l'historique d'édition du code) avec :
   - les références : `docs/design/<lot>/sheet.png` (et `final.png`) + `docs/design/<lot>/handoff.md` ;
   - les captures réelles de l'implémentation ;
   - l'instruction de comparer impitoyablement : **composition & proportions**, **typographie & casse**, **couleurs & contraste**, **bordures & antialiasing**, **icônes & illustrations**, **présence des états clés**, et **absence d'artefacts ou de restes d'une ancienne DA**.
2. Exiger un JSON strict :
   ```json
   {
     "score": 7,
     "summary": "Synthèse en 1-2 phrases",
     "issues": [
       {
         "area": "zone-ou-composant",
         "severity": "blocker | major | minor",
         "issue": "Écart concret observé par rapport à la maquette",
         "fix": "Correction précise à appliquer dans l'implémentation"
       }
     ]
   }
   ```
3. **Décision d'arrêt** :
   - **Arrêter** uniquement si `0 blocker` et `0 major`, OU après 3 passes de correction (en signalant clairement les écarts restants).
   - Sinon, corriger uniquement les points signalés, relancer les vérifications techniques + nouvelles captures, et rappeler un critique visuel frais.
