# Mode opératoire des deux démonstrations

Ce document décrit, étape par étape, comment préparer puis dérouler les deux démonstrations de la soutenance :

- **Démo 1 :** le même pipeline CI/CD sur GitHub Actions et sur GitLab CI, avec une régression bloquée ;
- **Démo 2 :** le même scénario métier sur RabbitMQ puis sur Kafka.

Le déroulé global de la soutenance et les questions probables sont dans [soutenance.md](soutenance.md).
Toutes les commandes sont à lancer dans **Windows PowerShell**, depuis le dossier du projet.

## 1. Prérequis (une seule fois, sur le poste de démonstration)

| Élément        | Vérification                                            | Résultat attendu                 |
| -------------- | ------------------------------------------------------- | -------------------------------- |
| Git            | `git --version`                                         | Un numéro de version             |
| Node.js 26     | `node --version`                                        | `v26.x`                          |
| Docker Desktop | Lancé, puis `docker version`                            | Une section `Server` sans erreur |
| Accès GitHub   | Compte membre du dépôt `Enraya/collector-shop`          | Droit de pousser une branche     |
| Accès GitLab   | Compte membre du projet `YanisRem/collector-shop`       | Droit de pousser une branche     |
| CLI GitHub     | Facultatif : `gh --version` (sinon, passer par le site) | Un numéro de version             |

Récupérer le projet et brancher les deux plateformes :

```powershell
git clone https://github.com/Enraya/collector-shop.git
```

```powershell
cd collector-shop; git remote add gitlab https://gitlab.com/YanisRem/collector-shop.git
```

```powershell
npm.cmd ci
```

`npm.cmd ci` installe aussi les hooks Git (contrôle du message de commit, du format et du nom de branche).

## 2. La veille

### 2.1 Construire les images et vérifier la pile

Le premier lancement construit les images : compter 3 à 5 minutes.

```powershell
npm.cmd run demo:rabbitmq
```

```powershell
npm.cmd run e2e
```

Résultat attendu : une série de lignes `✔` puis `Scénario de bout en bout réussi`.

Faire de même avec Kafka, pour télécharger ses images à l'avance :

```powershell
npm.cmd run demo:down; npm.cmd run demo:kafka
```

```powershell
npm.cmd run e2e
```

```powershell
npm.cmd run demo:down
```

### 2.2 Préparer le plan B

En cas de réseau défaillant à l'école :

- capturer les pages des pipelines rouges (étape 3.2) dès qu'ils sont terminés ;
- enregistrer une vidéo de la démo 2 complète (Xbox Game Bar : `Windows + Alt + R`).

## 3. Le jour J, 30 minutes avant

### 3.1 Remettre la pile à zéro

Les données de démonstration sont en mémoire : un redémarrage efface les notifications et les alertes laissées par les
tests de la veille.

```powershell
npm.cmd run demo:down; npm.cmd run demo:rabbitmq
```

### 3.2 Lancer les pipelines rouges

Les pipelines durent 3 à 5 minutes : ils doivent être lancés **avant le début de la présentation**.

Le scénario : un développeur « simplifie » la règle anti-fraude et casse sans le voir la détection des prix d'appât
(une baisse de plus de 90 %). Les tests doivent bloquer cette régression.

1. Créer la branche :

   ```powershell
   git switch develop; git pull; git switch -c feature/demo-rouge
   ```

2. Ouvrir `services/fraud/src/rules.ts`. À la ligne 42, retirer le signe moins devant `variation` :

   | Avant                                       | Après                                      |
   | ------------------------------------------- | ------------------------------------------ |
   | `} else if (-variation >= rules.maxDrop) {` | `} else if (variation >= rules.maxDrop) {` |

3. Valider avec un message conforme à Conventional Commits (sinon le hook refuse le commit) :

   ```powershell
   git commit -am "fix(fraud): simplifie le calcul de la baisse de prix"
   ```

4. Pousser sur les deux plateformes :

   ```powershell
   git push -u origin feature/demo-rouge; git push gitlab feature/demo-rouge
   ```

5. Ouvrir la pull request vers `develop` (ou depuis le site GitHub, bouton « Compare & pull request ») :

   ```powershell
   gh pr create --base develop --title "fix(fraud): simplifie le calcul de la baisse de prix" --body "Démonstration : régression volontaire."
   ```

6. Revenir sur `develop` pour la démo 2, qui doit tourner avec le code correct :

   ```powershell
   git switch develop
   ```

Résultat attendu après 5 minutes :

