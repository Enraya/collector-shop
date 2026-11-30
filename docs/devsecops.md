# Cycle de vie DevSecOps et tests dans le pipeline

## 1. Le cycle de vie

La sécurité n'est pas une étape finale : chaque phase du cycle a ses propres contrôles, automatisés autant que possible.
Le cycle est une boucle : ce que la supervision révèle en production alimente la planification suivante.

```mermaid
flowchart LR
  plan[1. Planifier<br/>besoins, analyse de risques,<br/>exigences de sécurité]
  code[2. Coder<br/>revue de code, hooks Git,<br/>règles de lint typées]
  build[3. Construire<br/>compilation, images durcies,<br/>dépendances vérifiées]
  test[4. Tester<br/>unitaires, intégration,<br/>SAST, secrets, dépendances]
  release[5. Livrer<br/>version, CHANGELOG,<br/>scan de l'image avant publication]
  deploy[6. Déployer<br/>Kubernetes durci,<br/>configuration validée]
  operate[7. Exploiter<br/>sauvegardes, correctifs,<br/>gestion des secrets]
  monitor[8. Superviser<br/>journaux, métriques, alertes,<br/>détection d'incidents]

  plan --> code --> build --> test --> release --> deploy --> operate --> monitor
  monitor -- retours, incidents, vulnérabilités --> plan
```

| Phase      | Objectif                                  | Mis en place dans le projet                                                                               |
| ---------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Planifier  | Définir les besoins et les risques        | Exigences du sujet ; scopes de commits par service ; Gitflow                                              |
| Coder      | Écrire du code relu et homogène           | ESLint typé, Prettier, hooks Husky, Conventional Commits, pull request obligatoire                        |
| Construire | Produire un artefact fiable et minimal    | Build TypeScript, image multi-étapes non root, npm retiré de l'image, actions épinglées                   |
| Tester     | Vérifier le fonctionnement et la sécurité | Voir section 2                                                                                            |
| Livrer     | Versionner et publier sans régression     | release-please (version par service), image scannée par Trivy avant publication                           |
| Déployer   | Déployer une configuration sûre           | Manifestes Kubernetes validés (kubeconform) et scannés (Trivy), Pod Security « restricted »               |
| Exploiter  | Maintenir le système à jour               | Dependabot (npm, actions, images Docker), scan de sécurité hebdomadaire                                   |
| Superviser | Détecter les anomalies et les incidents   | Journaux JSON structurés avec identifiant de requête ; sondes de santé (à compléter : métriques, alertes) |

## 2. Les tests et leur place dans le pipeline

```mermaid
flowchart LR
  subgraph poste[Poste du développeur]
    h1[pre-commit<br/>lint, format]
    h2[commit-msg<br/>Conventional Commits]
    h3[pre-push<br/>nom de branche]
  end

  subgraph ci[Intégration continue : chaque pull request]
    q[Qualité<br/>lint, format, types, build]
    u[Tests unitaires<br/>+ couverture ≥ 80 %]
    i[Tests d'intégration<br/>contrat sur vrais brokers]
    s[Sécurité<br/>SAST, secrets, dépendances,<br/>configuration, images]
    e[Tests de bout en bout<br/>pile complète, 2 brokers]
  end

  subgraph cd[Avant et après mise en production]
    p[Performance et charge]
    d[Sécurité dynamique<br/>DAST]
    a[Accessibilité<br/>RGAA]
    sm[Tests de fumée<br/>après déploiement]
  end

  poste --> ci --> cd
```

| Type de test                           | Ce qu'il vérifie                                                        | Place dans le pipeline    | Statut    |
| -------------------------------------- | ----------------------------------------------------------------------- | ------------------------- | --------- |
| Analyse statique (lint)                | Erreurs détectables sans exécuter le code (promesses oubliées, types)   | Poste (pre-commit) et CI  | En place  |
| Unitaires                              | Chaque fonction isolément (règles de fraude, validation des événements) | CI, à chaque pull request | En place  |
| Couverture de code                     | Part du code exercée par les tests (seuil bloquant à 80 %)              | CI                        | En place  |
| Intégration / contrat                  | Le même comportement sur RabbitMQ et sur Kafka réels                    | CI (conteneurs jetables)  | En place  |
| Bout en bout                           | Le scénario métier complet à travers la passerelle                      | CI, sur les deux brokers  | En place  |
| SAST                                   | Failles dans le code source (injection, données non validées)           | CI                        | En place  |
| Détection de secrets                   | Mots de passe ou clés commités, y compris dans l'historique             | CI                        | En place  |
| Analyse des dépendances                | Vulnérabilités connues dans les librairies                              | CI et chaque semaine      | En place  |
| Scan des images et de la configuration | Vulnérabilités système, mauvaises pratiques Docker et Kubernetes        | CI et avant publication   | En place  |
| Performance et charge                  | Temps de réponse et tenue en charge (pics après une campagne marketing) | Environnement de recette  | À prévoir |
| DAST                                   | Failles exploitables sur l'application en fonctionnement                | Environnement de recette  | À prévoir |
| Accessibilité                          | Conformité RGAA (exigence d'accessibilité du sujet)                     | CI (front) et recette     | À prévoir |
| Tests de fumée                         | Le déploiement a réussi et les parcours critiques répondent             | Après chaque déploiement  | À prévoir |

**Le principe :** plus un test est rapide et bon marché, plus il intervient tôt. Un problème trouvé sur le poste coûte
quelques secondes ; le même problème trouvé en production coûte un incident.

## 3. Ce que les contrôles ont réellement détecté pendant le projet

| Contrôle                                 | Problème détecté                                                                       | Correction                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Tests unitaires                          | Fastify acceptait `"100"` pour un prix et ignorait silencieusement les champs inconnus | Validation stricte : la requête est refusée               |
| Trivy (image)                            | 6 vulnérabilités HIGH dans npm, embarqué par l'image Node mais inutile à l'exécution   | npm retiré de l'image finale                              |
| Test de durcissement (lecture seule)     | Nginx ne démarrait pas sans pouvoir écrire ses fichiers temporaires                    | Fichiers temporaires redirigés vers `/tmp`                |
| Bout en bout en CI (Kafka)               | Trois services créaient le même topic en même temps au démarrage                       | Création idempotente et nouvelles tentatives de connexion |
| Veille sur la chaîne d'approvisionnement | Tags d'une action GitHub populaire réécrits par des attaquants (2026)                  | Actions épinglées par empreinte de commit                 |

Chacun de ces problèmes aurait atteint la production sans le contrôle correspondant.
