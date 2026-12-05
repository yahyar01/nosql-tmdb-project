# Projet NoSQL : TMDB Movies

Dataset : [Full TMDB Movies Dataset 2024 (1M Movies)](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies)
Types NoSQL : **Document** (PouchDB) + **Graphe** (Apache AGE)
Groupe : Rami Yahya, Baydou Zoubair, Darbouti Ayoub, El Hamdaoui Mohammed

## Structure

```
nosql-tmdb/
├── README.md
├── package.json
├── docker-compose.yml          # lance Apache AGE (PostgreSQL + graphe)
├── .env.example                # copier en .env
├── .gitignore
├── docs/
│   ├── API_CONTRACT.md         # le contrat des 8 routes (à lire en premier)
│   ├── TASKS.md                # qui fait quoi, et comment
│   └── RESOURCES.md            # tutoriels, vidéos, dépôts
├── data/
│   ├── raw/                    # CSV Kaggle (non versionné)
│   ├── films.json              # 20 000 films nettoyés (généré par extract.js, versionné ; absent tant que ce n'est pas fait)
│   └── sample_films.json       # 12 films D'EXEMPLE (valeurs approximatives) pour développer sans attendre
├── scripts/
│   ├── extract.js              # CSV -> films.json        (fait)
│   ├── load-pouch.js           # films.json -> PouchDB    (P1)
│   └── load-age.js             # films.json -> AGE        (P2)
├── server/
│   ├── server.js               # vrai serveur Express
│   ├── mock-server.js          # FAUSSE API pour développer les pages (P3, P4)
│   ├── db/pouch.js             # connexion PouchDB        (P1)
│   ├── db/age.js               # connexion AGE            (P2)
│   ├── routes/films.js         # routes /api/films        (P1)
│   └── routes/graph.js         # routes /api/graph        (P2)
└── public/
    ├── index.html              # liens vers les deux pages
    ├── films/                  # page Films               (P3)
    └── graphe/                 # page Graphe              (P4)
```

## Démarrage (chacun, une fois)

```bash
git clone <url-du-depot>
cd nosql-tmdb
npm install
git checkout -b p1-pouch        # ta branche (p2-age, p3-films, p4-graphe)
```

Puis lis `docs/TASKS.md` (ta partie) et `docs/API_CONTRACT.md`.

## Générer `data/films.json` (une seule personne, une seule fois)

1. Télécharge le CSV sur Kaggle et place-le dans `data/raw/` (voir `data/raw/README.md`).
2. `npm run extract` (par défaut 20 000 films). Pour plus : `node scripts/extract.js data/raw/FICHIER.csv --limit 50000`.
3. Copie le bilan affiché dans le terminal (genres, sociétés, pays...) : il servira au rapport.
4. Commit et push `data/films.json`. Cette commande remplace aussi `sample_films.json` par 20 vrais films du dataset.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run mock` | Fausse API sur http://localhost:3000 (pour P3 et P4, aucune base nécessaire) |
| `docker compose up -d` | Démarre Apache AGE (port 5455) |
| `npm run load:pouch` | Charge les films dans PouchDB (P1) |
| `npm run load:age` | Charge le graphe dans AGE (P2) |
| `npm start` | Vrai serveur (PouchDB + AGE) |

Ne lance pas `mock` et `start` en même temps : ils utilisent le même port (`PORT=3001 npm run mock` si besoin).
