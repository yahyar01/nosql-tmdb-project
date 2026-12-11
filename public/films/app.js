/* =============================================================================
   P3 — Interface Films (PouchDB)
   -----------------------------------------------------------------------------
   Page 100 % JavaScript natif : aucun framework, aucune dépendance, un seul
   fichier. Elle consomme uniquement le contrat docs/API_CONTRACT.md, donc elle
   fonctionne à l'identique contre `npm run mock` puis contre le vrai serveur.

   Organisation du fichier :
     1. Configuration et état
     2. Couche réseau (fetch + erreurs { error })
     3. Chargement et rendu (tableau, pagination, état vide)
     4. Filtres et synchronisation de l'URL
     5. Formulaire d'ajout / modification (POST, PUT)
     6. Suppression (DELETE + confirmation)
     7. Utilitaires (formatage, notifications, dates)
   ============================================================================= */

'use strict';

/* ---------------------------------------------------------------------------
   1. Configuration et état
   --------------------------------------------------------------------------- */

const API_BASE = '/api';
const PAGE_SIZE = 20;              // 20 films par page (défaut du contrat)
const SEARCH_DEBOUNCE_MS = 300;
const TOAST_DURATION_MS = 5000;

const state = {
  page: 1,
  limit: PAGE_SIZE,
  title: '',
  genre: '',
  year: '',
  total: 0,
  films: [],
  genres: [],
  loading: false,
  error: false,
  requestSeq: 0,       // évite qu'une réponse lente écrase une réponse récente
  editing: null,       // document complet en cours de modification
  deleting: null,      // film en attente de confirmation de suppression
};

const dom = {};
let searchTimer = null;

class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/* ---------------------------------------------------------------------------
   2. Couche réseau
   --------------------------------------------------------------------------- */

/**
 * Appelle l'API et normalise les erreurs.
 * Le contrat impose le corps `{ error: "message lisible" }` : on l'affiche tel quel.
 */
async function api(path, options = {}) {
  const config = { ...options, headers: { ...(options.headers || {}) } };
  if (options.body !== undefined && !config.headers['Content-Type']) {
    config.headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(path, config);
  } catch (cause) {
    throw new ApiError(
      'Serveur injoignable. Lancez « npm run mock » ou « npm start », puis rechargez la page.',
      0,
    );
  }

  const raw = await response.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch (cause) {
      data = raw;
    }
  }

  if (!response.ok) {
    const message = data && typeof data === 'object' && data.error
      ? String(data.error)
      : `Erreur HTTP ${response.status} (${response.statusText || 'requête refusée'})`;
    throw new ApiError(message, response.status);
  }

  return data;
}

function setApiStatus(ok, message = '') {
  dom.apiStatus.dataset.state = ok ? 'ok' : 'error';
  dom.apiStatus.querySelector('.status-text').textContent = ok ? 'API connectée' : 'API injoignable';
  dom.apiStatus.title = message || (ok ? 'Dernière requête réussie' : '');
}

/* ---------------------------------------------------------------------------
   3. Démarrage
   --------------------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', () => {
  cacheDom();
  bindEvents();
  readStateFromUrl();
  syncControls();
  renderSkeleton();
  loadGenres();
  loadFilms();
});

function cacheDom() {
  const ids = [
    'statTotal', 'search', 'genre', 'year', 'resetFilters', 'openCreate',
    'tableCard', 'tableWrap', 'tbody', 'emptyState', 'emptyTitle', 'emptyText', 'emptyReset',
    'range', 'pageInfo', 'prev', 'next', 'errorBanner', 'errorText', 'retryBtn', 'apiStatus',
    'filmDialog', 'filmForm', 'dialogEyebrow', 'dialogTitle', 'closeDialog',
    'formError', 'formErrorText', 'filmTitle', 'filmDate', 'filmBudget', 'filmRuntime',
    'filmVote', 'filmOverview', 'genreChips', 'customGenre', 'addGenreBtn',
    'filmCompanies', 'filmCountries', 'filmLanguages', 'filmKeywords',
    'submitBtn', 'cancelDialog', 'formLoading', 'modalHint', 'confirmDialog', 'confirmText',
    'toasts',
  ];
  for (const id of ids) dom[id] = document.getElementById(id);
}

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const page = parseInt(params.get('page'), 10);
  state.page = Number.isFinite(page) && page > 0 ? page : 1;
  state.title = (params.get('title') || '').trim();
  state.genre = (params.get('genre') || '').trim();
  const year = (params.get('year') || '').trim();
  state.year = /^\d{4}$/.test(year) ? year : '';
}

function syncControls() {
  dom.search.value = state.title;
  dom.year.value = state.year;
  dom.genre.value = state.genre;
}

/* ---------------------------------------------------------------------------
   4. Chargement et rendu
   --------------------------------------------------------------------------- */

