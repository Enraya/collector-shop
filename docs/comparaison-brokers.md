# Comparaison des brokers de messages : RabbitMQ et Kafka

## Le besoin

Exigence du sujet : « En cas de variation du prix, l'information doit être collectée. Les acheteurs ayant de l'intérêt
pour cet article doivent en être informés. La notification de changement de prix doit être aussi reçue par un composant
back-office de détection des fraudes. »

Un même événement, plusieurs consommateurs qui ne doivent pas se connaître : c'est le rôle d'un broker de messages.
Le service catalogue publie `article.price-changed` ; les services notification et fraude le reçoivent chacun.

## Deux modèles différents

```mermaid
flowchart LR
  subgraph rmq[RabbitMQ : le broker distribue]
    p1[catalog] --> ex{{exchange<br/>collector.events}}
    ex --> q1[file notification] --> c1[notification]
    ex --> q2[file fraud] --> c2[fraud]
    q1 -. message en échec .-> dl[file des rejets]
  end

  subgraph kfk[Kafka : les consommateurs lisent un journal]
    p2[catalog] --> t[(topic collector.article.price-changed<br/>journal conservé, 3 partitions)]
    t -- position lue : offset 42 --> g1[groupe notification]
    t -- position lue : offset 40 --> g2[groupe fraud]
  end
```

- **RabbitMQ** pousse chaque message dans une file par service, puis le supprime une fois traité (acquitté).
- **Kafka** ajoute chaque message à un journal conservé sur disque. Chaque service mémorise sa position de lecture et
  avance à son rythme.

## Ce que la démonstration montre

Le même code métier tourne sur les deux brokers ; seul un fichier d'environnement change. Les tests de contrat jouent les
mêmes scénarios sur de vrais brokers :

| Scénario                                       | RabbitMQ                                      | Kafka                                               |
| ---------------------------------------------- | --------------------------------------------- | --------------------------------------------------- |
| Diffusion à tous les services abonnés          | Oui                                           | Oui                                                 |
| Message invalide                               | Rejeté vers une file des rejets (consultable) | Ignoré (reste lisible dans le journal)              |
| Un nouveau service arrive après la publication | Ne reçoit **pas** les événements passés       | **Relit tout l'historique**                         |
| Ordre des événements d'un même article         | Garanti dans une file                         | Garanti par partition (clé = identifiant d'article) |

## Avantages, inconvénients, limites

| Critère                           | RabbitMQ                                                  | Kafka                                                                                       |
| --------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Modèle                            | Files de messages, routage riche (topic, headers, fanout) | Journal distribué, partitionné, rejouable                                                   |
| Relecture de l'historique         | Non : un message traité disparaît                         | Oui : utile pour un nouveau service (ex. recommandations V2)                                |
| Gestion des erreurs               | Acquittement par message, file des rejets native          | Pas d'acquittement par message : file des rejets à construire                               |
| Débit                             | Élevé (dizaines de milliers de messages/s)                | Très élevé (centaines de milliers et plus)                                                  |
| Exploitation                      | Simple : un nœud suffit pour démarrer                     | Plus lourde : 3 nœuds minimum pour la tolérance aux pannes                                  |
| Démarrage mesuré (docker compose) | Quelques secondes                                         | Plus long (le conteneur Kafka est le plus lent à devenir « healthy »)                       |
| Console de démonstration          | Console d'administration intégrée                         | Outil séparé (Kafka UI)                                                                     |
| Client Node.js                    | `amqplib`, mature                                         | Client officiel sans binaire pour Node 26 ; `@platformatic/kafka` en JavaScript pur utilisé |
| Piège rencontré                   | Aucun                                                     | Création simultanée d'un topic par plusieurs services au démarrage                          |

## Matrice de choix pondérée

Notes de 1 (faible) à 5 (fort). Score = somme des (poids × note) / 5.

| Critère                   | Poids V1 | Poids V2 | RabbitMQ | Kafka  | Justification                                                    |
| ------------------------- | -------- | -------- | -------- | ------ | ---------------------------------------------------------------- |
| Fiabilité de livraison    | 25       | 20       | 5        | 3      | Acquittement et file des rejets natifs ; à construire avec Kafka |
| Simplicité d’exploitation | 20       | 10       | 5        | 2      | Un nœud contre trois nœuds minimum                               |
| Coût d’infrastructure     | 15       | 10       | 5        | 2      | Même raison                                                      |
| Débit, montée en charge   | 15       | 25       | 3        | 5      | Kafka conçu pour les très gros volumes                           |
| Relecture de l’historique | 15       | 25       | 1        | 5      | Démontrée par le test de contrat                                 |
| Maturité du client Node   | 10       | 10       | 5        | 3      | Client officiel Kafka sans binaire pour Node 26                  |
| **Score V1 sur 100**      |          |          | **82**   | **65** |                                                                  |
| **Score V2 sur 100**      |          |          | **70**   | **76** |                                                                  |

**Analyse de sensibilité :** avec les priorités de la V1 (fiabilité, exploitation simple), RabbitMQ l’emporte nettement.
Avec celles de la V2 (recommandations fondées sur le parcours de navigation : gros volumes à rejouer), Kafka passe devant.
La recommandation « RabbitMQ en V1, Kafka en V2 » découle directement de la matrice.

## Recommandation pour Collector.shop

**RabbitMQ pour la V1.** Le volume d'une start-up de vente entre particuliers reste modeste, l'équipe est réduite, et
RabbitMQ apporte nativement ce dont la V1 a besoin : diffusion, acquittement, file des rejets pour ne perdre aucune
notification de prix.

**Kafka devient pertinent** quand la V2 voudra baser les recommandations sur le parcours de navigation : ce flux
d'événements volumineux, que l'on voudra rejouer pour entraîner de nouveaux modèles, correspond exactement au modèle du
journal. Grâce à l'interface commune `EventBus`, ce changement ne touche pas le code métier.
