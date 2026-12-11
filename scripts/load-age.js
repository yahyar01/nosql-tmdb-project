// ============ PERSONNE 2 : data/films.json -> graphe Apache AGE ============
//
//   npm run load:age                    (tout data/films.json)
//   node scripts/load-age.js --limit 1000      (TEST : seulement les 1000 premiers films)
//   node scripts/load-age.js --reset           (supprime le graphe existant avant de recharger)
//   Sans --reset : un graphe existant mais VIDE (créé à la main) est réutilisé ; un graphe rempli est refusé.
//   node scripts/load-age.js --file data/sample_films.json
//
// Modèle (voir docs/API_CONTRACT.md) :
//   (Societe {nom})-[:A_PRODUIT]->(Film {tmdb_id, title, year})
//   (Film)-[:A_GENRE]->(Genre {nom})
//   (Film)-[:TOURNE_DANS]->(Pays {nom})
//
// Ordre : 1) graphe + labels  2) nœuds  3) INDEX  4) arêtes  5) ANALYZE + comptages.
// Les index sont créés AVANT les arêtes : chaque arête fait un MATCH sur deux nœuds ; sans index,
// chacun de ces MATCH parcourt toute la table du label (très lent avec ~14 000 sociétés).
const fs = require('fs');
const path = require('path');
const { pool, GRAPH, getClient, cypher } = require('../server/db/age');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i !== -1 ? args[i + 1] : def; };
const FILE = path.resolve(opt('--file', path.join(__dirname, '..', 'data', 'films.json')));
const LIMIT = parseInt(opt('--limit', '0'), 10);
const RESET = args.includes('--reset');
const NODE_BATCH = 1000;   // nœuds par requête
const EDGE_BATCH = 500;    // arêtes par requête

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, (i + 1) * n));
const t0 = Date.now();
const log = (msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${msg}`);

async function inBatches(label, rows, size, query) {
  let done = 0;
  for (const part of chunk(rows, size)) {
    await cypher(query, { params: { rows: part } });
    done += part.length;
    if (done % (size * 10) === 0 || done === rows.length) log(`  ${label} : ${done} / ${rows.length}`);
  }
}

async function main() {
  if (!fs.existsSync(FILE)) { console.error(`Fichier introuvable : ${FILE}\nLance d'abord npm run extract.`); process.exit(1); }
  let films = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (LIMIT > 0) films = films.slice(0, LIMIT);
  log(`${films.length} films lus depuis ${path.basename(FILE)}`);

  // ---- 1) graphe + labels ----
  const client = await getClient();
  try {
    const existing = await client.query('SELECT 1 FROM ag_catalog.ag_graph WHERE name = $1', [GRAPH]);
    if (existing.rowCount > 0 && RESET) {
      await client.query('SELECT drop_graph($1, true)', [GRAPH]);
      log(`Ancien graphe "${GRAPH}" supprimé (--reset)`);
    } else if (existing.rowCount > 0) {
      // Graphe déjà créé (par exemple à la main) : on le réutilise s'il est VIDE, sinon on refuse d'écraser.
      const n = (await cypher('MATCH (x) RETURN count(x)', { cols: ['n'], client }))[0].n;
      if (n > 0) { console.error(`Le graphe "${GRAPH}" contient déjà ${n} nœuds. Relance avec --reset pour le recréer.`); process.exit(1); }
      log(`Graphe "${GRAPH}" existant et vide : réutilisé`);
    }
    if ((await client.query('SELECT 1 FROM ag_catalog.ag_graph WHERE name = $1', [GRAPH])).rowCount === 0) {
      await client.query('SELECT create_graph($1)', [GRAPH]);
    }
    const labels = new Set((await client.query(
      'SELECT l.name FROM ag_catalog.ag_label l JOIN ag_catalog.ag_graph g ON l.graph = g.graphid WHERE g.name = $1', [GRAPH])).rows.map((r) => r.name));
    for (const v of ['Film', 'Societe', 'Genre', 'Pays']) if (!labels.has(v)) await client.query('SELECT create_vlabel($1, $2)', [GRAPH, v]);
    for (const e of ['A_PRODUIT', 'A_GENRE', 'TOURNE_DANS']) if (!labels.has(e)) await client.query('SELECT create_elabel($1, $2)', [GRAPH, e]);
  } finally { client.release(); }
  log(`Graphe "${GRAPH}" créé (4 labels de nœuds, 3 labels d'arêtes)`);

  // ---- 2) nœuds ----
  const uniq = (key) => [...new Set(films.flatMap((f) => f[key] || []))];
  const societes = uniq('production_companies').map((nom) => ({ nom }));
  const genres = uniq('genres').map((nom) => ({ nom }));
  const pays = uniq('production_countries').map((nom) => ({ nom }));
  const filmRows = films.map((f) => ({ id: String(f.id), title: f.title, year: f.release_year ?? null }));

  await inBatches('Genre', genres, NODE_BATCH, 'UNWIND $rows AS r CREATE (:Genre {nom: r.nom})');
  await inBatches('Pays', pays, NODE_BATCH, 'UNWIND $rows AS r CREATE (:Pays {nom: r.nom})');
  await inBatches('Societe', societes, NODE_BATCH, 'UNWIND $rows AS r CREATE (:Societe {nom: r.nom})');
  await inBatches('Film', filmRows, NODE_BATCH, 'UNWIND $rows AS r CREATE (:Film {tmdb_id: r.id, title: r.title, year: r.year})');

  // ---- 3) index (avant les arêtes !) ----
  for (const label of ['Film', 'Societe', 'Genre', 'Pays']) {
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_${label.toLowerCase()}_props ON "${GRAPH}"."${label}" USING gin (properties)`);
  }
  await pool.query('ANALYZE');
  log('Index GIN créés sur Film, Societe, Genre, Pays');

  // ---- 4) arêtes ----
  const edges = (key) => films.flatMap((f) => (f[key] || []).map((nom) => ({ id: String(f.id), nom })));
  const aProduit = edges('production_companies');
  const aGenre = edges('genres');
  const tourneDans = edges('production_countries');

  await inBatches('A_PRODUIT', aProduit, EDGE_BATCH,
    'UNWIND $rows AS r MATCH (s:Societe {nom: r.nom}), (f:Film {tmdb_id: r.id}) CREATE (s)-[:A_PRODUIT]->(f)');
  await inBatches('A_GENRE', aGenre, EDGE_BATCH,
    'UNWIND $rows AS r MATCH (f:Film {tmdb_id: r.id}), (g:Genre {nom: r.nom}) CREATE (f)-[:A_GENRE]->(g)');
  await inBatches('TOURNE_DANS', tourneDans, EDGE_BATCH,
    'UNWIND $rows AS r MATCH (f:Film {tmdb_id: r.id}), (p:Pays {nom: r.nom}) CREATE (f)-[:TOURNE_DANS]->(p)');

  // ---- 5) comptages : doivent correspondre aux nombres attendus ----
  await pool.query('ANALYZE');
  const count = async (q) => (await cypher(q, { cols: ['n'] }))[0].n;
  const rapport = [
    ['Film', await count('MATCH (x:Film) RETURN count(x)'), filmRows.length],
    ['Societe', await count('MATCH (x:Societe) RETURN count(x)'), societes.length],
    ['Genre', await count('MATCH (x:Genre) RETURN count(x)'), genres.length],
    ['Pays', await count('MATCH (x:Pays) RETURN count(x)'), pays.length],
    ['A_PRODUIT', await count('MATCH ()-[r:A_PRODUIT]->() RETURN count(r)'), aProduit.length],
    ['A_GENRE', await count('MATCH ()-[r:A_GENRE]->() RETURN count(r)'), aGenre.length],
    ['TOURNE_DANS', await count('MATCH ()-[r:TOURNE_DANS]->() RETURN count(r)'), tourneDans.length],
  ];
  console.log('\n=== Comptages (dans AGE / attendu) ===');
  let ok = true;
  for (const [nom, vu, attendu] of rapport) {
    const bon = vu === attendu; ok = ok && bon;
    console.log(`${bon ? 'OK ' : 'ERREUR'} ${nom.padEnd(12)} ${String(vu).padStart(7)} / ${attendu}`);
  }
  log(ok ? 'Chargement terminé, tout correspond.' : 'Chargement terminé AVEC DES ÉCARTS : voir ci-dessus.');
  await pool.end();
  if (!ok) process.exit(2);
}

main().catch(async (e) => { console.error('\nÉchec du chargement :', e.message); await pool.end().catch(() => {}); process.exit(1); });
