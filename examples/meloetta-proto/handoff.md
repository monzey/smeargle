# Handoff — Dashboard Meloetta (Master-Detail Interactif)

## 1. Tokens & Motion
- **Palette** : `--bg: #11121a`, `--surface: #181a26`, `--surface-2: #1f2232`, `--surface-hover: #25293d`, `--border: #2a2e42`, `--accent: #c9b9ff`, `--info: #9dcaff`, `--good: #8de5b5`, `--warning: #f7d497`, `--failure: #ffabb8`.
- **Transitions** : `150ms` (micro-états hover/boutons) et `220ms` (swap inspecteur / toast) avec `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- **Accessibilité** : respecter `@media (prefers-reduced-motion: reduce)` et `:focus-visible` (`2px solid var(--accent)`).

## 2. Comportements & Micro-interactions à implémenter
1. **Cartes de tentatives actives** : survol = fond `--surface-hover` + `translateY(-1px)` + ombre douce ; sélection = barre latérale `--accent` (3px) + mise à jour non bloquante de l'inspecteur droit avec transition `panelSwap` (`opacity 0→1`, `translateY(6px→0)` en 220ms).
2. **Boutons à confirmation inline** (`Relancer`, `Arrêter`) :
   - Clic 1 : passe en état `is-confirming` (`Confirmer ?` / `Confirmer l'arrêt ?`), teinte warning/failure, retour automatique à l'état initial après 3 s sans second clic.
   - Clic 2 : déclenche l'appel API réel, affiche l'état confirmé (`Relancé ✓`) et un toast non bloquant en bas à droite.
3. **Filtres des derniers résultats** (`Tous`, `PR prêtes`, `Échecs`) : filtrage instantané côté client sans rechargement.
4. **Responsive** : passage en 1 colonne sous `960px` sans débordement horizontal.

## 3. Frontière Prototype / Production (pour l'agent exécuteur)
- **Reprendre** : la structure Master-Detail, les variables CSS, les états visuels et les 4 comportements listés ci-dessus (référence exécutable : `prototype.html`).
- **Ne PAS reprendre** : le dictionnaire `TICKETS` mocké et le JS inline de démo.
- **Brancher** : sur les données temps réel (WebSocket / API) et les actions réelles (`POST` relance / arrêt) du dossier `dashboard/` de Meloetta.
