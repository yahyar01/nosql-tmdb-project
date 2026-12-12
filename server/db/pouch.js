// ============ PERSONNE 1 : connexion PouchDB (partagée par scripts/load-pouch.js et routes/films.js) ============
// PouchDB = base de DOCUMENTS (JSON). Ici elle est stockée dans un dossier local (par défaut "tmdb_films/").
// Un document = un film. Chaque document a un _id (unique) et un _rev (numéro de révision géré par PouchDB).
const PouchDB = require('pouchdb');
PouchDB.plugin(require('pouchdb-find')); // plugin qui ajoute db.find() et db.createIndex() (requêtes style Mango)

const db = new PouchDB(process.env.POUCH_DB_PATH || 'tmdb_films');

// Un index = un "sommaire" trié d'un champ. Sans lui, db.find() lit les 20 000 documents un par un.
async function ensureIndexes() {
  await db.createIndex({ index: { fields: ['release_year'] } });
  await db.createIndex({ index: { fields: ['genres'] } });
}

module.exports = db;
module.exports.ensureIndexes = ensureIndexes;
