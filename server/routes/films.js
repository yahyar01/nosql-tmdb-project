// ============ PERSONNE 1 : routes PouchDB ============
// À implémenter selon docs/API_CONTRACT.md (section "Films").
// Routes attendues : GET /films, GET /films/:id, GET /genres, POST /films, PUT /films/:id, DELETE /films/:id
// (ce routeur est monté sur /api, donc router.get('/films') répond à /api/films)
const express = require('express');
const router = express.Router();
// const db = require('../db/pouch');

const todo = (req, res) => res.status(501).json({ error: 'Pas encore implémenté (P1)' });
router.get('/films', todo);
router.get('/films/:id', todo);
router.get('/genres', todo);
router.post('/films', todo);
router.put('/films/:id', todo);
router.delete('/films/:id', todo);

module.exports = router;
