/**
 * mock-server.js : FAUSSE API qui respecte docs/API_CONTRACT.md
 *
 * Sert à P3 (front Films) et P4 (front Graphe) pour développer SANS attendre
 * les vraies bases. Les données vivent en mémoire (elles se réinitialisent au redémarrage).
 *
 * Lancer :  npm run mock      puis ouvrir http://localhost:3000
 */
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ----- Données : films.json si présent, sinon l'échantillon de 20 films -----
const dataDir = path.join(__dirname, '..', 'data');
const full = path.join(dataDir, 'films.json');
const sample = path.join(dataDir, 'sample_films.json');
const source = fs.existsSync(full) ? full : sample;
const base = JSON.parse(fs.readFileSync(source, 'utf8'));
console.log(`[mock] ${base.length} films chargés depuis ${path.basename(source)}`);

let films = base.map((f) => ({ ...f }));                     // côté PouchDB
let graph = base.map((f) => ({                                // côté graphe (AGE)
  id: f.id, title: f.title, year: f.release_year,
  societes: [...f.production_companies], genres: [...f.genres], pays: [...f.production_countries],
}));

const err = (res, status, message) => res.status(status).json({ error: message });

// ================= PouchDB (films) =================
app.get('/api/films', (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const { genre, year, title } = req.query;
  let list = films;
  if (genre) list = list.filter((f) => f.genres.includes(genre));
  if (year) list = list.filter((f) => String(f.release_year) === String(year));
  if (title) list = list.filter((f) => f.title.toLowerCase().includes(String(title).toLowerCase()));
  res.json({ total: list.length, page, limit, films: list.slice((page - 1) * limit, page * limit) });
});

app.get('/api/genres', (req, res) => {
  res.json([...new Set(films.flatMap((f) => f.genres))].sort());
});

app.get('/api/films/:id', (req, res) => {
  const film = films.find((f) => f.id === req.params.id);
  return film ? res.json(film) : err(res, 404, `Film ${req.params.id} introuvable`);
});

app.post('/api/films', (req, res) => {
  const b = req.body || {};
  if (!b.title) return err(res, 400, 'Le champ "title" est obligatoire');
  const id = b.id ? String(b.id) : 'custom_' + Date.now();
  if (films.some((f) => f.id === id)) return err(res, 409, `Le film ${id} existe déjà`);
  const date = b.release_date || null;
  const film = {
    ...b, id,
    release_year: b.release_year ?? (date ? parseInt(date.slice(0, 4), 10) : null),
    genres: b.genres || [], production_companies: b.production_companies || [],
    production_countries: b.production_countries || [],
  };
  films.unshift(film);
  res.status(201).json(film);
});

app.put('/api/films/:id', (req, res) => {
  const i = films.findIndex((f) => f.id === req.params.id);
  if (i === -1) return err(res, 404, `Film ${req.params.id} introuvable`);
  const { id, ...changes } = req.body || {};   // l'id ne change jamais
  films[i] = { ...films[i], ...changes };
  res.json(films[i]);
});

app.delete('/api/films/:id', (req, res) => {
  const i = films.findIndex((f) => f.id === req.params.id);
  if (i === -1) return err(res, 404, `Film ${req.params.id} introuvable`);
  films.splice(i, 1);
  res.json({ deleted: true, id: req.params.id });
});

// ================= AGE (graphe) =================
app.get('/api/graph/search', (req, res) => {
  const { type, societe } = req.query;
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);

  if (type === 'coproductions') {
    const pairs = new Map();
    for (const f of graph) {
      const s = [...f.societes].sort();
      for (let i = 0; i < s.length; i++)
        for (let j = i + 1; j < s.length; j++) {
          const key = s[i] + '||' + s[j];
          pairs.set(key, (pairs.get(key) || 0) + 1);
        }
    }
    const results = [...pairs.entries()]
      .map(([k, n]) => { const [a, b] = k.split('||'); return { societe_a: a, societe_b: b, nb_films: n }; })
      .sort((x, y) => y.nb_films - x.nb_films).slice(0, limit);
    return res.json({ type, results });
  }

  if (type === 'films-societe' || type === 'genres-societe') {
    if (!societe) return err(res, 400, 'Le paramètre "societe" est obligatoire pour ce type');
    const mine = graph.filter((f) => f.societes.includes(societe));
    if (type === 'films-societe') {
      return res.json({ type, societe, results: mine.slice(0, limit).map((f) => ({ id: f.id, title: f.title, year: f.year })) });
    }
    const counts = {};
    mine.forEach((f) => f.genres.forEach((g) => { counts[g] = (counts[g] || 0) + 1; }));
    const results = Object.entries(counts).map(([genre, nb_films]) => ({ genre, nb_films }))
      .sort((a, b) => b.nb_films - a.nb_films).slice(0, limit);
    return res.json({ type, societe, results });
  }

  return err(res, 400, 'type doit valoir : coproductions | films-societe | genres-societe');
});

app.post('/api/graph/films', (req, res) => {
  const b = req.body || {};
  if (!b.title) return err(res, 400, 'Le champ "title" est obligatoire');
  const id = b.id ? String(b.id) : 'custom_' + Date.now();
  if (graph.some((f) => f.id === id)) return err(res, 409, `Le film ${id} existe déjà dans le graphe`);
  const film = { id, title: b.title, year: b.year ?? null, societes: b.societes || [], genres: b.genres || [], pays: b.pays || [] };
  graph.unshift(film);
  res.status(201).json(film);
});

app.put('/api/graph/films/:id', (req, res) => {
  const f = graph.find((x) => x.id === req.params.id);
  if (!f) return err(res, 404, `Film ${req.params.id} introuvable dans le graphe`);
  if (req.body.title !== undefined) f.title = req.body.title;
  if (req.body.year !== undefined) f.year = req.body.year;
  res.json({ id: f.id, title: f.title, year: f.year });
});

app.delete('/api/graph/films/:id', (req, res) => {
  const i = graph.findIndex((x) => x.id === req.params.id);
  if (i === -1) return err(res, 404, `Film ${req.params.id} introuvable dans le graphe`);
  graph.splice(i, 1);
  res.json({ deleted: true, id: req.params.id });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`[mock] API factice sur http://localhost:${PORT}`));