async function loadGenres() {
  try {
    const genres = await api(`${API_BASE}/genres`);
    state.genres = Array.isArray(genres)
      ? genres.filter((g) => typeof g === 'string').sort((a, b) => a.localeCompare(b, 'fr'))
      : [];
    renderGenreOptions();
  } catch (error) {
    // Le filtre genre reste utilisable avec un <select> vide ; l'erreur globale
    // est affichée par loadFilms (les deux routes viennent du même serveur).
    renderGenreOptions();
  }
}

function renderGenreOptions() {
  const current = state.genre;
  const options = [new Option('Tous les genres', '')];
  for (const genre of state.genres) options.push(new Option(genre, genre));
  if (current && !state.genres.includes(current)) options.push(new Option(current, current));
  dom.genre.replaceChildren(...options);
  dom.genre.value = current;
}

async function loadFilms() {
  const seq = ++state.requestSeq;
  setLoadingUI(true);
  hideError();

  const params = new URLSearchParams({ page: String(state.page), limit: String(state.limit) });
  if (state.title) params.set('title', state.title);
  if (state.genre) params.set('genre', state.genre);
  if (state.year) params.set('year', state.year);

  try {
    const data = await api(`${API_BASE}/films?${params.toString()}`);
    if (seq !== state.requestSeq) return;

    const total = Number(data && data.total);
    const films = Array.isArray(data && data.films) ? data.films : [];
    const pages = Math.max(1, Math.ceil((Number.isFinite(total) ? total : 0) / state.limit));

    // Une suppression a pu vider la dernière page : on recadre avant d'afficher.
    if (state.page > pages) {
      state.page = pages;
      return loadFilms();
    }

    state.total = Number.isFinite(total) ? total : 0;
    state.films = films;
    state.error = false;

    renderTable();
    renderPagination();
    syncUrl();
    setApiStatus(true);
  } catch (error) {
    if (seq !== state.requestSeq) return;

    state.films = [];
    state.total = 0;
    state.error = true;
    dom.tbody.replaceChildren();
    dom.tableWrap.hidden = true;
    dom.emptyState.hidden = true;
    dom.statTotal.textContent = '—';
    renderPagination();
    showError(error.message);
    setApiStatus(false, error.message);
  } finally {
    if (seq === state.requestSeq) setLoadingUI(false);
  }
}

function renderSkeleton() {
  dom.tbody.replaceChildren();
  for (let i = 0; i < 8; i += 1) {
    const tr = document.createElement('tr');
    for (const width of ['w-80', 'w-40', 'w-60', 'w-40', '']) {
      const td = document.createElement('td');
      if (width) {
        const bar = document.createElement('div');
        bar.className = `skeleton ${width}`;
        td.append(bar);
      }
      tr.append(td);
    }
    dom.tbody.append(tr);
  }
}

function renderTable() {
  dom.tbody.replaceChildren(...state.films.map(buildRow));

  const hasFilms = state.films.length > 0;
  dom.tableWrap.hidden = !hasFilms;
  dom.emptyState.hidden = hasFilms || state.error;
  dom.statTotal.textContent = formatNumber(state.total);

  if (!hasFilms && !state.error) renderEmptyState();
}

function renderEmptyState() {
  const filtered = Boolean(state.title || state.genre || state.year);
  dom.emptyTitle.textContent = filtered
    ? 'Aucun film ne correspond à ces critères'
    : 'La base est vide';
  dom.emptyText.textContent = filtered
    ? 'Essayez un autre titre, un autre genre ou une autre année, puis relancez la recherche.'
    : 'Ajoutez votre premier film avec le bouton « Ajouter un film ».';
  dom.emptyReset.hidden = !filtered;
}