| Plateforme | Job en échec            | Jobs ignorés (non lancés)                     | Jobs au vert                       |
| ---------- | ----------------------- | --------------------------------------------- | ---------------------------------- |
| GitHub     | « Tests et couverture » | « Tests de bout en bout » (rabbitmq et kafka) | Qualité, sécurité, Gitflow, k8s    |
| GitLab     | `tests`                 | Étape `e2e` (rabbitmq et kafka)               | Étape `quality`, scans de sécurité |

### 3.3 Ouvrir les onglets

Dans cet ordre, dans le navigateur :

1. la pull request GitHub, onglet **Checks** ;
2. https://gitlab.com/YanisRem/collector-shop/-/pipelines ;
3. https://github.com/Enraya/collector-shop/security/code-scanning (résultats CodeQL) ;
4. http://localhost:15672 (console RabbitMQ, identifiant `collector`, mot de passe `collector-dev`).

Ouvrir aussi un terminal PowerShell dans le dossier du projet, police agrandie (`Ctrl + molette`).

## 4. Démo 1 : GitHub Actions et GitLab CI (5 minutes)

| Étape | Action                                                    | Ce que le jury voit                                           | Ce qu'il faut dire                                                                                             |
| ----- | --------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1     | Montrer `.github/workflows/ci.yml` puis `.gitlab-ci.yml`  | Deux fichiers qui enchaînent les mêmes contrôles              | Mêmes contrôles, organisation différente : plusieurs workflows d'un côté, un fichier à étapes de l'autre       |
| 2     | Onglet de la pull request, section Checks                 | « Tests et couverture » en rouge                              | Un développeur a modifié la règle anti-fraude ; un test unitaire détecte la régression                         |
| 3     | Ouvrir le job en échec, descendre jusqu'au test           | Le test « détecte un prix d'appât » échoue                    | Le test décrit la règle métier : une baisse de plus de 90 % est suspecte                                       |
| 4     | Revenir à la pull request, bas de page                    | Le bouton de fusion est bloqué                                | La protection de `develop` exige que tous les contrôles soient verts : la régression ne passe pas              |
| 5     | Montrer les jobs de bout en bout                          | Ils sont ignorés, pas lancés                                  | Inutile de démarrer toute la pile si les tests unitaires échouent : on échoue vite et on économise des minutes |
| 6     | Onglet GitLab, ouvrir le pipeline de `feature/demo-rouge` | Le graphe par étapes, `tests` en rouge, l'étape `e2e` ignorée | Même commit, même verdict sur l'autre plateforme                                                               |
| 7     | Dans GitLab, onglet **Tests** du pipeline                 | Le test en échec, affiché nativement                          | GitLab lit les rapports JUnit et la couverture sans extension                                                  |
| 8     | Montrer les jobs `semgrep-sast` et `secret_detection`     | Les scans de sécurité intégrés                                | Deux lignes `include` suffisent ; sur GitHub, il a fallu assembler CodeQL et gitleaks                          |
| 9     | Comparer la durée du job `tests` sur les deux plateformes | GitLab nettement plus lent                                    | GitLab lance Docker dans Docker pour les tests d'intégration : c'est le coût de l'isolation                    |
| 10    | Onglet Security de GitHub                                 | Les résultats CodeQL                                          | Gratuit pour un dépôt public                                                                                   |
| 11    | Slide de la matrice CI/CD                                 | 72 contre 81                                                  | GitLab CI recommandé : sécurité intégrée, souveraineté, petite équipe                                          |

## 5. Démo 2 : RabbitMQ et Kafka (4 minutes 30)

Pile RabbitMQ déjà démarrée (étape 3.1). Les prix sont en **centimes** : `120000` vaut 1 200 €.
Les en-têtes `x-seller-id`, `x-user-id` et `x-role` simulent l'identité ; en production, la passerelle les déduit du
jeton d'authentification.

### 5.1 RabbitMQ (1 minute 30)

1. Lister le catalogue :

   ```powershell
   Invoke-RestMethod http://localhost:8080/api/catalog/articles | Format-Table id, title, price, sellerId
   ```

   Résultat attendu : trois articles, dont `a2` (baskets, 120000, `seller-2`).

2. Le vendeur `seller-2` baisse le prix de ses baskets à 990 € :

   ```powershell
   Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a2/price -Headers @{ 'x-seller-id' = 'seller-2' } -ContentType 'application/json' -Body '{"price": 99000}'
   ```

3. L'acheteur intéressé a reçu une notification :

   ```powershell
   Invoke-RestMethod http://localhost:8080/api/notifications/users/buyer-1/notifications -Headers @{ 'x-user-id' = 'buyer-1' } | Format-Table message
   ```

   Résultat attendu : « Le prix de « Baskets Air Jordan 1 Chicago 1985 » a baissé : 1 200,00 € → 990,00 € ».

