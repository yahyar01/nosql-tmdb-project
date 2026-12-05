# Ressources pour apprendre

Les liens de la partie 1 ont été ouverts lors de la préparation de ce dépôt. Ceux de la partie 2 sont des adresses de
documentation officielle bien connues, non rouvertes à ce moment-là : si l'un ne marche plus, cherche le nom de l'outil.

## 1. Liens vérifiés

### Apache AGE (P2, et tout le monde pour le rapport)
- Démarrage rapide officiel (installation Docker, `CREATE EXTENSION`, `create_graph`, `cypher(...)`) : https://age.apache.org/getstarted/quickstart
- Site officiel : https://age.apache.org/ et dépôt : https://github.com/apache/age
- Vidéo (tutoriel : créer graphes, nœuds et arêtes, résultat visualisé avec AGE Viewer) : https://www.youtube.com/watch?v=6IdfvNN32PU , avec l'article associé : https://dev.to/matheusfarias03/apache-age-tutorial-creating-graphs-nodes-and-edges-2mke
- Vidéos du même auteur : installation sous Windows https://www.youtube.com/watch?v=ddk8VX8Hm-I et exemple d'arbre généalogique https://www.youtube.com/watch?v=A32A54BWAHE
- Guide du débutant (blog AGE, avec vidéo) : https://age.apache.org/blog/2024-06-12-video-beginners-guide/
- Article : les bases des requêtes Cypher dans PostgreSQL avec AGE : https://dev.to/xk_woon/the-basics-of-querying-with-cypher-in-postgresql-using-apache-age-43p1
- Article : première requête AGE : https://dev.to/omarsaad/getting-started-with-apache-age-writing-your-first-query-for-a-simple-database-app-10ag

### PouchDB (P1)
- Guide « Getting Started » (une appli todo, avec version vidéo indiquée sur la page) : https://pouchdb.com/getting-started.html
- Guides officiels : https://pouchdb.apache.org/guides/
- Article : installation et opérations CRUD de base, `bulkDocs`, `allDocs` : https://www.sitepoint.com/getting-started-with-pouchdb/

### API Express + CRUD (P1, P2, avec P3 et P4 pour comprendre `fetch`)
- Série de vidéos Microsoft « Beginner's Series to Node.js » (l'épisode sur Update et Delete complète le CRUD) : https://learn.microsoft.com/en-us/shows/beginners-series-to-nodejs/how-to-create-update-and-delete-apis-with-nodejs-and-express-21-of-26
- Série vidéo en 4 parties, API Express avec un tableau en mémoire (sans base de données, idéal pour comprendre le principe) : https://dev.to/jalpeshvadgama/build-your-first-restful-api-with-node-js-and-express-crud-operation-with-api-in-node-js-and-express-2jo0
- Exemple de dépôt avec ses vidéos (Express + MySQL, routes POST/GET/PUT/DELETE) : https://github.com/arctutorials/expressjs-mysql-crud . La base est différente de la vôtre : regardez seulement la structure des routes.

### vis-network (P4, bonus)
- Documentation officielle de `Network` (exemple minimal avec un script `unpkg`, `nodes`, `edges`, `options`) : https://visjs.github.io/vis-network/docs/network

## 2. Documentation officielle (adresses connues)
- node-postgres (le client `pg`) : https://node-postgres.com
- csv-parse (lecture de CSV en flux) : https://csv.js.org/parse/
- Express : https://expressjs.com
- `pouchdb-find` (requêtes de type Mango, index) : https://pouchdb.com/guides/mango-queries.html
- Dataset Kaggle : https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies

## 3. Conseils pour apprendre vite
- P1 : refais d'abord le `test.js` de votre livrable 1 avec 3 films, puis seulement ensuite passe à `bulkDocs`.
- P2 : dans `psql`, essaie chaque requête Cypher à la main avant de la mettre dans du code Node.
- P3, P4 : ouvre la console du navigateur (F12, onglet Network) pour voir les appels `fetch` et leurs réponses.
- Tous : testez l'API avec `curl` ou Postman avant de brancher une interface.
