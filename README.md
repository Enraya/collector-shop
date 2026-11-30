# Collector.shop

Tranche verticale de la plateforme Collector.shop (projet CESI MAALSI, bloc « Superviser et assurer le développement
des applications logicielles ») : des microservices TypeScript derrière un reverse proxy, reliés par un broker de messages.

> En construction : voir les pull requests pour l'avancement.

## Prérequis

- Node 26 (`.nvmrc`)
- Docker Desktop (tests d'intégration et démo)

```powershell
npm.cmd ci
npm.cmd run check
```

## Organisation

- `packages/` : librairies partagées
- `services/` : microservices
- Gitflow et Conventional Commits : voir `CONTRIBUTING.md`
