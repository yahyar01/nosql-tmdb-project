/**
 * Vrai serveur : monte les routes de P1 (PouchDB) et P2 (AGE).
 * Même contrat que mock-server.js (voir docs/API_CONTRACT.md).
 *
 *   npm start      ->  http://localhost:3000
 *
 * Variables d'environnement : voir .env.example (Node 20+ : node --env-file=.env server/server.js)
 */
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// P1 écrit routes/films.js (PouchDB) : GET/POST/PUT/DELETE /api/films, GET /api/genres
app.use('/api', require('./routes/films'));
// P2 écrit routes/graph.js (AGE) : /api/graph/...
app.use('/api/graph', require('./routes/graph'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`));
