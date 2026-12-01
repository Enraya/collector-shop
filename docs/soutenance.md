# Scénario de soutenance

Format imposé : 20 minutes de présentation, dont au moins 10 minutes de démonstration, puis 15 minutes de questions.
Les durées ci-dessous sont indicatives : à ajuster lors des répétitions.

Les parties marquées **(groupe)** relèvent du travail collectif et ne sont pas couvertes par ce dépôt : organisation,
attributs de qualité, métiers, politique de sécurité, retour d'expérience.

## Déroulé

| Temps         | Partie                                                           | Support                                                                           |
| ------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 0:00 à 1:30   | Organisation du groupe, rôles, outils collaboratifs **(groupe)** | Diapositive                                                                       |
| 1:30 à 3:30   | Attributs de qualité **(groupe)** et cycle DevSecOps             | Diapositive + [devsecops.md](devsecops.md), section 1                             |
| 3:30 à 4:30   | Métiers et interactions **(groupe)**                             | Diapositive                                                                       |
| 4:30 à 5:30   | Architecture physique                                            | [architecture.md](architecture.md), section 1                                     |
| 5:30 à 10:30  | **Démo 1 : GitHub Actions et GitLab CI**                         | Navigateur + [comparaison-ci-cd.md](comparaison-ci-cd.md)                         |
| 10:30 à 15:00 | **Démo 2 : RabbitMQ et Kafka**                                   | Terminal, consoles des brokers + [comparaison-brokers.md](comparaison-brokers.md) |
| 15:00 à 16:30 | Orchestrateur et tests dans le pipeline                          | [kubernetes.md](kubernetes.md), [devsecops.md](devsecops.md) section 2            |
| 16:30 à 18:30 | Politique de sécurité **(groupe)**                               | Diapositive + [devsecops.md](devsecops.md) section 3 comme preuves                |
| 18:30 à 20:00 | Retour d'expérience et axes d'amélioration **(groupe)**          | Diapositive                                                                       |

## Préparation (la veille et 15 minutes avant)

1. Docker Desktop lancé, images déjà construites : `npm.cmd run demo:rabbitmq` puis `npm.cmd run e2e` une fois.
2. **Avant de commencer la présentation**, préparer les pipelines qui tourneront pendant la démo :
   - une branche `feature/demo-rouge` qui introduit une régression dans la règle anti-fraude, poussée sur GitHub et
     GitLab (procédure détaillée dans [modop-demos.md](modop-demos.md)) ;
   - une pull request GitHub ouverte depuis cette branche.
     Les pipelines durent 3 à 5 minutes : lancés au début de la soutenance, ils seront terminés à la démo.
3. Onglets ouverts dans le navigateur :
   - la pull request GitHub (onglet Checks) ;
   - https://gitlab.com/YanisRem/collector-shop/-/pipelines ;
   - http://localhost:15672 (console RabbitMQ, `collector` / `collector-dev`) ;
   - l'onglet Security du dépôt GitHub (résultats CodeQL).
4. Un terminal PowerShell ouvert dans le dossier du projet, avec les commandes ci-dessous prêtes.
5. **Plan B** si le réseau de l'école est défaillant : captures d'écran des pipelines et enregistrement vidéo de la démo 2.

## Démo 1 : GitHub Actions et GitLab CI (5 minutes)

1. **Le même pipeline sur les deux plateformes** (1 min) : montrer `.github/workflows/ci.yml` puis `.gitlab-ci.yml`.
   Message : mêmes contrôles, organisation différente (plusieurs workflows contre un fichier à étapes).
2. **Pipeline rouge sur GitHub** (1 min 30) : la pull request de `feature/demo-rouge`.
   - Le job « Tests et couverture » échoue : le test « détecte un prix d'appât » repère la régression.
   - Les tests de bout en bout ne sont même pas lancés : le pipeline échoue vite.
   - Le bouton de fusion est bloqué : la protection de branche exige les 15 contrôles.
   - L'onglet Security montre l'analyse CodeQL.
3. **Pipeline sur GitLab** (1 min 30) : le même commit.
   - Le graphe du pipeline par étapes ; la couverture affichée nativement ; les jobs SAST et détection de secrets
     ajoutés par deux lignes `include`.
   - Les durées plus longues des jobs Docker : expliquer Docker-in-Docker.
4. **Synthèse** (1 min) : tableau de [comparaison-ci-cd.md](comparaison-ci-cd.md), section 2, puis la recommandation.

## Démo 2 : RabbitMQ et Kafka (4 minutes 30)

Pile RabbitMQ déjà démarrée. Les identités sont simulées par des en-têtes (expliquer : en production, la passerelle les
déduit du jeton d'authentification).

```powershell
Invoke-RestMethod http://localhost:8080/api/catalog/articles | Format-Table id, title, price, sellerId
```

```powershell
Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a2/price -Headers @{ 'x-seller-id' = 'seller-2' } -ContentType 'application/json' -Body '{"price": 99000}'
```

```powershell
Invoke-RestMethod http://localhost:8080/api/notifications/users/buyer-1/notifications -Headers @{ 'x-user-id' = 'buyer-1' } | Format-Table message
```

```powershell
Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a1/price -Headers @{ 'x-seller-id' = 'seller-1' } -ContentType 'application/json' -Body '{"price": 2000}'
```

```powershell
Invoke-RestMethod http://localhost:8080/api/fraud/alerts -Headers @{ 'x-role' = 'admin' } | Format-Table reason, oldPrice, newPrice, variationPercent
```

1. **RabbitMQ** (1 min 30) : les commandes ci-dessus, puis la console RabbitMQ : l'exchange `collector.events`, une file
   par service, les files des rejets.
2. **Bascule vers Kafka** (1 min 30) : pendant le redémarrage, présenter la différence de modèle (schéma de
   [comparaison-brokers.md](comparaison-brokers.md)).

   ```powershell
   npm.cmd run demo:down
   ```

   ```powershell
   npm.cmd run demo:kafka
   ```

   Même code, seul le fichier d'environnement change.

3. **Kafka** (1 min) : rejouer les commandes, puis http://localhost:8081 (Kafka UI) : le topic, ses 3 partitions, les
   positions de lecture des groupes `notification` et `fraud`.
4. **La différence qui compte** (30 s) : le test de contrat « un nouveau service relit l'historique » passe sur Kafka et
   son inverse sur RabbitMQ. Conclure avec la recommandation (RabbitMQ en V1, Kafka pour les recommandations V2).

## Questions probables du jury

| Question                                          | Éléments de réponse                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Pourquoi des microservices pour une start-up ?    | Évolutivité exigée (enchères, ventes en direct), outil anti-fraude interchangeable ; coût : exploitation plus lourde |
| Que se passe-t-il si le broker tombe ?            | Les services réessaient la connexion ; RabbitMQ et Kafka persistent les messages sur disque                          |
| Comment empêchez-vous l'usurpation des en-têtes ? | En production, la passerelle les supprime et les recrée à partir du jeton validé                                     |
| Pourquoi 80 % de couverture ?                     | Seuil courant ; la couverture mesure le code exécuté, pas la qualité des tests                                       |
| Comment gérez-vous les secrets ?                  | Jamais dans le code (gitleaks) ; secrets Kubernetes en démo, coffre-fort en production                               |
| Pourquoi épingler les actions par empreinte ?     | Un tag peut être réécrit par un attaquant (incident de 2026) ; une empreinte ne peut pas l'être                      |
