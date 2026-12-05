/**
 * extract.js : CSV TMDB (1M films)  ->  data/films.json (20 000 films nettoyés)
 *
 * Usage :
 *   node scripts/extract.js                         (CSV par défaut dans data/raw/)
 *   node scripts/extract.js chemin/vers/fichier.csv
 *   node scripts/extract.js chemin/vers/fichier.csv --limit 50000
 *
 * Le CSV est lu en flux (ligne par ligne) : jamais chargé entièrement en mémoire.
 * Seuls les films qui passent les filtres sont gardés, puis triés par vote_count
 * décroissant (= les films les mieux renseignés) et coupés à --limit.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');

// ---------- Arguments ----------
const args = process.argv.slice(2);
const limitIdx = args.indexOf('--limit');
const LIMIT = limitIdx !== -1 ? parseInt(args[limitIdx + 1], 10) : 20000;
const positional = args.filter((a, i) => !a.startsWith('--') && i !== limitIdx + 1);
const CSV_PATH = positional[0] || path.join(__dirname, '..', 'data', 'raw', 'TMDB_movie_dataset_v11.csv');
const OUT_DIR = path.join(__dirname, '..', 'data');

// ---------- Outils de nettoyage ----------

// Suffixes juridiques : "Lucasfilm, Ltd." ne doit PAS devenir "Lucasfilm" + "Ltd."
const LEGAL_SUFFIX = /^(ltd|inc|llc|llp|lp|co|corp|corporation|company|limited|plc|gmbh|ag|sa|s\.a|sarl|srl|s\.r\.l|bv|b\.v|nv|n\.v|ab|as|a\/s|oy|spa|s\.p\.a|kg|pty|pvt)\.?$/i;

/** "Action, Science Fiction" -> ["Action", "Science Fiction"] */
function splitList(value, { mergeLegalSuffix = false } = {}) {
  if (!value || !value.trim()) return [];
  const out = [];
  for (const raw of value.split(',')) {
    const token = raw.trim();
    if (!token) continue;
    if (mergeLegalSuffix && out.length > 0 && LEGAL_SUFFIX.test(token)) {
      out[out.length - 1] += ', ' + token; // recolle "Ltd." au nom précédent
    } else {
      out.push(token);
    }
  }
  return [...new Set(out)]; // supprime les doublons
}

/** "160000000" -> 160000000 ; "" ou "0" -> null (0 signifie "inconnu" dans TMDB) */
function toPositiveInt(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toNumber(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function emptyToNull(value) {
  return value && value.trim() ? value.trim() : null;
}

// ---------- Lecture en flux + filtres ----------
async function main() {
  if (!fs.existsSync(CSV_PATH)) {
    console.error(`CSV introuvable : ${CSV_PATH}`);
    console.error('Télécharge le dataset sur Kaggle et place le CSV dans data/raw/, ou passe son chemin en argument.');
    process.exit(1);
  }

  const parser = fs.createReadStream(CSV_PATH).pipe(
    parse({
      columns: true,            // 1re ligne = noms de colonnes
      bom: true,
      skip_empty_lines: true,
      relax_quotes: true,
      relax_column_count: true,
    })
  );

  const stats = { lues: 0, rejet_status: 0, rejet_adult: 0, rejet_votes: 0, rejet_vide: 0, rejet_date: 0, rejet_doublon: 0, gardees: 0 };
  const kept = [];
  const seen = new Set();

  for await (const r of parser) {
    stats.lues++;

    if (r.status !== 'Released') { stats.rejet_status++; continue; }
    if (String(r.adult).toLowerCase() === 'true') { stats.rejet_adult++; continue; }
    const voteCount = parseInt(r.vote_count, 10);
    if (!(voteCount > 0)) { stats.rejet_votes++; continue; }
    if (!r.title || !r.title.trim()) { stats.rejet_vide++; continue; }

    const genres = splitList(r.genres);
    const companies = splitList(r.production_companies, { mergeLegalSuffix: true });
    if (genres.length === 0 || companies.length === 0) { stats.rejet_vide++; continue; }

    const date = emptyToNull(r.release_date);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { stats.rejet_date++; continue; }

    const id = String(r.id).trim();
    if (seen.has(id)) { stats.rejet_doublon++; continue; }
    seen.add(id);

    kept.push({
      id,                                   // = _id dans PouchDB, = tmdb_id dans AGE
      title: r.title.trim(),
      original_title: emptyToNull(r.original_title),
      release_date: date,
      release_year: parseInt(date.slice(0, 4), 10),
      status: r.status,
      runtime: toPositiveInt(r.runtime),
      budget: toPositiveInt(r.budget),
      revenue: toPositiveInt(r.revenue),
      vote_average: toNumber(r.vote_average),
      vote_count: voteCount,
      popularity: toNumber(r.popularity),
      original_language: emptyToNull(r.original_language),
      imdb_id: emptyToNull(r.imdb_id),
      tagline: emptyToNull(r.tagline),
      overview: emptyToNull(r.overview),
      genres,
      production_companies: companies,
      production_countries: splitList(r.production_countries),
      spoken_languages: splitList(r.spoken_languages),
      keywords: splitList(r.keywords),
    });
    stats.gardees++;
  }

  // Les films les mieux renseignés d'abord, puis on coupe
  kept.sort((a, b) => b.vote_count - a.vote_count || a.id.localeCompare(b.id));
  const films = kept.slice(0, LIMIT);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'films.json'), JSON.stringify(films));
  fs.writeFileSync(path.join(OUT_DIR, 'sample_films.json'), JSON.stringify(films.slice(0, 20), null, 2));

  // ---------- Rapport ----------
  const count = (fn) => films.filter(fn).length;
  const societes = new Set(films.flatMap((f) => f.production_companies));
  const genresSet = new Set(films.flatMap((f) => f.genres));
  const pays = new Set(films.flatMap((f) => f.production_countries));
  const sizeMb = (fs.statSync(path.join(OUT_DIR, 'films.json')).size / 1048576).toFixed(1);

  console.log('\n=== Extraction terminée ===');
  console.log(`Lignes lues du CSV          : ${stats.lues}`);
  console.log(`Rejetées (status)           : ${stats.rejet_status}`);
  console.log(`Rejetées (adult)            : ${stats.rejet_adult}`);
  console.log(`Rejetées (vote_count = 0)   : ${stats.rejet_votes}`);
  console.log(`Rejetées (champs vides)     : ${stats.rejet_vide}`);
  console.log(`Rejetées (date invalide)    : ${stats.rejet_date}`);
  console.log(`Rejetées (doublon id)       : ${stats.rejet_doublon}`);
  console.log(`Films éligibles             : ${stats.gardees}`);
  console.log(`Films écrits (limite ${LIMIT})  : ${films.length}  -> data/films.json (${sizeMb} Mo)`);
  console.log(`Échantillon                 : data/sample_films.json (20 films)`);
  console.log('\n--- Contenu du fichier (à reprendre dans le rapport) ---');
  console.log(`Genres distincts            : ${genresSet.size}`);
  console.log(`Sociétés distinctes         : ${societes.size}`);
  console.log(`Pays distincts              : ${pays.size}`);
  console.log(`Films avec budget connu     : ${count((f) => f.budget)} `);
  console.log(`Films avec revenue connu    : ${count((f) => f.revenue)} `);
  console.log(`Films avec >= 2 sociétés    : ${count((f) => f.production_companies.length >= 2)} (utiles pour les coproductions)`);
  console.log(`Années                      : ${Math.min(...films.map((f) => f.release_year))} - ${Math.max(...films.map((f) => f.release_year))}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
