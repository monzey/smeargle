# Preset : Desktop Environment / Shell (`de`)

## Artboards de référence

- Écran principal : `1920x1080` ou `2560x1440` (avec `canvas.backdrop` pointant vers un wallpaper réel si possible)

## Grille de critique visuelle

1. **Lisibilité sur fond réel**
   - Barres, OSD, notifications, launchers et fenêtres restent parfaitement lisibles par-dessus un fond d'écran chargé (contraste, opacité maîtrisée, bordures subtiles).

2. **Géométrie et gaps**
   - Gaps réguliers entre barre système, bords d'écran et fenêtres tuilées.
   - Zones ancrées (OSD, notifications, popups via `stack` + `anchor`) ne masquent pas les infos critiques de la barre.

3. **Rapidité de scan & clarté**
   - Informations système (workspaces, heure, réseau, audio, batterie) scannables en < 500 ms.
   - Pas de widgets redondants ; chaque effet visuel ou shader (surface, halo, aurore, verre) doit renforcer la hiérarchie plutôt que la brouiller.

4. **Hiérarchie de focus**
   - Fenêtre active / workspace actif / élément sélectionné dans un launcher immédiatement distinguable.

5. **Cohérence & parti pris visuel**
   - Identité mémorable et assumée (matière, lumière/shaders, géométrie, rayons, typo) cohérente entre barre, fenêtres, launcher et popups — éviter les clones génériques sans caractère.

## Barème de gravité

- **`blocker`** : élément illisible sur le fond, chevauchement involontaire avec la barre ou une fenêtre active, texte tronqué.
- **`major`** : gaps incohérents, hiérarchie de focus floue, densité mal équilibrée, ou esthétique générique sans parti pris quand le brief demande une identité forte.
- **`minor`** : ajustement de rayon, opacité ou espacement interne.
