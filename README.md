# Collector.shop

Tranche verticale de la plateforme Collector.shop (projet CESI MAALSI, bloc « Superviser et assurer le développement
des applications logicielles ») : des microservices TypeScript derrière un reverse proxy, reliés par un broker de
messages interchangeable (RabbitMQ ou Kafka).

## Architecture

```
               http://localhost:8080
                        │
             ┌──────────▼──────────┐
             │  Nginx (gateway)    │  seul point d'entrée : routage, limitation de débit,
             └──┬───────┬───────┬──┘  en-têtes de sécurité, identifiant de requête
   /api/catalog │       │       │ /api/fraud
        ┌───────▼──┐ ┌──▼───────────────┐ ┌──▼──────┐
        │ catalog  │ │ notification     │ │ fraud   │
        └────┬─────┘ └──▲───────────────┘ └──▲──────┘
             │ publie   │ consomme           │ consomme
             │          │ /api/notifications │
        ┌────▼──────────┴────────────────────┴────┐
        │  Broker : RabbitMQ  OU  Kafka            │  événement article.price-changed
        └──────────────────────────────────────────┘
```

| Composant      | Rôle                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `gateway`      | Reverse proxy Nginx (image non root), seul port exposé                                  |
| `catalog`      | Articles et prix ; publie `article.price-changed` quand un vendeur modifie un prix      |
| `notification` | Notifie les acheteurs qui suivent l'article                                             |
| `fraud`        | Détecte les hausses anormales et les prix d'appât ; alertes consultables en back-office |
| `messaging`    | Package partagé : contrat des événements et adaptateurs RabbitMQ / Kafka                |

Hors périmètre de la démo (présents dans les schémas d'architecture) : base de données par service, authentification
(Keycloak), paiement, interface web. L'identité (`x-seller-id`, `x-user-id`, `x-role`) est simulée par des en-têtes ;
en production, la passerelle les déduit du jeton d'authentification et refuse ceux envoyés par le client.

## Prérequis

- Node 26 (`.nvmrc`)
- Docker Desktop (tests d'intégration et démo)

```powershell
npm.cmd ci
npm.cmd run check
```

## Lancer la démo

```powershell
npm.cmd run demo:rabbitmq
npm.cmd run e2e
npm.cmd run demo:down
```

```powershell
npm.cmd run demo:kafka
npm.cmd run e2e
npm.cmd run demo:down
```

| URL                    | Contenu                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| http://localhost:8080  | API via la passerelle                                             |
| http://localhost:15672 | Console RabbitMQ (profil rabbitmq, `collector` / `collector-dev`) |
| http://localhost:8081  | Kafka UI (profil kafka)                                           |

Exemples :

```powershell
Invoke-RestMethod http://localhost:8080/api/catalog/articles
Invoke-RestMethod -Method Patch http://localhost:8080/api/catalog/articles/a2/price -Headers @{ 'x-seller-id' = 'seller-2' } -ContentType 'application/json' -Body '{"price": 99000}'
Invoke-RestMethod http://localhost:8080/api/notifications/users/buyer-1/notifications -Headers @{ 'x-user-id' = 'buyer-1' }
Invoke-RestMethod http://localhost:8080/api/fraud/alerts -Headers @{ 'x-role' = 'admin' }
```

## Tests

| Commande                   | Contenu                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| `npm run test`             | Tests unitaires (sans Docker)                                    |
| `npm run test:integration` | Tests de contrat sur de vrais brokers (Testcontainers, Docker)   |
| `npm run test:coverage`    | Les deux, avec seuil de couverture à 80 %                        |
| `npm run e2e`              | Scénario de bout en bout à travers la passerelle (pile démarrée) |

## Organisation

- `packages/` : librairies partagées
- `services/` : microservices
- `gateway/` : configuration Nginx
- Gitflow et Conventional Commits : voir `CONTRIBUTING.md`

## Documentation

| Document                                               | Contenu                                                                |
| ------------------------------------------------------ | ---------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                   | Architecture physique cible, tranche implémentée, choix techniques     |
| [DevSecOps et tests](docs/devsecops.md)                | Cycle de vie, place des tests dans le pipeline, problèmes détectés     |
| [Comparaison CI/CD](docs/comparaison-ci-cd.md)         | GitHub Actions et GitLab CI : mesures, forces, limites, recommandation |
| [Comparaison des brokers](docs/comparaison-brokers.md) | RabbitMQ et Kafka : modèles, démonstration, recommandation             |
| [Kubernetes](docs/kubernetes.md)                       | Composants de l'orchestrateur, déploiement, sécurité                   |
| [Soutenance](docs/soutenance.md)                       | Déroulé minuté, préparation, scripts des deux démos, questions         |