4. Le vendeur `seller-1` fixe un prix d'appât sur sa figurine (450 € ramenés à 20 €) :

   ```powershell
   Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a1/price -Headers @{ 'x-seller-id' = 'seller-1' } -ContentType 'application/json' -Body '{"price": 2000}'
   ```

5. La détection de fraude a levé une alerte :

   ```powershell
   Invoke-RestMethod http://localhost:8080/api/fraud/alerts -Headers @{ 'x-role' = 'admin' } | Format-Table reason, oldPrice, newPrice, variationPercent
   ```

   Résultat attendu : une ligne `bait-price`, 45000, 2000, -96.

6. Console RabbitMQ (http://localhost:15672) :
   - onglet **Exchanges** : `collector.events` (type topic) et `collector.events.dlx` pour les rejets ;
   - onglet **Queues** : une file par service (`notification.article.price-changed`, `fraud.article.price-changed`) et leur
     file des rejets (`.dead`).

   À dire : le broker distribue une copie à chaque service ; un message traité est supprimé.

**Facultatif, point sécurité (20 secondes) :** un vendeur ne peut pas modifier l'article d'un autre.

```powershell
Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a2/price -Headers @{ 'x-seller-id' = 'seller-1' } -ContentType 'application/json' -Body '{"price": 1}'
```

Résultat attendu : une erreur `403 Forbidden` en rouge dans le terminal. C'est voulu.

### 5.2 Bascule vers Kafka (1 minute 30)

```powershell
npm.cmd run demo:down; npm.cmd run demo:kafka
```

Le redémarrage prend environ une minute. Pendant ce temps, montrer la slide « Deux modèles : des files ou un journal » et
expliquer la différence : RabbitMQ distribue puis supprime, Kafka conserve un journal que chaque service lit à son rythme.

À dire : le code des services n'a pas changé ; seul le fichier `compose/kafka.env` remplace `compose/rabbitmq.env`.

### 5.3 Kafka (1 minute)

1. Rejouer les commandes 2 à 5 de l'étape 5.1 : mêmes résultats.
2. Kafka UI (http://localhost:8081) :
   - **Topics** : `collector.article.price-changed`, ses 3 partitions, onglet **Messages** pour voir les événements conservés ;
   - **Consumers** : les groupes `notification` et `fraud`, chacun avec sa propre position de lecture (offset).

### 5.4 La différence qui compte (30 secondes)

Montrer la slide de la matrice des brokers. À dire : le test de contrat « un nouveau service relit l'historique » passe
sur Kafka ; sur RabbitMQ, un nouveau service ne reçoit que les événements futurs. D'où la recommandation : RabbitMQ pour
la V1, Kafka quand la V2 exploitera le parcours du catalogue.

## 6. Après la soutenance

Fermer la pull request sans la fusionner ; l'option `--delete-branch` supprime aussi la branche sur GitHub et sur le
poste. Supprimer ensuite la branche sur GitLab :

```powershell
gh pr close feature/demo-rouge --delete-branch
```

```powershell
git push gitlab --delete feature/demo-rouge
```

```powershell
npm.cmd run demo:down
```

## 7. Dépannage

| Symptôme                                                            | Cause probable                                 | Solution                                                                     |
| ------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------- |
| `error during connect` ou `docker` introuvable                      | Docker Desktop n'est pas démarré               | Lancer Docker Desktop, attendre l'icône verte, relancer la commande          |
| `Bind for 0.0.0.0:8080 failed: port is already allocated`           | Une autre application utilise le port          | Fermer l'application ou la pile précédente : `npm.cmd run demo:down`         |
| `demo:kafka` s'arrête sur un conteneur `unhealthy`                  | Kafka est lent à démarrer                      | Relancer `npm.cmd run demo:kafka` : les conteneurs déjà prêts sont conservés |
| La notification n'apparaît pas tout de suite                        | Traitement asynchrone                          | Relancer la commande de lecture après deux secondes                          |
| Plusieurs alertes ou notifications inattendues                      | Données laissées par un essai précédent        | Remettre à zéro : `npm.cmd run demo:down` puis relancer la pile              |
| Le commit est refusé                                                | Message non conforme ou mauvais nom de branche | Reprendre le message `fix(fraud): ...` et la branche `feature/demo-rouge`    |
| Le pipeline GitLab ne démarre pas                                   | Quota de minutes épuisé ou compte non vérifié  | Passer au plan B (captures du pipeline)                                      |
| `Invoke-RestMethod : Impossible de se connecter au serveur distant` | Pile arrêtée ou encore en démarrage            | Vérifier avec `docker compose ps`, attendre que tout soit `healthy`          |
