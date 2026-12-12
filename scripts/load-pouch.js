// ============ PERSONNE 1 : data/films.json -> PouchDB ============
// Lancer :  npm run load:pouch
// Pour recharger de zéro : supprimer d'abord le dossier tmdb_films/
const fs = require('fs');
const path = require('path');
const db = require('../server/db/pouch');

const BATCH = 1000; // on insère par lots de 1000 (bulkDocs), jamais un par un

(async () => {
  const file = path.join(__dirname, '..', 'data', 'films.json');
  const films = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(`Lecture de ${films.length} films depuis ${path.basename(file)}`);

  // 1) transformer chaque film en document : l'id du film devient le _id PouchDB
  const docs = films.map(({ id, ...reste }) => ({ _id: String(id), ...reste }));

  // 2) insertion par lots
  const t0 = Date.now();
  let erreurs = 0;
  for (let i = 0; i < docs.length; i += BATCH) {
    const lot = docs.slice(i, i + BATCH);
    const res = await db.bulkDocs(lot);
    // bulkDocs ne plante pas si un doc échoue : il renvoie un tableau de résultats, on le vérifie
    erreurs += res.filter((r) => r.error).length;
    console.log(`  lot ${i / BATCH + 1} : ${Math.min(i + BATCH, docs.length)}/${docs.length}`);
  }
  console.log(`Insertion terminée en ${((Date.now() - t0) / 1000).toFixed(1)} s (${erreurs} erreur(s) - 409 = déjà chargé)`);

  // 3) contrôle : on compte AVANT de créer les index (chaque index ajoute 1 "design doc" au compteur)
  const info = await db.info();
  console.log(`doc_count = ${info.doc_count} (attendu : ${films.length})`);

  // 4) index
  await db.ensureIndexes();
  console.log('Index créés : release_year, genres');
})().catch((e) => { console.error(e); process.exit(1); });
