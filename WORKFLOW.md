---
tracker:
  kind: github_project
  provider:
    owner: monzey
    project_number: 1
    repository: monzey/smeargle
    token: $MELOETTA_GITHUB_TOKEN
    status_field: Status
  active_states: [Todo, In Progress]
  terminal_states: [Done]
  required_labels: []
github_publish:
  repository: monzey/smeargle
  base: master
  review:
    status: In Review
    workflow: ci.yml
    automatic:
      agent: codex
      fallback: [grok]
      max_rounds: 3
      instructions: |
        Compare le diff aux critères du ticket et aux conventions du dépôt
        (AGENTS.md lorsqu’il est présent). Vérifie la couverture de tests,
        la cohérence de la documentation et l’absence de fuite de secrets.
        Recherche les régressions, notamment pour les specs mono-écran
        (canvas) et multi-écrans (screens).
        Pour chaque correction demandée, indique le fichier concerné,
        le risque et un exemple concret.
  blocked:
    status: Blocked
    comment: true
polling:
  interval_ms: 30000
workspace:
  # Source absolue : le service a pour répertoire /srv/meloetta.
  source: /srv/smeargle
  root: /tmp/meloetta-workspaces-smeargle
agent:
  kind: codex
  fallback: [grok]
  max_concurrent_agents: 2
  max_turns: 1
  max_retry_backoff_ms: 300000
  max_consecutive_failures: 5
codex:
  command: codex app-server
  read_timeout_ms: 5000
  turn_timeout_ms: 3600000
  stall_timeout_ms: 300000
grok:
  reasoning_effort: low
  permission_mode: bypassPermissions
  sandbox: workspace
---

Tu travailles sur le ticket **{{ issue.identifier }} — {{ issue.title }}** dans sa copie de travail isolée de Smeargle.

{% if issue.description %}
## Demande du ticket

{{ issue.description }}
{%- if issue.attachments.size > 0 %}

## Images du ticket

Ces fichiers sont dans la copie de travail. Utilise-les à la place des URL distantes.
{%- for image in issue.attachments %}
- {% if image.status == "available" %}`{{ image.path }}`{% else %}indisponible{% endif %} — {{ image.filename }}{% if image.alt != "" %} — {{ image.alt }}{% endif %}{% if image.media != "" %} ({{ image.media }}){% endif %}{% if image.reason != "" %} — {{ image.reason }}{% endif %}
{%- endfor %}
{%- endif %}
{% endif %}

{% if review_label or review_status %}
## Retours de revue

Appelle `github_review_feedback` avec un objet vide au début de la tentative.
Un résultat avec une PR indique une publication existante sur la branche du ticket.
Lis les demandes et les fils non résolus, en tenant compte du SHA, des dates et du
travail déjà présent dans la copie. Traite uniquement les demandes encore applicables
dans le périmètre du ticket et cite les liens utiles dans le compte rendu.
Si l’outil indique une PR fermée, fusionnée ou hors périmètre, rapporte le blocage
et termine la tentative avant toute publication.

À la reprise après un verdict automatique `changes_requested`, lis aussi les
observations transmises par Meloetta. Corrige les problèmes encore applicables
et relance les vérifications avant de publier un nouveau commit sur la même PR.
{% endif %}

## Conventions et vérifications

1. **Périmètre** : garde les modifications propres, rétrocompatibles avec les specs mono-écran (`canvas:`) et multi-écrans (`screens:`).
2. **Documentation** : si tu modifies la CLI, le schéma du mini-DSL ou le protocole, mets à jour `README.md` et `skills/smeargle/SKILL.md` dans le même changement.
3. **Packaging Nix** : indexe tout nouveau fichier suivi par Git (`git add`) si tu testes `nix build`, et préserve `package-lock.json` à jour si les dépendances changent.
4. **Vérifications avant publication** :
   ```sh
   npm ci --ignore-scripts || npm install
   npm run typecheck
   npm run build
   node dist/cli.js preset
   node dist/cli.js render examples/sample.yaml --out /tmp/smeargle-check-single
   node dist/cli.js render examples/multi-screen.yaml --out /tmp/smeargle-check-multi
   ```
5. Commite tes changements proprement avant de terminer la tentative (ne laisse pas de dossier `runs/` temporaire suivi par Git).

## Passage en revue

Après publication avec `github_publish`, appelle `github_handoff` avec le SHA
du commit publié. Si l’outil renvoie `automatic_review_pending`, termine la
tentative sans rappeler l’outil. Meloetta lancera la revue automatique avant
la remise humaine en `In Review`.
