# Preset : Web / Dashboard (`web`)

## Artboards de référence

- Desktop principal : `1440x900` (ou `1280x720`)
- Mobile secondaire : `390x844`

## Grille de critique visuelle

Évaluer l'image `render.png` (et utiliser `debug.png` pour citer les `target_id` exacts) sur 5 axes :

1. **Hiérarchie visuelle**
   - Le point focal principal se distingue en moins de 2 secondes.
   - 3 niveaux typographiques maximum bien différenciés (titre, valeur/sous-titre, métadonnée).
   - Pas de mise en avant concurrente (tout en gras ou tout en couleur accent).

2. **Alignement et respiration**
   - Espacements cohérents (multiples de 4px ou 8px).
   - Pas de zones vides déséquilibrées ni de blocs écrasés contre les bords.
   - Colonnes et cartes alignées proprement.

3. **Lisibilité et densité**
   - Textes complets, lisibles, contraste suffisant.
   - Pas d'accumulation excessive de cartes imbriquées dans des cartes (« AI slop »).
   - Informations réalistes et cohérentes avec le domaine (pas de `Lorem ipsum`).

4. **Fidélité au brief**
   - Toutes les sections fonctionnelles demandées sont présentes et compréhensibles.
   - Les statuts, actions principales et repères de navigation sont immédiatement identifiables.

5. **Identité, cohérence & parti pris**
   - Palette et matière cohérentes avec la DA visée (sobre sur un outil dense existant, ou singulière et mémorable lorsqu'on crée une identité/DS — éviter le rendu « template SaaS/Tailwind générique »).
   - Couleurs sémantiques clairement distinctes (succès, avertissement, erreur).

6. **Micro-interactions et états (mode prototype web interactif)**
   - **Affordances claires** : `:hover`, `:active` et `:focus-visible` distincts sur cartes cliquables, boutons et onglets (ex. bordure accent, légère élévation, halo ou shader de feedback).
   - **Actions sensibles sans modale bloquante** : privilégier la confirmation inline sur le bouton (ex. « Relancer » → « Confirmer ? » avec retour automatique après 3 s).
   - **Mouvement maîtrisé** : transitions réactives (`150ms–260ms`) cohérentes avec la DA, animations ambiantes ou shaders autorisés s'ils servent l'identité sans gêner la lecture, respect de `@media (prefers-reduced-motion: reduce)`.
   - **Iconographie cohérente** : utiliser des icônes Lucide (`<i data-icon="refresh-cw" data-size="15"></i>` en web ou `type: icon` en YAML) plutôt que des emojis ou des SVG dessinés à la main.
   - **États vérifiables** : chaque état clé (repos, survol, confirmation, sélection d'item, mobile) est capturé dans `sheet.png` et les zones principales portent `data-smeargle-id`.

## Barème de gravité

- **`blocker`** : élément illisible, tronqué, superposé par erreur, hors cadre, ou section clé du brief absente.
- **`major`** : hiérarchie confuse, déséquilibre fort de mise en page, densité mal équilibrée, contraste insuffisant, ou esthétique générique sans parti pris quand le brief demande une création de DA/DS.
- **`minor`** : ajustement fin d'espacement, de rayon, de poids typo ou de micro-libellé.
