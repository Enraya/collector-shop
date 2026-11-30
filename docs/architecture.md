# Architecture de Collector.shop

## 1. Architecture physique cible (macroscopique)

Conformément à la consigne, ce schéma ne nomme aucune technologie : il montre les composants, leurs responsabilités et
leurs interactions. Les choix techniques sont présentés à la section 3.

```mermaid
flowchart TB
  subgraph clients[Clients]
    web[Application web<br/>acheteurs, vendeurs]
    bo[Back-office<br/>administrateurs, modérateurs]
  end

  cdn[Diffusion de contenus statiques<br/>pages, photos d'articles]
  gw[Passerelle d'API<br/>point d'entrée unique, authentification, limitation de débit]
  idp[Fournisseur d'identité<br/>inscription, connexion, rôles]

  subgraph metier[Services métier]
    cat[Catalogue<br/>articles, boutiques, catégories, prix]
    mod[Contrôle des annonces<br/>validation automatique avant mise en ligne]
    ord[Commandes et paiement<br/>commission de 5 %]
    chat[Messagerie<br/>chat acheteur / vendeur, filtrage des coordonnées]
    notif[Notifications<br/>espace personnel, e-mail]
    reco[Recommandations<br/>centres d'intérêt, parcours]
    fraud[Détection de fraude<br/>prix anormaux, vendeurs suspects]
    ads[Publicité ciblée<br/>sites partenaires]
  end

  bus{{Bus d'événements<br/>communication asynchrone entre services}}

  subgraph donnees[Données : une base par service]
    dbcat[(Base catalogue)]
    dbord[(Base commandes)]
    dbchat[(Base messagerie)]
    dbnotif[(Base notifications)]
    files[(Stockage d'objets<br/>photos)]
  end

  subgraph externes[Systèmes externes]
    psp[Prestataire de paiement]
    mail[Service d'envoi d'e-mails]
    fraudext[Outil anti-fraude du marché<br/>option : acheté plutôt que développé]
  end

  web --> cdn
  web --> gw
  bo --> gw
  gw --> idp
  gw --> cat & ord & chat & notif & reco
  cat --> dbcat
  cat --> files
  ord --> dbord
  chat --> dbchat
  notif --> dbnotif
  ord --> psp
  notif --> mail

  cat -- article publié, prix modifié --> bus
  ord -- commande payée --> bus
  bus --> mod & notif & reco & fraud & ads
  mod -- annonce validée ou refusée --> bus
  fraud -. intégration .-> fraudext
```

| Composant              | Responsabilité                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| Passerelle d'API       | Seul point d'entrée : vérifie l'identité, applique la limitation de débit, route vers les services |
| Fournisseur d'identité | Comptes, rôles (acheteur, vendeur, administrateur), jetons d'accès                                 |
| Catalogue              | Articles, boutiques virtuelles, catégories (créées par l'admin), prix et frais de port             |
| Contrôle des annonces  | Vérifie automatiquement chaque annonce avant publication (photos, description, prix)               |
| Commandes et paiement  | Achat, paiement par carte via le prestataire, commission, suivi                                    |
| Messagerie             | Chat acheteur / vendeur, blocage des e-mails et numéros de téléphone, modération                   |
| Notifications          | Nouveaux articles, variations de prix, réglages par acheteur, envoi par e-mail                     |
| Recommandations        | Suggestions selon les centres d'intérêt (V1) puis selon le parcours (V2)                           |
| Détection de fraude    | Analyse les variations de prix et les comportements ; remplaçable par un outil du marché           |
| Bus d'événements       | Découple les services : un producteur ne connaît pas ses consommateurs                             |

**Pourquoi ce découpage :** chaque exigence du sujet qui évoluera (enchères, ventes en direct, analyse des ventes) devient
un nouveau service abonné au bus, sans modification des services existants. L'outil anti-fraude peut être développé ou
acheté : seul le service de détection change.

## 2. Tranche implémentée pour la démonstration

```mermaid
flowchart LR
  client([Client]) --> gw[gateway<br/>Nginx]
  gw -- /api/catalog --> cat[catalog]
  gw -- /api/notifications --> notif[notification]
  gw -- /api/fraud --> fraud[fraud]
  cat -- article.price-changed --> bus{{RabbitMQ<br/>ou Kafka}}
  bus --> notif
  bus --> fraud
```

Le scénario couvre une exigence clé du sujet : une variation de prix est collectée, les acheteurs intéressés sont
notifiés, le composant de détection de fraude reçoit la même information.

## 3. Choix techniques

| Besoin             | Choix pour la démo                         | En production                                               |
| ------------------ | ------------------------------------------ | ----------------------------------------------------------- |
| Langage, framework | TypeScript, Node 26, Fastify               | Identique                                                   |
| Passerelle         | Nginx (image non root)                     | Ingress ou passerelle d'API managée, avec TLS               |
| Bus d'événements   | RabbitMQ **ou** Kafka (comparés)           | Voir [comparaison des brokers](comparaison-brokers.md)      |
| Données            | En mémoire                                 | PostgreSQL par service, stockage objet S3                   |
| Identité           | En-têtes simulés (`x-seller-id`, `x-role`) | Keycloak (OpenID Connect), en-têtes posés par la passerelle |
| Orchestration      | docker compose                             | Kubernetes ([manifestes et schéma](kubernetes.md))          |
| Hébergement        | Poste local, runners CI                    | Cloud européen (données personnelles, RGPD)                 |
