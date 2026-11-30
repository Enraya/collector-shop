# Environnement managé : Kubernetes

Les manifestes de `k8s/` décrivent le déploiement de Collector.shop sur un cluster Kubernetes. Ils sont validés en CI
(schéma de l'API avec kubeconform, bonnes pratiques de sécurité avec Trivy) mais ne sont pas déployés automatiquement.

```powershell
kubectl kustomize --load-restrictor LoadRestrictionsNone k8s | kubectl apply -f -
```

## Architecture interne du cluster

```mermaid
flowchart TB
  user([Développeur / CI]) -- kubectl, API REST --> api

  subgraph cp[Control plane]
    api[kube-apiserver<br/>point d'entrée unique, authentification, validation]
    etcd[(etcd<br/>état du cluster, clé-valeur)]
    sched[kube-scheduler<br/>choisit le nœud de chaque pod]
    cm[kube-controller-manager<br/>boucles de réconciliation :<br/>Deployment, ReplicaSet, nœuds...]
    ccm[cloud-controller-manager<br/>load balancers, disques du fournisseur]
    api <--> etcd
    sched --> api
    cm --> api
    ccm --> api
  end

  subgraph w1[Worker node 1]
    k1[kubelet<br/>démarre et surveille les pods]
    p1[kube-proxy<br/>règles réseau des Services]
    r1[container runtime<br/>containerd]
    gw1[pod gateway]
    cat1[pod catalog]
    not1[pod notification]
  end

  subgraph w2[Worker node 2]
    k2[kubelet]
    p2[kube-proxy]
    r2[containerd]
    gw2[pod gateway]
    cat2[pod catalog]
    fr2[pod fraud]
    mq[(pod rabbitmq<br/>StatefulSet + volume)]
  end

  api --> k1
  api --> k2
  k1 --> r1
  k2 --> r2
```

| Composant                    | Rôle                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| **kube-apiserver**           | Seule porte d'entrée du cluster : authentifie, autorise (RBAC), valide puis enregistre chaque demande |
| **etcd**                     | Base clé-valeur distribuée qui contient tout l'état souhaité et réel du cluster                       |
| **kube-scheduler**           | Place chaque nouveau pod sur un nœud selon les ressources demandées et les contraintes                |
| **kube-controller-manager**  | Compare en boucle l'état réel à l'état souhaité et corrige les écarts (ex. recrée un pod tombé)       |
| **cloud-controller-manager** | Dialogue avec le fournisseur cloud : load balancers, volumes, nœuds                                   |
| **kubelet**                  | Agent de chaque nœud : lance les conteneurs, exécute les sondes de santé, remonte l'état              |
| **kube-proxy**               | Programme les règles réseau qui font qu'un Service (ex. `catalog:3000`) répartit vers ses pods        |
| **container runtime**        | Exécute réellement les conteneurs (containerd)                                                        |

## Le déploiement de Collector.shop

```mermaid
flowchart LR
  internet([Internet]) --> svc[Service gateway<br/>LoadBalancer :80]
  svc --> gw[Deployment gateway<br/>Nginx, 2 réplicas]
  gw --> cat[Service catalog] --> catp[Deployment catalog<br/>2 réplicas]
  gw --> not[Service notification] --> notp[Deployment notification<br/>2 réplicas]
  gw --> fr[Service fraud] --> frp[Deployment fraud<br/>2 réplicas]
  catp -- publie --> mq[Service rabbitmq]
  mq --> mqp[(StatefulSet rabbitmq<br/>volume persistant)]
  notp -- consomme --> mq
  frp -- consomme --> mq
```

## Sécurité appliquée dans les manifestes

| Mesure                                     | Effet                                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Namespace en Pod Security `restricted`     | Kubernetes refuse tout pod qui ne respecte pas les règles ci-dessous                                      |
| `runAsNonRoot`, utilisateur fixe           | Aucun conteneur ne tourne en root                                                                         |
| `readOnlyRootFilesystem`                   | Un attaquant ne peut pas modifier les binaires ni déposer d'outils (seul `/tmp` est inscriptible)         |
| `capabilities: drop: [ALL]`                | Aucun privilège Linux (ouverture de ports bas, modification réseau...)                                    |
| `allowPrivilegeEscalation: false`, seccomp | Pas d'élévation de privilèges, appels système filtrés                                                     |
| `automountServiceAccountToken: false`      | Les pods n'ont pas de jeton d'accès à l'API Kubernetes                                                    |
| NetworkPolicies                            | Seule la passerelle est joignable ; les services ne le sont que par elle ; le broker que par les services |
| Requests / limits                          | Un service emballé ne peut pas affamer les autres                                                         |
| Secret généré (`secretGenerator`)          | Le mot de passe du broker n'est pas en clair dans les Deployments (en production : coffre-fort)           |

Ces contraintes ont été vérifiées sur les images réelles avec Docker (lecture seule, non root, sans capacités) : RabbitMQ,
Nginx et les services démarrent et répondent.

## Choix et limites

- **Broker** : RabbitMQ en StatefulSet (1 réplica). En production : cluster RabbitMQ via l'opérateur officiel, ou Kafka via
  l'opérateur Strimzi (3 brokers minimum pour la tolérance aux pannes).
- **Images** : publiées sur GHCR par le workflow de release, après un scan Trivy. Le tag `latest` est utilisé ici pour la
  lisibilité ; en production, on épingle une version (ex. `catalog:0.2.0`).
- **Entrée** : un Service LoadBalancer simple. En production : un Ingress (ou Gateway API) avec TLS et cert-manager.
- **Local** : Kind ou Minikube permettent de déployer ces manifestes sur un poste.
