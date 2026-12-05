// ============ PERSONNE 2 : routes Apache AGE ============
// À implémenter selon docs/API_CONTRACT.md (section "Graphe").
// Ce routeur est monté sur /api/graph, donc router.get('/search') répond à /api/graph/search
const express = require('express');
const router = express.Router();
// const age = require('../db/age');

const todo = (req, res) => res.status(501).json({ error: 'Pas encore implémenté (P2)' });
router.get('/search', todo);
router.post('/films', todo);
router.put('/films/:id', todo);
router.delete('/films/:id', todo);

module.exports = router;