function buildRow(film) {
  const tr = document.createElement('tr');

  const titleTd = document.createElement('td');
  titleTd.className = 'cell-title';
  const title = document.createElement('span');
  title.className = 'title-main';
  title.textContent = film.title || '(sans titre)';
  title.title = film.title || '';
  const meta = document.createElement('span');
  meta.className = 'title-meta';
  meta.append('id ');
  const code = document.createElement('code');
  code.textContent = film.id;
  meta.append(code);
  titleTd.append(title, meta);

  const yearTd = document.createElement('td');
  const year = document.createElement('span');
  year.className = 'year';
  year.textContent = film.release_year ?? '—';
  yearTd.append(year);

  const genresTd = document.createElement('td');
  const genres = Array.isArray(film.genres) ? film.genres : [];
  const pills = document.createElement('div');
  pills.className = 'pills';
  if (genres.length === 0) {
    const none = document.createElement('span');
    none.className = 'pill more';
    none.textContent = '—';
    pills.append(none);
  } else {
    for (const genre of genres.slice(0, 3)) {
      const pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = genre;
      pills.append(pill);
    }
    if (genres.length > 3) {
      const more = document.createElement('span');
      more.className = 'pill more';
      more.textContent = `+${genres.length - 3}`;
      more.title = genres.slice(3).join(', ');
      pills.append(more);
    }
  }
  genresTd.append(pills);

  const budgetTd = document.createElement('td');
  budgetTd.className = 'col-budget';
  const budget = document.createElement('span');
  budget.className = 'budget-main';
  budget.textContent = formatBudget(film.budget);
  budget.title = formatFullAmount(film.budget);
  budgetTd.append(budget);

  const actionsTd = document.createElement('td');
  actionsTd.className = 'col-actions';
  const actions = document.createElement('div');
  actions.className = 'row-actions';
  actions.append(actionButton('edit', film), actionButton('delete', film));
  actionsTd.append(actions);

  tr.append(titleTd, yearTd, genresTd, budgetTd, actionsTd);
  return tr;
}

const ICONS = {
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
  delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v5M14 11v5"></path></svg>',
};

function actionButton(action, film) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = action === 'delete' ? 'icon-btn danger' : 'icon-btn';
  button.dataset.action = action;
  button.dataset.id = film.id;
  const label = action === 'edit' ? 'Modifier' : 'Supprimer';
  button.title = label;
  button.setAttribute('aria-label', `${label} ${film.title || film.id}`);
  button.innerHTML = ICONS[action];
  return button;
}

function renderPagination() {
  const pages = Math.max(1, Math.ceil(state.total / state.limit));
  dom.pageInfo.textContent = `Page ${state.page} / ${pages}`;
  dom.prev.disabled = state.loading || state.page <= 1;
  dom.next.disabled = state.loading || state.page >= pages || state.total === 0;

  if (state.total === 0) {
    dom.range.textContent = 'Aucun résultat';
    return;
  }
  const from = (state.page - 1) * state.limit + 1;
  const to = Math.min(state.page * state.limit, state.total);
  dom.range.textContent = `${formatNumber(from)}–${formatNumber(to)} sur ${formatNumber(state.total)} films`;
}

function setLoadingUI(loading) {
  state.loading = loading;
  dom.tableCard.setAttribute('aria-busy', loading ? 'true' : 'false');
  dom.tbody.classList.toggle('is-loading', loading);
  renderPagination();
}

/* ---------------------------------------------------------------------------
   5. Filtres et URL
   --------------------------------------------------------------------------- */

function bindEvents() {
  dom.search.addEventListener('input', onSearchInput);
  dom.genre.addEventListener('change', () => {
    state.genre = dom.genre.value;
    state.page = 1;
    loadFilms();
  });
  dom.year.addEventListener('change', onYearChange);
  dom.year.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onYearChange();
    }
  });

  dom.resetFilters.addEventListener('click', resetFilters);
  dom.emptyReset.addEventListener('click', resetFilters);
  dom.retryBtn.addEventListener('click', retry);

  dom.prev.addEventListener('click', () => {
    if (state.loading || state.page <= 1) return;
    state.page -= 1;
    loadFilms();
  });
  dom.next.addEventListener('click', () => {
    if (state.loading) return;
    const pages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page >= pages) return;
    state.page += 1;
    loadFilms();
  });

  dom.openCreate.addEventListener('click', openCreate);
  dom.tbody.addEventListener('click', onTableClick);

  dom.filmForm.addEventListener('submit', onSubmit);
  dom.filmForm.addEventListener('input', () => {
    // L'erreur affichée après une soumission invalide disparaît dès la correction.
    if (!dom.formError.hidden) hideFormError();
  });
  dom.closeDialog.addEventListener('click', () => dom.filmDialog.close());
  dom.cancelDialog.addEventListener('click', () => dom.filmDialog.close());
  dom.filmDialog.addEventListener('close', () => { state.editing = null; });

  dom.addGenreBtn.addEventListener('click', addCustomGenre);
  dom.customGenre.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustomGenre();
    }
  });

  dom.confirmDialog.addEventListener('close', onConfirmClose);
}

