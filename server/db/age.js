// ============ PERSONNE 2 : connexion Apache AGE (partagée par scripts/load-age.js et routes/graph.js) ============
const { Pool } = require('pg');

const GRAPH = process.env.AGE_GRAPH || 'tmdb_graph';

const pool = new Pool({
  host: process.env.AGE_HOST || 'localhost',
  port: parseInt(process.env.AGE_PORT || '5455', 10),
  user: process.env.AGE_USER || 'postgres',
  password: process.env.AGE_PASSWORD || 'postgres',
  database: process.env.AGE_DATABASE || 'tmdb',
});

// AGE exige LOAD 'age' + search_path à CHAQUE nouvelle connexion
pool.on('connect', async (client) => {
  await client.query("LOAD 'age'");
  await client.query('SET search_path = ag_catalog, "$user", public');
});

module.exports = { pool, GRAPH };
// TODO P2 : helper cypher(query, columns) qui échappe les apostrophes des valeurs utilisateur
