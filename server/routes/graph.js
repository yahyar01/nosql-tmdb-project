// ============ PERSONNE 2 : routes Apache AGE (monté sur /api/graph) ============
// Contrat : docs/API_CONTRACT.md, section B. Réponses identiques à server/mock-server.js.
// Toutes les valeurs variables passent par `params` (jamais collées dans le texte Cypher).
const express = require('express');
const { getClient, cypher } = require('../db/age');

const router = express.Router();

// ---------- outils ----------
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error('[graph]', e.message);
  res.status(500).json({ error: 'Erreur du serveur graphe : ' + e.message });
});
const bad = (res, msg) => res.status(400).json({ error: msg });
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const names = (v) => [...new Set((Array.isArray(v) ? v : []).filter(isStr).map((s) => s.trim()))];
const limitOf = (q) => Math.min(Math.max(parseInt(q.limit, 10) || 10, 1), 100);
const filmExists = async (id, client) => (await cypher('MATCH (f:Film {tmdb_id: $id}) RETURN f.tmdb_id', { params: { id }, cols: ['id'], client })).length > 0;

// ---------- 5. Affichage : GET /api/graph/search ----------
router.get('/search', wrap(async (req, res) => {
  const { type, societe } = req.query;
  const limit = limitOf(req.query);

  if (type === 'coproductions') {
    const results = await cypher(
      `MATCH (a:Societe)-[:A_PRODUIT]->(f:Film)<-[:A_PRODUIT]-(b:Societe)
       WHERE id(a) < id(b)
       RETURN a.nom, b.nom, count(f) AS nb
       ORDER BY nb DESC LIMIT $limit`,
      { params: { limit }, cols: ['societe_a', 'societe_b', 'nb_films'] });
    return res.json({ type, results });
  }

  if (type === 'films-societe' || type === 'genres-societe') {
    if (!isStr(societe)) return bad(res, 'Le paramètre "societe" est obligatoire pour ce type');
    const results = type === 'films-societe'
      ? await cypher(
        `MATCH (s:Societe {nom: $nom})-[:A_PRODUIT]->(f:Film)
         RETURN f.tmdb_id, f.title, f.year ORDER BY f.year, f.title LIMIT $limit`,
        { params: { nom: societe, limit }, cols: ['id', 'title', 'year'] })
      : await cypher(
        `MATCH (s:Societe {nom: $nom})-[:A_PRODUIT]->(f:Film)-[:A_GENRE]->(g:Genre)
         RETURN g.nom, count(f) AS nb ORDER BY nb DESC, g.nom LIMIT $limit`,
        { params: { nom: societe, limit }, cols: ['genre', 'nb_films'] });
    return res.json({ type, societe, results });
  }

  return bad(res, 'type doit valoir : coproductions | films-societe | genres-societe');
}));

// ---------- 6. Insertion : POST /api/graph/films ----------
router.post('/films', wrap(async (req, res) => {
  const b = req.body || {};
  if (!isStr(b.title)) return bad(res, 'Le champ "title" est obligatoire');
  const year = b.year === undefined || b.year === null || b.year === '' ? null : Number(b.year);
  if (year !== null && !Number.isInteger(year)) return bad(res, '"year" doit être un entier');
  const id = isStr(String(b.id ?? '')) ? String(b.id).trim() : 'custom_' + Date.now();
  for (const k of ['societes', 'genres', 'pays']) {
    if (b[k] !== undefined && !Array.isArray(b[k])) return bad(res, `"${k}" doit être une liste de textes`);
  }
  const societes = names(b.societes), genres = names(b.genres), pays = names(b.pays);

  const client = await getClient();
  try {
    if (await filmExists(id, client)) return res.status(409).json({ error: `Le film ${id} existe déjà dans le graphe` });
    await client.query('BEGIN');   // tout ou rien : pas de film à moitié relié
    await cypher('CREATE (:Film {tmdb_id: $id, title: $title, year: $year})', { params: { id, title: b.title.trim(), year }, client });
    // MERGE = réutilise le nœud s'il existe, le crée sinon
    const link = (noms, label, edge, from) => noms.length && cypher(
      `MATCH (f:Film {tmdb_id: $id})
       UNWIND $noms AS nom
       MERGE (n:${label} {nom: nom})
       CREATE ${from ? '(n)-[:' + edge + ']->(f)' : '(f)-[:' + edge + ']->(n)'}`,
      { params: { id, noms }, client });
    await link(societes, 'Societe', 'A_PRODUIT', true);
    await link(genres, 'Genre', 'A_GENRE', false);
    await link(pays, 'Pays', 'TOURNE_DANS', false);
    await client.query('COMMIT');
    res.status(201).json({ id, title: b.title.trim(), year, societes, genres, pays });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}));

// ---------- 7. Modification : PUT /api/graph/films/:id ----------
router.put('/films/:id', wrap(async (req, res) => {
  const { title, year } = req.body || {};
  const sets = [], params = { id: req.params.id };
  if (title !== undefined) {
    if (!isStr(title)) return bad(res, '"title" ne peut pas être vide');
    sets.push('f.title = $title'); params.title = title.trim();
  }
  if (year !== undefined) {
    const y = year === null || year === '' ? null : Number(year);
    if (y !== null && !Number.isInteger(y)) return bad(res, '"year" doit être un entier');
    sets.push('f.year = $year'); params.year = y;
  }
  if (sets.length === 0) return bad(res, 'Rien à modifier : donne "title" et/ou "year"');
  const rows = await cypher(`MATCH (f:Film {tmdb_id: $id}) SET ${sets.join(', ')} RETURN f.tmdb_id, f.title, f.year`,
    { params, cols: ['id', 'title', 'year'] });
  if (rows.length === 0) return res.status(404).json({ error: `Film ${req.params.id} introuvable dans le graphe` });
  res.json(rows[0]);
}));

// ---------- 8. Suppression : DELETE /api/graph/films/:id ----------
router.delete('/films/:id', wrap(async (req, res) => {
  const id = req.params.id;
  if (!(await filmExists(id))) return res.status(404).json({ error: `Film ${id} introuvable dans le graphe` });
  await cypher('MATCH (f:Film {tmdb_id: $id}) DETACH DELETE f', { params: { id } });   // supprime aussi ses arêtes
  res.json({ deleted: true, id });
}));

module.exports = router;
