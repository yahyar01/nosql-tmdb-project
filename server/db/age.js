// ============ PERSONNE 2 : connexion Apache AGE ============
// Partagé par scripts/load-age.js (chargement) et server/routes/graph.js (API).
const { Pool } = require('pg');

// Lit .env automatiquement (Node 20.12+). Sans .env, les valeurs par défaut ci-dessous s'appliquent.
try { process.loadEnvFile(); } catch { /* pas de .env : ce n'est pas grave */ }

const GRAPH = process.env.AGE_GRAPH || 'tmdb_graph';

const pool = new Pool({
  host: process.env.AGE_HOST || 'localhost',
  port: parseInt(process.env.AGE_PORT || '5455', 10),
  user: process.env.AGE_USER || 'postgres',
  password: process.env.AGE_PASSWORD || 'postgres',
  database: process.env.AGE_DATABASE || 'tmdb',
});

pool.on('error', (e) => console.error('Erreur pool PostgreSQL :', e.message));

/**
 * Donne une connexion prête pour AGE. À RELÂCHER avec client.release().
 * AGE exige LOAD 'age' + search_path sur chaque connexion : on le fait ici, une seule fois par connexion.
 */
async function getClient() {
  const client = await pool.connect();
  if (!client._ageReady) {
    try {
      await client.query(`LOAD 'age'; SET search_path = ag_catalog, "$user", public`);
      client._ageReady = true;
    } catch (e) { client.release(true); throw e; }
  }
  return client;
}

/**
 * Exécute une requête Cypher sur le graphe.
 *   cypher('MATCH (f:Film) RETURN f.title', { cols: ['titre'] })
 *   cypher('MATCH (f:Film {tmdb_id: $id}) RETURN f.title', { params: { id: '27205' }, cols: ['titre'] })
 *
 * - Les valeurs variables passent TOUJOURS par `params` (référencées $nom dans la requête) :
 *   aucune apostrophe à échapper, aucun risque d'injection.
 * - `cols` = un nom par valeur du RETURN, dans le même ordre (une requête sans RETURN garde ['v']).
 * - `client` : une connexion précise obtenue par getClient() (sinon une connexion est prise puis relâchée).
 * Retourne les lignes avec les valeurs déjà converties en JavaScript (voir fromAgtype).
 */
async function cypher(query, { params, cols = ['v'], client } = {}) {
  const colList = cols.map((c) => `${c} agtype`).join(', ');
  const sql = `SELECT * FROM cypher('${GRAPH}', $$ ${query} $$${params ? ', $1' : ''}) AS (${colList})`;
  const own = !client;
  if (own) client = await getClient();
  let res;
  try { res = await client.query(sql, params ? [JSON.stringify(params)] : []); }
  finally { if (own) client.release(); }
  return res.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, fromAgtype(v)])));
}

/** agtype (texte) -> valeur JS. '"abc"' -> 'abc', '42' -> 42, un nœud '{...}::vertex' -> objet. */
function fromAgtype(v) {
  if (v === null || v === undefined) return null;
  try { return JSON.parse(String(v).replace(/::(vertex|edge|path|numeric)$/, '')); } catch { return v; }
}

module.exports = { pool, GRAPH, getClient, cypher, fromAgtype };