function onSearchInput() {
  const value = dom.search.value.trim();
  clearTimeout(searchTimer);

  if (value === '' && state.title !== '') {
    state.title = '';
    state.page = 1;
    loadFilms();
    return;
  }
  if (value === state.title) return;

  searchTimer = setTimeout(() => {
    state.title = value;
    state.page = 1;
    loadFilms();
  }, SEARCH_DEBOUNCE_MS);
}

function onYearChange() {
  const raw = dom.year.value.trim();
  if (raw === '') {
    if (state.year !== '') {
      state.year = '';
      state.page = 1;
      loadFilms();
    }
    return;
  }
  if (!/^\d{4}$/.test(raw)) return; // on attend une année complète
  if (raw === state.year) return;
  state.year = raw;
  state.page = 1;
  loadFilms();
}

function resetFilters() {
  clearTimeout(searchTimer);
  state.title = '';
  state.genre = '';
  state.year = '';
  state.page = 1;
  dom.search.value = '';
  dom.genre.value = '';
  dom.year.value = '';
  loadFilms();
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.page > 1) params.set('page', String(state.page));
  if (state.title) params.set('title', state.title);
  if (state.genre) params.set('genre', state.genre);
  if (state.year) params.set('year', state.year);
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
  try {
    window.history.replaceState(null, '', url);
  } catch (cause) {
    /* file:// ou history indisponible : le filtrage fonctionne quand même */
  }
}

/* ---------------------------------------------------------------------------
   6. Ajout et modification
   --------------------------------------------------------------------------- */

function onTableClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'edit') openEdit(id);
  else if (action === 'delete') askDelete(id);
}

function openCreate() {
  state.editing = null;
  dom.dialogEyebrow.textContent = 'Nouveau document';
  dom.dialogTitle.textContent = 'Ajouter un film';
  dom.submitBtn.textContent = 'Créer le film';
  dom.modalHint.textContent = 'Seul le titre est obligatoire.';
  hideFormError();
  fillForm(null);
  openDialog(dom.filmDialog);
  dom.filmTitle.focus();
}

async function openEdit(id) {
  const summary = state.films.find((film) => String(film.id) === String(id)) || { id };
  state.editing = summary;

  dom.dialogEyebrow.textContent = 'Modification';
  dom.dialogTitle.textContent = 'Modifier le film';
  dom.submitBtn.textContent = 'Enregistrer';
  dom.modalHint.textContent = 'Seuls les champs modifiés sont envoyés (PUT).';
  hideFormError();
  fillForm(summary);
  openDialog(dom.filmDialog);
  setFormLoading(true);

  try {
    // Le contrat prévoit GET /api/films/:id pour pré-remplir le formulaire.
    const film = await api(`${API_BASE}/films/${encodeURIComponent(id)}`);
    state.editing = film;
    fillForm(film);
    dom.filmTitle.focus();
  } catch (error) {
    dom.filmDialog.close();
    toast(`Impossible de charger le film : ${error.message}`, 'error');
  } finally {
    setFormLoading(false);
  }
}

function openDialog(dialog) {
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function fillForm(film) {
  dom.filmForm.reset();
  dom.genreChips.replaceChildren();

  if (!film) {
    renderGenreChips([]);
    return;
  }

  dom.filmTitle.value = film.title || '';
  dom.filmDate.value = normalizeDate(film.release_date);
  dom.filmBudget.value = film.budget ?? '';
  dom.filmRuntime.value = film.runtime ?? '';
  dom.filmVote.value = film.vote_average ?? '';
  dom.filmOverview.value = film.overview || '';
  dom.filmCompanies.value = joinList(film.production_companies);
  dom.filmCountries.value = joinList(film.production_countries);
  dom.filmLanguages.value = joinList(film.spoken_languages);
  dom.filmKeywords.value = joinList(film.keywords);
  renderGenreChips(Array.isArray(film.genres) ? film.genres : []);
}

function renderGenreChips(selected) {
  const names = [...new Set([...state.genres, ...selected])]
    .sort((a, b) => a.localeCompare(b, 'fr'));

  if (names.length === 0) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = 'Aucun genre connu pour le moment : saisissez-en un ci-dessous.';
    dom.genreChips.append(hint);
    return;
  }
  dom.genreChips.append(...names.map((name) => makeChip(name, selected.includes(name))));
}

