// ============ PERSONNE 1 : routes PouchDB ============
// Contrat : docs/API_CONTRACT.md (section A). Ce routeur est monté sur /api,
// donc router.get('/films') répond à GET /api/films.
const express = require('express');
const router = express.Router();
const db = require('../db/pouch');

// ---------- utilitaires ----------
const erreur = (res, status, message) => res.status(status).json({ error: message });

// Dans la base : _id + _rev. Pour le front : id, et JAMAIS _rev.
function versApi(doc) {
  const { _id, _rev, ...reste } = doc;
  return { id: _id, ...reste };
}

// Recherche partielle insensible à la casse : "inc" -> "[iI][nN][cC]" (db.find ne gère pas le flag "i")
function regexInsensible(texte) {
  return texte
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // échappe les caractères spéciaux
    .replace(/[a-zA-Z]/g, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
}

// Cache de la liste des genres (calculée une fois, vidée à chaque ajout/modif/suppression)
let cacheGenres = null;

// Convertit une erreur PouchDB en réponse HTTP
function gererErreur(res, e) {
  if (e.status === 404) return erreur(res, 404, 'Film introuvable');
  if (e.status === 409) return erreur(res, 409, 'Ce film existe déjà (ou conflit de version)');
  console.error(e);
  return erreur(res, 500, 'Erreur serveur');
}

// ---------- 1. GET /api/films : liste + filtres + pagination ----------
router.get('/films', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const { genre, year, title } = req.query;

    // On construit le "selector" (= le WHERE) petit à petit
    const selector = {};
    if (year) {
      const y = parseInt(year, 10);
      if (Number.isNaN(y)) return erreur(res, 400, '"year" doit être un nombre');
      selector.release_year = y;
    }
    if (genre) selector.genres = { $elemMatch: { $eq: String(genre) } };
    if (title) selector.title = { $regex: regexInsensible(String(title)) };
    // Pas de filtre du tout : on exige quand même un champ pour que Mango fonctionne
    if (Object.keys(selector).length === 0) selector._id = { $gt: null };

    // ATTENTION : db.find() renvoie 25 documents MAXIMUM si on ne met pas "limit" -> on met une limite énorme.
    // Une seule requête : on récupère tous les films qui correspondent (champs réduits),
    // puis total = leur nombre et la page demandée = une tranche (slice) de la liste.
    const r = await db.find({
      selector,
      fields: ['_id', 'title', 'release_year', 'genres', 'budget'],
      limit: 1000000,
    });
    const debut = (page - 1) * limit;
    res.json({ total: r.docs.length, page, limit, films: r.docs.slice(debut, debut + limit).map(versApi) });
  } catch (e) { gererErreur(res, e); }
});

// ---------- utilitaire : GET /api/genres ----------
router.get('/genres', async (req, res) => {
  try {
    if (!cacheGenres) {
      const r = await db.find({ selector: { _id: { $gt: null } }, fields: ['genres'], limit: 1000000 });
      cacheGenres = [...new Set(r.docs.flatMap((d) => d.genres || []))].sort();
    }
    res.json(cacheGenres);
  } catch (e) { gererErreur(res, e); }
});

// ---------- utilitaire : GET /api/films/:id ----------
router.get('/films/:id', async (req, res) => {
  try {
    res.json(versApi(await db.get(String(req.params.id))));
  } catch (e) { gererErreur(res, e); }
});

// ---------- 2. POST /api/films : insertion ----------
router.post('/films', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.title || !String(b.title).trim()) return erreur(res, 400, 'Le champ "title" est obligatoire');

    const { id, _id, _rev, ...reste } = b;
    const doc = {
      ...reste,
      _id: String(id || _id || 'custom_' + Date.now()),
      release_year: b.release_year ?? (b.release_date ? parseInt(String(b.release_date).slice(0, 4), 10) : null),
      genres: b.genres || [],
      production_companies: b.production_companies || [],
      production_countries: b.production_countries || [],
    };
    await db.put(doc); // 409 automatique si l'_id existe déjà
    cacheGenres = null;
    res.status(201).json(versApi(await db.get(doc._id)));
  } catch (e) { gererErreur(res, e); }
});

// ---------- 3. PUT /api/films/:id : modification (champs reçus seulement) ----------
router.put('/films/:id', async (req, res) => {
  try {
    const actuel = await db.get(String(req.params.id));        // 1) lire (donne _rev)
    const { id, _id, _rev, ...changements } = req.body || {};  //    l'id et le _rev ne se modifient pas
    if (changements.release_date && changements.release_year === undefined) {
      changements.release_year = parseInt(String(changements.release_date).slice(0, 4), 10);
    }
    const fusion = { ...actuel, ...changements };               // 2) fusionner
    await db.put(fusion);                                       // 3) réécrire
    cacheGenres = null;
    res.json(versApi(await db.get(fusion._id)));
  } catch (e) { gererErreur(res, e); }
});

// ---------- 4. DELETE /api/films/:id : suppression ----------
router.delete('/films/:id', async (req, res) => {
  try {
    const doc = await db.get(String(req.params.id));
    await db.remove(doc);                                       // remove a besoin de _id + _rev
    cacheGenres = null;
    res.json({ deleted: true, id: String(req.params.id) });
  } catch (e) { gererErreur(res, e); }
});

module.exports = router;
