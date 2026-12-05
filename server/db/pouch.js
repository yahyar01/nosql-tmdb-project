// ============ PERSONNE 1 : connexion PouchDB (partagée par scripts/load-pouch.js et routes/films.js) ============
const PouchDB = require('pouchdb');
PouchDB.plugin(require('pouchdb-find'));

const db = new PouchDB(process.env.POUCH_DB_PATH || 'tmdb_films');

module.exports = db;
// TODO P1 : créer les index (release_year, genres) dans une fonction ensureIndexes()