function makeChip(name, checked) {
  const label = document.createElement('label');
  label.className = 'chip';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = name;
  input.checked = Boolean(checked);
  const text = document.createElement('span');
  text.textContent = name;
  label.append(input, text);
  return label;
}

function addCustomGenre() {
  const raw = dom.customGenre.value.trim();
  if (!raw) return;

  const existing = [...dom.genreChips.querySelectorAll('input[type="checkbox"]')]
    .find((input) => input.value.toLowerCase() === raw.toLowerCase());

  if (existing) {
    existing.checked = true;
  } else {
    dom.genreChips.append(makeChip(raw, true));
    if (!state.genres.includes(raw)) {
      state.genres.push(raw);
      renderGenreOptions();
    }
  }
  dom.customGenre.value = '';
  dom.customGenre.focus();
}

async function onSubmit(event) {
  event.preventDefault();
  hideFormError();

  const payload = readForm();
  const problem = validateForm(payload);
  if (problem) {
    showFormError(problem);
    dom.filmTitle.focus();
    return;
  }

  const editing = state.editing;
  setFormBusy(true);

  try {
    if (editing && editing.id !== undefined) {
      const changes = diffFilm(editing, payload);
      if (Object.keys(changes).length === 0) {
        toast('Aucune modification à enregistrer.', 'info');
        return;
      }
      const updated = await api(`${API_BASE}/films/${encodeURIComponent(editing.id)}`, {
        method: 'PUT',
        body: JSON.stringify(changes),
      });
      dom.filmDialog.close();
      toast(`« ${updated.title || payload.title} » mis à jour.`, 'success');
    } else {
      const created = await api(`${API_BASE}/films`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      dom.filmDialog.close();
      state.page = 1;
      toast(`« ${created.title || payload.title} » ajouté (id ${created.id}).`, 'success');
    }
    await loadFilms();
  } catch (error) {
    showFormError(error.message);
    toast(error.message, 'error');
  } finally {
    setFormBusy(false);
  }
}

function readForm() {
  const date = dom.filmDate.value || null;
  return {
    title: dom.filmTitle.value.trim(),
    release_date: date,
    release_year: date ? Number(date.slice(0, 4)) : null,
    budget: numberOrNull(dom.filmBudget.value),
    runtime: numberOrNull(dom.filmRuntime.value),
    vote_average: numberOrNull(dom.filmVote.value),
    overview: dom.filmOverview.value.trim(),
    genres: checkedGenres(),
    production_companies: splitList(dom.filmCompanies.value),
    production_countries: splitList(dom.filmCountries.value),
    spoken_languages: splitList(dom.filmLanguages.value),
    keywords: splitList(dom.filmKeywords.value),
  };
}

function validateForm(payload) {
  if (!payload.title) return 'Le titre est obligatoire.';
  if (payload.title.length > 300) return 'Le titre ne peut pas dépasser 300 caractères.';

  if (payload.release_date) {
    if (Number.isNaN(Date.parse(`${payload.release_date}T00:00:00Z`))) {
      return 'La date de sortie est invalide.';
    }
    const year = Number(payload.release_date.slice(0, 4));
    if (year < 1888 || year > 2100) return 'L’année de sortie doit être comprise entre 1888 et 2100.';
  }

  if (payload.budget !== null && payload.budget < 0) return 'Le budget doit être un nombre positif.';
  if (payload.runtime !== null && payload.runtime < 0) return 'La durée doit être un nombre positif.';
  if (payload.vote_average !== null && (payload.vote_average < 0 || payload.vote_average > 10)) {
    return 'La note doit être comprise entre 0 et 10.';
  }
  return null;
}

/** Envoie uniquement les champs réellement modifiés (exigence du PUT). */
function diffFilm(current, next) {
  const changes = {};
  for (const [key, value] of Object.entries(next)) {
    if (key === 'id') continue;
    if (sameValue(current[key], value)) continue;
    changes[key] = value;
  }
  return changes;
}

function sameValue(a, b) {
  const bothEmpty = (v) => v === null || v === undefined || v === '';
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = (Array.isArray(a) ? a : []).map(String).sort();
    const right = (Array.isArray(b) ? b : []).map(String).sort();
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }
  if (bothEmpty(a) || bothEmpty(b)) return bothEmpty(a) && bothEmpty(b);
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return String(a) === String(b);
}

