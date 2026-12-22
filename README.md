# TMDB Movies : PouchDB + Apache AGE

Application web qui explore **20 000 films du dataset TMDB** avec deux bases NoSQL complémentaires, toutes deux en local :

- **PouchDB** (base *document*) : la fiche complète de chaque film, avec recherche, filtres et pagination.
- **Apache AGE** (base *graphe*, extension de PostgreSQL) : les relations entre films, sociétés de production, genres et pays, interrogées en openCypher.

Un serveur **Node.js / Express** expose une API REST (CRUD) aux deux interfaces web, écrites en JavaScript natif, sans framework.

> Projet universitaire NoSQL, réalisé en groupe de quatre. Ce dépôt en est la version propre et documentée.

![Aperçu de la page Graphe](screenshots/graphe.png)

## Fonctionnalités

**Page Films (PouchDB)**
- Liste paginée avec filtres par genre, année et titre
- Création, modification et suppression d'un film

**Page Graphe (Apache AGE)**
- Trois recherches : **coproductions** (paires de sociétés ayant produit les mêmes films), **films d'une société**, **genres d'une société**
- Ajout, modification et suppression d'un film, avec création automatique des liens (société, genre, pays)

## Architecture

```
Navigateur (public/films, public/graphe)
        │  HTTP / JSON  (API REST)
        ▼
Serveur Express (server/server.js)
   ├── routes/films.js ──► db/pouch.js ──► PouchDB (dossier local)
   └── routes/graph.js ──► db/age.js   ──► PostgreSQL + Apache AGE (Docker)

data/films.json ──► scripts/load-pouch.js ──► PouchDB
                └─► scripts/load-age.js   ──► graphe AGE
```

### Modèle du graphe

```
(Societe {nom}) -[:A_PRODUIT]-> (Film {tmdb_id, title, year}) -[:A_GENRE]->    (Genre {nom})
                                                              -[:TOURNE_DANS]-> (Pays {nom})
```

Chargé avec les données réelles : **20 000 films, 17 444 sociétés, 19 genres, 133 pays, 138 009 liens** (61 306 `A_PRODUIT`, 48 718 `A_GENRE`, 27 985 `TOURNE_DANS`).

## Points techniques

- **Requêtes Cypher paramétrées** : `server/db/age.js` enveloppe chaque requête dans `SELECT * FROM cypher(...)` et envoie les valeurs en JSON (`$1`). Aucune apostrophe à échapper, aucune injection possible.
- **Chargement par lots** : `UNWIND $rows` insère 1 000 nœuds ou 500 liens par requête. Le graphe complet se charge en **environ 30 à 45 secondes**.
- **Index GIN créés avant les liens** : sans eux, chaque `MATCH` sur une propriété parcourt toute la table du label (vérifié avec `EXPLAIN` : parcours séquentiel contre parcours par index).
- **Transaction à l'ajout** d'un film, **`MERGE`** pour réutiliser les sociétés, genres et pays existants, **`DETACH DELETE`** pour supprimer un film avec ses liens.
- **Vérification automatique** : le script de chargement compare à la fin les comptes attendus et ceux présents en base (code de sortie non nul en cas d'écart).
- **Fausse API** (`npm run mock`) qui respecte le même contrat : les interfaces se développent sans aucune base.
- **Extraction reproductible** : `scripts/extract.js` lit le CSV Kaggle en flux, nettoie (statut, films adultes, champs vides, doublons) et produit `data/films.json`.

## Lancer le projet

**Prérequis** : Node.js 20.12 ou plus, Docker.

```bash
git clone https://github.com/yahyar01/nosql-tmdb-project.git
cd nosql-tmdb-project
npm install
cp .env.example .env          # sous PowerShell : Copy-Item .env.example .env

docker compose up -d          # démarre Apache AGE (port 5455)
npm run load:age              # construit le graphe (utilise --reset pour recommencer)
npm run load:pouch            # remplit PouchDB
npm start                     # http://localhost:3000
```

Ouvre ensuite http://localhost:3000 : la page d'accueil mène aux deux interfaces.

Pour tester l'interface sans aucune base : `npm run mock`.

> `data/films.json` est déjà dans le dépôt. Pour le régénérer depuis Kaggle, place le CSV dans `data/raw/` (voir `data/raw/README.md`) puis lance `npm run extract`.

## Commandes

| Commande | Rôle |
|---|---|
| `npm start` | Serveur Express (PouchDB + AGE) |
| `npm run mock` | Fausse API en mémoire, sans base |
| `npm run extract` | CSV Kaggle → `data/films.json` (20 000 films) |
| `npm run load:pouch` | `films.json` → PouchDB |
| `npm run load:age` | `films.json` → graphe AGE (`-- --reset`, `-- --limit 1000`) |
| `docker compose up -d` | Démarre Apache AGE |

## Structure

```
├── docker-compose.yml        Apache AGE (PostgreSQL + graphe)
├── .env.example              configuration (copier en .env)
├── data/                     films.json (20 000 films), échantillon, CSV brut (non versionné)
├── scripts/                  extract.js, load-pouch.js, load-age.js
├── server/                   server.js, mock-server.js, db/, routes/
└── public/                   index.html, films/, graphe/
```

## Dépannage

- **`LOAD 'age'` ou connexion refusée** : vérifie que le conteneur tourne (`docker compose ps`) et que `.env` correspond à `docker-compose.yml`. Si tu as changé les identifiants après un premier lancement, recrée la base : `docker compose down -v`, puis `docker compose up -d`.
- **« Le graphe contient déjà N nœuds »** : relance avec `npm run load:age -- --reset`.
- **Sauvegarde du graphe** : `pg_dump` / `pg_restore` ne sont pas fiables pour les graphes AGE ; recharge plutôt `films.json` avec le script.

## Données

Dataset : [Full TMDB Movies Dataset (Kaggle, asaniczka)](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies), soumis à ses propres conditions d'utilisation.
