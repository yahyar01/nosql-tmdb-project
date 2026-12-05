# Contrat d'API (8 routes CRUD + 2 routes utilitaires)

Ce document est la **règle commune** : le back (P1, P2) l'implémente, le front (P3, P4) l'utilise.
Tant que le contrat est respecté, personne n'attend personne : `npm run mock` lance une fausse API
qui le respecte déjà. **Toute modification du contrat se décide à 4 et se commit dans ce fichier.**

- Base : `http://localhost:3000`, format JSON (`Content-Type: application/json`).
- Les identifiants sont des **chaînes** (l'`id` TMDB, par exemple `"27205"`).
- Erreurs : statut HTTP adapté (`400` requête invalide, `404` introuvable, `409` déjà existant, `500` erreur serveur)
  avec le corps `{ "error": "message lisible" }`.

---

## A. Films (PouchDB) : P1 back, P3 front

Un film (même forme que `data/films.json`) :

```json
{
  "id": "27205",
  "title": "Inception",
  "release_date": "2010-07-15",
  "release_year": 2010,
  "runtime": 148,
  "budget": 160000000,
  "revenue": 839030630,
  "vote_average": 8.364,
  "vote_count": 34495,
  "original_language": "en",
  "overview": "...",
  "genres": ["Action", "Science Fiction", "Adventure"],
  "production_companies": ["Legendary Pictures", "Syncopy", "Warner Bros. Pictures"],
  "production_countries": ["United Kingdom", "United States of America"],
  "spoken_languages": ["English", "French", "Japanese"],
  "keywords": ["dream", "heist"]
}
```

(Dans PouchDB, `id` est stocké dans `_id`. Le back renvoie `id` et **cache `_rev`** : le front n'a jamais besoin de la révision.)

### 1. Affichage : `GET /api/films`

Paramètres (tous optionnels) : `genre` (ex. `Action`), `year` (ex. `2010`), `title` (recherche partielle, insensible à la casse),
`page` (défaut 1), `limit` (défaut 20, max 100).

```json
{ "total": 1342, "page": 1, "limit": 20, "films": [ { "id": "27205", "title": "Inception", "release_year": 2010, "genres": ["Action"], "budget": 160000000 } ] }
```

`films` contient des films complets ou réduits (au minimum `id`, `title`, `release_year`, `genres`, `budget`).
Note P1 : `pouchdb-find` ne sait pas compter ; pour `total`, lance la même requête sans `limit` avec `fields: ['_id']`.

### 2. Insertion : `POST /api/films`

Corps : un film. Obligatoire : `title`. Si `id` est absent, le serveur génère `custom_<timestamp>`.
`release_year` est calculé depuis `release_date` s'il manque. Réponse `201` : le film créé. `409` si l'`id` existe déjà.

### 3. Modification : `PUT /api/films/:id`

Corps : **uniquement les champs à changer** (ex. `{ "budget": 170000000 }`). Le serveur lit le document, fusionne, réécrit
(c'est lui qui gère `_rev`). L'`id` ne change jamais. Réponse `200` : le film complet mis à jour. `404` si inconnu.

### 4. Suppression : `DELETE /api/films/:id`

Réponse `200` : `{ "deleted": true, "id": "27205" }`. `404` si inconnu.

### Utilitaires

- `GET /api/films/:id` : un film complet (pour pré-remplir le formulaire de modification). `404` si inconnu.
- `GET /api/genres` : `["Action", "Adventure", ...]` (pour la liste déroulante du filtre).

---

## B. Graphe (Apache AGE) : P2 back, P4 front

Modèle du graphe (labels de nœuds et d'arêtes, **à respecter à l'identique**) :

| Nœud | Propriétés |
|---|---|
| `Film` | `tmdb_id` (chaîne), `title`, `year` (entier) |
| `Societe` | `nom` |
| `Genre` | `nom` |
| `Pays` | `nom` |

| Arête | Sens |
|---|---|
| `A_PRODUIT` | `(Societe)-[:A_PRODUIT]->(Film)` |
| `A_GENRE` | `(Film)-[:A_GENRE]->(Genre)` |
| `TOURNE_DANS` | `(Film)-[:TOURNE_DANS]->(Pays)` |

(La propriété s'appelle `tmdb_id` et pas `id`, pour ne pas la confondre avec la fonction `id()` de Cypher. L'API, elle, expose `id`.)

### 5. Affichage : `GET /api/graph/search`

Paramètre obligatoire `type`, parmi trois valeurs. `limit` (défaut 10, max 100).

**`type=coproductions`** : paires de sociétés qui ont produit le plus de films ensemble.

```json
{ "type": "coproductions", "results": [ { "societe_a": "Legendary Pictures", "societe_b": "Syncopy", "nb_films": 6 } ] }
```

**`type=films-societe&societe=Syncopy`** : films produits par une société.

```json
{ "type": "films-societe", "societe": "Syncopy", "results": [ { "id": "27205", "title": "Inception", "year": 2010 } ] }
```

**`type=genres-societe&societe=Syncopy`** : genres associés à une société, avec le nombre de films.

```json
{ "type": "genres-societe", "societe": "Syncopy", "results": [ { "genre": "Drama", "nb_films": 4 } ] }
```

`400` si `type` est inconnu, ou si `societe` manque pour les deux derniers types.

### 6. Insertion : `POST /api/graph/films`

Crée le nœud `Film` et ses arêtes (en réutilisant les `Societe`, `Genre`, `Pays` existants, sinon en les créant).

```json
{ "id": "999001", "title": "Mon film", "year": 2024, "societes": ["Syncopy"], "genres": ["Drama"], "pays": ["Morocco"] }
```

Obligatoire : `title`. Si `id` absent : `custom_<timestamp>`. Réponse `201` : l'objet créé (même forme). `409` si l'`id` existe déjà.

### 7. Modification : `PUT /api/graph/films/:id`

Corps : `{ "title": "...", "year": 2025 }` (un seul des deux suffit). Réponse `200` : `{ "id": "999001", "title": "...", "year": 2025 }`. `404` si inconnu.

### 8. Suppression : `DELETE /api/graph/films/:id`

Supprime le nœud `Film` **et ses arêtes** (`DETACH DELETE`). Les nœuds `Societe`, `Genre`, `Pays` restent.
Réponse `200` : `{ "deleted": true, "id": "999001" }`. `404` si inconnu.

---

## Exemple d'appel côté front

```js
// Affichage
const res = await fetch('/api/films?genre=Action&year=2010&page=1');
const { total, films } = await res.json();

// Modification
await fetch('/api/films/27205', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ budget: 170000000 }),
});

// Gestion d'erreur
if (!res.ok) { const { error } = await res.json(); alert(error); }
```

## Tester sans front

```bash
curl "http://localhost:3000/api/films?genre=Drama&limit=3"
curl -X POST http://localhost:3000/api/films -H "Content-Type: application/json" -d '{"title":"Test"}'
curl "http://localhost:3000/api/graph/search?type=coproductions&limit=5"
```

(Sous PowerShell, utilise `curl.exe` et des guillemets simples autour du JSON, ou l'extension Postman / Thunder Client de VS Code.)
