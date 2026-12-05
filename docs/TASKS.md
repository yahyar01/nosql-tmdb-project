# Répartition des tâches

Principe : chaque personne a **ses propres fichiers** (pas de conflit Git) et travaille contre le **contrat d'API**
(`docs/API_CONTRACT.md`). P3 et P4 utilisent la fausse API (`npm run mock`) en attendant les vraies bases.
Chacun écrit **sa section du rapport** et **présente sa partie dans la vidéo**.

| | Fichiers à toi | Section du rapport |
|---|---|---|
| **P1** | `scripts/load-pouch.js`, `server/db/pouch.js`, `server/routes/films.js` | Dataset et nettoyage, modèle JSON, requêtes PouchDB |
| **P2** | `scripts/load-age.js`, `server/db/age.js`, `server/routes/graph.js` | Modèle graphe, installation AGE, requêtes Cypher |
| **P3** | `public/films/*` | Interface Films, architecture ; **assemble le rapport final** (fusion, 15 pages max) |
| **P4** | `public/graphe/*` | Interface Graphe, introduction, comparaison, conclusion ; **assemble le PPTX** et le montage de la vidéo |

## Calendrier

| Date | Objectif |
|---|---|
| Sam. 5 déc. (soir) | Dépôt créé, `films.json` généré et poussé, chacun clone et lance `npm install` |
| 6 à 8 déc. | Chaque personne développe sa partie de son côté |
| **Mer. 9 déc.** | **Séance d'intégration à 4** : vrai serveur + front branchés, correction des écarts |
| 10 déc. | Rapport et PPTX rédigés |
| 11 déc. | Répétition, puis enregistrement de la vidéo |
| 12 déc. | Relecture, dépôt. Le 13 est une marge de sécurité. |

---

## P1 : Base documentaire (PouchDB)

Tu transformes `data/films.json` en base PouchDB et tu exposes le CRUD via l'API. Dans `scripts/load-pouch.js`, lis le
JSON, crée un document par film avec `_id = film.id`, et insère par lots de 1000 avec `db.bulkDocs` (jamais 20 000 `put`
séparés). Ensuite crée des index avec `pouchdb-find` (`release_year`, et `genres`) : sans index, les recherches par année
ou genre sont lentes. Termine par un comptage (`db.info()` doit donner 20 000). Dans `routes/films.js`, implémente les
6 routes de la section A du contrat : pour la modification, lis le document avec `db.get`, fusionne les champs reçus puis
`db.put` ; pour la suppression, `db.get` puis `db.remove` ; et ne renvoie jamais `_rev`. Teste chaque route avec `curl`
ou Postman avant de prévenir P3. Pour le rapport, prépare les captures des requêtes find (par genre, par année), de
l'insertion, de la modification et de la suppression.

## P2 : Base graphe (Apache AGE), la partie la plus délicate

Tu lances AGE avec `docker compose up -d`, tu crées le graphe `tmdb_graph`, puis `scripts/load-age.js` charge les films
avec le client `pg` (connexion dans `server/db/age.js`, qui fait `LOAD 'age'` et le `search_path` à chaque connexion).
Ordre : (1) lire `films.json` et collecter les genres, pays et sociétés distincts ; (2) créer les nœuds `Genre`, `Pays`,
`Societe`, `Film` ; (3) **créer des index** avant les arêtes ; (4) créer les arêtes `A_PRODUIT`, `A_GENRE`, `TOURNE_DANS`.
Sans index, chaque `MATCH` parcourt tous les nœuds et le chargement devient interminable. Idée à vérifier dans la
documentation d'AGE : créer les labels avec `create_vlabel`, puis un index GIN sur la colonne `properties` de leur table
(cette commande n'a pas été testée ici, à toi de la valider). Insère par lots (essaie `UNWIND` sur une liste ; sinon
plusieurs `CREATE` dans la même requête). **Commence par 1 000 films et chronomètre** avant de lancer les 20 000, et réduis
l'échantillon (5 000 à 10 000 films) si c'est trop lent : l'important est une démo fluide. Attention aux apostrophes dans
les titres et noms de sociétés (« L'été », « Marvel's ») : échappe-les avant de les mettre dans la requête Cypher, sinon elle
plante. Les valeurs renvoyées par AGE sont de type `agtype` (les chaînes arrivent entre guillemets) : nettoie-les avant de
répondre en JSON. Implémente les 4 routes de la section B du contrat. Comme ton travail est le plus lourd, P3 et P4
viendront t'aider dès que leurs pages sont prêtes.

## P3 : Interface Films

Tu construis `public/films/index.html` (+ CSS et JS dans le même dossier), en HTML, CSS et JavaScript simple avec `fetch`.
Contenu : un tableau de films paginé (20 par page) avec titre, année, genres, budget ; une barre de recherche par titre ;
des filtres genre (liste alimentée par `GET /api/genres`) et année ; un formulaire d'ajout (titre, date, budget, genres...) ;
un bouton **Modifier** par ligne (formulaire pré-rempli avec `GET /api/films/:id`) ; un bouton **Supprimer** avec
confirmation. Affiche les messages d'erreur renvoyés par l'API (`{ error }`). Tu travailles avec `npm run mock` dès
maintenant : quand P1 a terminé, tu lances le vrai serveur sans rien changer dans ta page. Tu es aussi responsable de
l'**assemblage du rapport final** : fixe le plan et le style dès le début, collecte les sections de chacun, et vérifie la
limite de 15 pages.

## P4 : Interface Graphe et PPTX

Tu construis `public/graphe/index.html` avec trois blocs. (1) Un bloc de **recherche** : choix du type (coproductions,
films d'une société, genres d'une société), champ « société » et affichage du résultat en tableau, via
`GET /api/graph/search`. (2) Un bloc **ajout** de film avec ses sociétés, genres et pays (`POST /api/graph/films`).
(3) La **modification** du titre ou de l'année et la **suppression** d'un film par id. Comme P3, tu développes contre
`npm run mock`. En bonus, une fois tout le reste terminé : une visualisation avec **vis-network** des résultats (30 à 50
nœuds maximum, sinon illisible), ce qui rendra la démo plus parlante ; c'est facultatif et à ne faire qu'en dernier.
Tu rédiges aussi l'introduction, la comparaison document/graphe et la conclusion du rapport, tu assembles le PPTX
(10 à 12 diapositives, peu de texte, captures et schémas) et tu fais le montage de la vidéo.

## Règles Git

- Une branche par personne (`p1-pouch`, `p2-age`, `p3-films`, `p4-graphe`), fusion dans `main` via pull request.
- Ne modifie que tes fichiers. Pour changer `docs/API_CONTRACT.md` ou `package.json`, préviens le groupe.
- Commits fréquents avec un message clair (« P1: index sur release_year »).
- Ne commit jamais `.env`, `node_modules`, le CSV brut ni le dossier `tmdb_films/`.
