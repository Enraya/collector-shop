# Comparaison CI/CD : GitHub Actions et GitLab CI

Le même pipeline a été implémenté sur les deux plateformes, avec les mêmes contrôles :

- GitHub Actions : `.github/workflows/` sur https://github.com/Enraya/collector-shop
- GitLab CI : `.gitlab-ci.yml` sur https://gitlab.com/YanisRem/collector-shop

## 1. Mesures réelles (30/11/2026, runners partagés gratuits)

| Étape                                | GitHub Actions   | GitLab CI           | Explication de l'écart                                  |
| ------------------------------------ | ---------------- | ------------------- | ------------------------------------------------------- |
| Qualité (lint, format, types, build) | 25 à 54 s        | 54 s                | Comparable                                              |
| Tests unitaires et d'intégration     | environ 1 min    | 1 min 43            | GitLab démarre un démon Docker dédié (Docker-in-Docker) |
| Analyse statique du code             | CodeQL : 1 min   | Semgrep : 40 s      | Outils différents                                       |
| Détection de secrets                 | gitleaks : 10 s  | 13 s                | Comparable                                              |
| Scan des 3 images                    | environ 40 s     | environ 1 min 30    | Docker-in-Docker                                        |
| Bout en bout RabbitMQ / Kafka        | 1 min / 1 min 15 | 1 min 55 / 2 min 16 | Docker-in-Docker                                        |

## 2. Forces, faiblesses et limites

| Critère                            | GitHub Actions                                                                           | GitLab CI                                                                          |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Configuration                      | Plusieurs fichiers YAML, un par workflow                                                 | Un seul fichier `.gitlab-ci.yml`, organisé en étapes (stages)                      |
| Docker dans les jobs               | Disponible directement sur la machine du runner                                          | Via Docker-in-Docker : plus lent ; le démon ne voit pas les fichiers du job        |
| Écosystème                         | Très riche (Marketplace), mais chaque action tierce est un risque                        | Moins d'extensions, davantage de fonctions intégrées                               |
| Sécurité intégrée (offre gratuite) | CodeQL gratuit pour les dépôts publics ; le reste est à assembler                        | Templates SAST et détection de secrets activés en deux lignes                      |
| Rapports                           | Couverture via une action communautaire                                                  | Couverture et résultats JUnit affichés nativement                                  |
| Registre d'images                  | GHCR, droits à déclarer dans le workflow                                                 | Registre intégré, identifiants fournis automatiquement                             |
| Gestion des versions               | release-please : version et CHANGELOG par service, clés en main                          | API de changelog et outil de release intégrés, à assembler dans le pipeline        |
| Protection des branches            | Gratuite seulement pour les dépôts publics (sinon GitHub Pro)                            | Branches protégées disponibles dans l'offre gratuite                               |
| Quotas gratuits                    | Illimité pour les dépôts publics ; 12 $ inclus pour les privés (environ 2 000 min Linux) | 400 minutes par mois, y compris pour les projets publics                           |
| Accès                              | Activation d'Actions sur chaque nouveau dépôt                                            | Vérification d'identité obligatoire (téléphone ou carte) pour utiliser les runners |
| Auto-hébergement                   | Runners auto-hébergés possibles, plateforme non installable                              | GitLab entier installable sur ses serveurs (souveraineté des données)              |

## 3. Limites rencontrées pendant le projet

**GitHub Actions**

- Déclarer un bloc `permissions` retire toutes les autres permissions : sur le projet de démonstration de l'outillage, le
  job de contrôle Gitflow ne pouvait plus lire le dépôt privé (« Repository not found »).
- La chaîne d'approvisionnement : les tags d'une action populaire ont été réécrits par des attaquants en 2026. Les actions
  tierces sont donc épinglées par empreinte de commit, ce qui complique leur mise à jour (Dependabot s'en charge).
- La protection des branches a exigé de passer le dépôt en public.

**GitLab CI**

- Docker-in-Docker a imposé trois adaptations : configuration Nginx embarquée dans une image, fichiers transmis aux
  conteneurs par l'entrée standard, hôte Docker indiqué explicitement à Testcontainers.
- Les jobs sont environ deux fois plus lents dès qu'ils utilisent Docker.
- Exécuter la CI GitLab directement sur un dépôt GitHub est réservé à l'offre Premium : le code est poussé sur les deux
  plateformes.

## 4. Recommandation pour Collector.shop

**GitLab CI**, pour trois raisons liées au contexte :

1. **Sécurité de premier plan** (transactions financières) : SAST, détection de secrets et analyse de conteneurs sont
   intégrés et centralisés dans le même outil, sans dépendre d'actions tierces.
2. **Souveraineté** : GitLab peut être auto-hébergé chez un fournisseur français ou européen, cohérent avec les données
   personnelles des acheteurs et vendeurs.
3. **Équipe réduite** (un lead developer, deux développeurs) : une plateforme tout-en-un limite l'outillage à maintenir.

GitHub Actions reste un excellent choix si le projet vise une communauté open source ou a besoin de l'écosystème de la
Marketplace. Pour un projet public, son quota illimité est un vrai avantage.

## 5. Matrice de choix pondérée

Notes de 1 (faible) à 5 (fort). Les poids traduisent les priorités de Collector.shop : sécurité de premier plan,
équipe réduite, données personnelles. Score = somme des (poids × note) / 5.

| Critère                           | Poids | GitHub Actions | GitLab CI | Justification                                                         |
| --------------------------------- | ----- | -------------- | --------- | --------------------------------------------------------------------- |
| Sécurité intégrée                 | 25    | 3              | 5         | GitLab : SAST et secrets en deux lignes ; GitHub : outils à assembler |
| Simplicité pour une petite équipe | 15    | 3              | 5         | Tout-en-un (registre, rapports, sécurité) contre briques séparées     |
| Souveraineté, auto-hébergement    | 15    | 2              | 5         | GitLab installable chez un hébergeur français                         |
| Performance mesurée               | 10    | 5              | 3         | Jobs Docker environ deux fois plus lents en Docker-in-Docker          |
| Coût de l’offre gratuite          | 10    | 5              | 2         | Illimité en public contre 400 minutes par mois                        |
| Écosystème                        | 10    | 5              | 3         | Marketplace très riche                                                |
| Mise en place                     | 10    | 4              | 3         | Vérification d’identité et adaptations Docker-in-Docker côté GitLab   |
| Compétences de l’équipe           | 5     | 4              | 4         | Neutre                                                                |
| **Score sur 100**                 |       | **72**         | **81**    |                                                                       |

Sources des quotas : [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions),
[GitLab compute minutes](https://docs.gitlab.com/ci/pipelines/compute_minutes/).
