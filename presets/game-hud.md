# Preset : Jeu vidéo — HUD (`game-hud`)

## Artboards de référence

- Viewport jeu : `1920x1080` (fortement recommandé avec `canvas.backdrop` sur une capture de scène ou un fond contrasté)

## Grille de critique visuelle

1. **Dégagement du centre de l'écran**
   - Le tiers central (action/réticule/personnage) reste totalement dégagé.
   - Les éléments sont ancrés en périphérie (`stack` + `anchor`) avec des marges de sécurité (safe area >= 24–32px).

2. **Lisibilité instantanée (< 300 ms)**
   - Vie, ressources, munitions, minimap et alertes sont compris d'un coup d'œil sans lecture longue.
   - Contraste fort (contours, fonds semi-opaques ou ombres) pour rester lisible sur scène claire comme sombre.

3. **Hiérarchie d'urgence**
   - Les infos critiques de combat dominent les infos secondaires (quêtes, contrôles, chat).

4. **Identité de genre & matière**
   - Pas de boîtes « dashboard web » génériques : silhouettes, typographie et effets (jauges, shaders, grain, glow, scanlines) pleinement ancrés dans le genre du jeu.

5. **Fidélité au brief**
   - Tous les compteurs, jauges et indicateurs demandés sont présents et cohérents.

## Barème de gravité

- **`blocker`** : élément qui obstrue le centre, illisible sur le fond, hors safe-area ou chevauchement d'éléments HUD.
- **`major`** : hiérarchie d'urgence inversée, trop de texte, encombrement excessif, ou style générique « dashboard web » sans identité de jeu.
- **`minor`** : équilibre des marges ou micro-alignement.