function checkedGenres() {
  return [...dom.genreChips.querySelectorAll('input[type="checkbox"]:checked')]
    .map((input) => input.value);
}

function setFormBusy(busy) {
  dom.submitBtn.disabled = busy;
  dom.cancelDialog.disabled = busy;
  dom.closeDialog.disabled = busy;
  dom.filmForm.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function setFormLoading(loading) {
  dom.formLoading.hidden = !loading;
  dom.filmForm.setAttribute('aria-busy', loading ? 'true' : 'false');
  dom.submitBtn.disabled = loading;
  dom.cancelDialog.disabled = loading;
}

function showFormError(message) {
  dom.formErrorText.textContent = message;
  dom.formError.hidden = false;
}

function hideFormError() {
  dom.formError.hidden = true;
  dom.formErrorText.textContent = '';
}

/* ---------------------------------------------------------------------------
   7. Suppression
   --------------------------------------------------------------------------- */

function askDelete(id) {
  const film = state.films.find((item) => String(item.id) === String(id));
  state.deleting = film || { id };
  dom.confirmText.textContent = `Le film « ${film ? film.title : id} » sera définitivement supprimé de la base PouchDB.`;
  openDialog(dom.confirmDialog);
}

async function onConfirmClose() {
  const confirmed = dom.confirmDialog.returnValue === 'confirm';
  const target = state.deleting;
  state.deleting = null;
  dom.confirmDialog.returnValue = '';
  if (!confirmed || !target) return;

  try {
    await api(`${API_BASE}/films/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
    toast(`Film ${target.title ? `« ${target.title} »` : target.id} supprimé.`, 'success');
    if (state.films.length === 1 && state.page > 1) state.page -= 1;
    await loadFilms();
  } catch (error) {
    showError(error.message);
    toast(error.message, 'error');
  }
}

/* ---------------------------------------------------------------------------
   8. Bandeau d'erreur et notifications
   --------------------------------------------------------------------------- */

function showError(message) {
  state.error = true;
  dom.errorText.textContent = message;
  dom.errorBanner.hidden = false;
  dom.emptyState.hidden = true;
}

function hideError() {
  state.error = false;
  dom.errorBanner.hidden = true;
  dom.errorText.textContent = '';
}

function retry() {
  hideError();
  if (state.genres.length === 0) loadGenres();
  loadFilms();
}

function toast(message, kind = 'info') {
  const symbols = { success: '✓', error: '!', info: 'i' };
  const element = document.createElement('div');
  element.className = `toast ${kind}`;
  element.setAttribute('role', kind === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = symbols[kind] || 'i';

  const text = document.createElement('p');
  text.className = 'toast-message';
  text.textContent = String(message);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Fermer la notification');
  close.textContent = '×';

  const remove = () => {
    if (!element.isConnected) return;
    element.classList.add('leaving');
    window.setTimeout(() => element.remove(), 180);
  };
  close.addEventListener('click', remove);

  element.append(icon, text, close);
  dom.toasts.append(element);
  while (dom.toasts.children.length > 4) dom.toasts.firstElementChild.remove();
  window.setTimeout(remove, TOAST_DURATION_MS);
}

/* ---------------------------------------------------------------------------
   9. Utilitaires de formatage
   --------------------------------------------------------------------------- */

function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('fr-FR').format(number);
}

function formatBudget(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '—';
  return new Intl.NumberFormat('fr-FR', {
    notation: 'compact',
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 1,
  }).format(number);
}

function formatFullAmount(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 'Budget inconnu';
  return `${new Intl.NumberFormat('fr-FR').format(number)} $`;
}

function normalizeDate(value) {
  if (typeof value !== 'string') return '';
  const match = value.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? match[0] : '';
}

function joinList(value) {
  return Array.isArray(value) ? value.join(', ') : '';
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function numberOrNull(value) {
  const raw = String(value ?? '').trim();
  if (raw === '') return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : null;
}
