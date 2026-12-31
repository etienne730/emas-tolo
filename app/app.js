'use strict';
const $app = document.getElementById('app'), $haut = document.getElementById('haut'), $bas = document.getElementById('bas');
const $ = s => $app.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const jour = d => d.split('-').reverse().join('.');
const chf = n => n == null ? '' : 'CHF ' + n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const auj = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
let pushVu = false, moi = null, filtre = 'tous', recherche = '', numeroVue = 0;

async function api(methode, chemin, corps) {
  let r;
  try {
    r = await fetch('api.php?r=' + chemin.replace('?', '&'), { method: methode === 'GET' ? 'GET' : 'POST', headers: { 'X-Methode': methode, ...(corps && !(corps instanceof Blob) ? { 'Content-Type': 'application/json' } : {}) },
      body: corps instanceof Blob ? corps : corps && JSON.stringify(corps) });
  } catch { throw new Error('Pas de connexion internet. Réessayez.'); }
  const o = await r.json().catch(() => ({}));
  if (r.status === 401 && chemin !== 'entrer') { moi = null; entrer(); throw Object.assign(new Error('Connexion nécessaire'), { statut: 401 }); }
  if (!r.ok) throw Object.assign(new Error(o.erreur || 'Le serveur ne répond pas correctement (' + r.status + ')'), { statut: r.status });
  return o;
}
// Bouton bloqué pendant l'action, erreur affichée dans le formulaire
async function agir(bouton, zone, fn) {
  const t = bouton.textContent; zone.textContent = ''; bouton.disabled = true; bouton.textContent = 'Un instant…';
  try { await fn(); } catch (e) { zone.textContent = e.message; } finally { bouton.disabled = false; bouton.textContent = t; }
}
function etat(t) {
  if (!t.fin) return { k: 'sans', cls: '', txt: 'Sans garantie' };
  const j = Math.round((Date.parse(t.fin) - Date.parse(auj())) / 86400000);
  if (j < 0) return { k: 'finie', cls: '', txt: 'Garantie finie le ' + jour(t.fin) };
  if (j <= 60) return { k: 'bientot', cls: 'bientot', txt: j === 0 ? 'Garantie : dernier jour' : `Garantie : encore ${j} jour${j > 1 ? 's' : ''}` };
  return { k: 'garantie', cls: 'ok', txt: 'Garanti jusqu\'au ' + jour(t.fin) };
}

function entrer() {
  $haut.hidden = $bas.hidden = true;
  $app.innerHTML = `<h1>Ema's Tolo</h1><p class="gris">Les repas, l'agenda et les tickets, au même endroit.</p>
    <form><label for="prenom">Votre prénom</label><input id="prenom" autocomplete="given-name" maxlength="30" required>
    <label for="mdp">Mot de passe de la famille, ou code reçu avec le QR code</label><input id="mdp" type="password" autocomplete="current-password" required>
    <div class="idee"><label><input type="checkbox" id="voir"><span>Afficher ce que j'écris</span></label></div>
    <button class="btn">Entrer</button><p class="erreur" role="alert">${location.protocol === 'http:' && location.hostname !== 'localhost' ? 'Attention : ouvrez cette page avec https:// avant de saisir le mot de passe.' : ''}</p></form><p class="gris petit">Ce téléphone restera connecté.</p>`;
  $('#voir').onchange = e => { $('#mdp').type = e.target.checked ? 'text' : 'password'; };
  $('form').onsubmit = e => { e.preventDefault(); agir($('.btn'), $('.erreur'), async () => { moi = await api('POST', 'entrer', { prenom: $('#prenom').value, mdp: $('#mdp').value }); vue(); }); };
}

const ongletsTickets = k => `<nav class="onglets" aria-label="Genre de tickets"><a href="#/budget" ${k === 'budget' ? 'aria-current="page"' : ''}>Nourriture</a><a href="#/tickets" ${k === 'tickets' ? 'aria-current="page"' : ''}>Achats et garanties</a></nav>`;
const nomMois = m => new Date(m + '-15T12:00:00').toLocaleDateString('fr-CH', { month: 'long', year: 'numeric' });
const autreMois = (m, n) => { const d = new Date(m + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
let moisBudget = '';
async function budget(actuelle) {
  const ici = auj().slice(0, 7), mois = moisBudget || ici, b = await api('GET', 'budget?mois=' + mois), attente = (await import('./lot.js')).enAttente(); if (!actuelle()) return;
  const m = b.historique.find(x => x.mois === mois) || { total: 0, nombre: 0 }, reste = b.objectif === null ? null : b.objectif - m.total, sans = b.tickets.filter(t => t.montant === null).length;
  const parMagasin = {}; for (const t of b.tickets) { const k = t.magasin.trim() || 'Sans magasin', c = k.toLowerCase(), x = parMagasin[c] ||= { nom: k, n: 0, total: 0 }; x.n++; x.total += t.montant || 0; }
  const finis = b.historique.filter(x => x.mois < ici), somme = b.historique.reduce((n, x) => n + x.total, 0);
  const table = (titres, lignes, pied = '') => `<table><thead><tr>${titres.map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${lignes}</tbody>${pied && `<tfoot>${pied}</tfoot>`}</table>`, nb = n => n.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  $app.innerHTML = `${ongletsTickets('budget')}<div class="sem"><button class="btn clair" id="av" aria-label="Mois d'avant">‹</button><span class="date">${nomMois(mois)}</span><button class="btn clair" id="ap" aria-label="Mois d'après" ${mois >= ici ? 'disabled' : ''}>›</button></div>
    <section class="jour somme"><p class="gris">Nourriture ce mois</p><p class="total">${chf(m.total)}</p>${b.objectif === null ? '' : `<progress max="${b.objectif}" value="${Math.min(m.total, b.objectif)}" class="${reste < 0 ? 'trop' : ''}">${Math.round(m.total / b.objectif * 100)} %</progress>
      <p class="${reste < 0 ? 'erreur' : ''}">${reste < 0 ? `Dépassé de ${chf(-reste)}` : `Reste ${chf(reste)}`} <span class="gris">sur ${chf(b.objectif)}</span></p>`}${sans ? `<p class="petit gris">${sans} ticket${sans > 1 ? 's' : ''} sans prix, pas compté${sans > 1 ? 's' : ''}.</p>` : ''}
      <details><summary>${b.objectif === null ? 'Fixer un budget par mois' : 'Changer le budget'}</summary><form id="fb"><label for="ob">Budget par mois (CHF)</label><input id="ob" inputmode="decimal" placeholder="ex. 1200" value="${b.objectif ?? ''}"><p class="gris petit">Videz la case pour ne plus avoir de budget.</p><button class="btn">Enregistrer</button><p class="erreur" role="alert"></p></form></details></section>
    ${b.tickets.length ? `<section class="jour"><h2>Par magasin</h2>${table(['Magasin', 'Tickets', 'CHF'], Object.values(parMagasin).sort((x, y) => y.total - x.total).map(x => `<tr><th scope="row">${esc(x.nom)}</th><td>${x.n}</td><td>${nb(x.total)}</td></tr>`).join(''))}</section>` : ''}
    ${b.historique.length ? `<section class="jour"><h2>Mois par mois</h2>${table(['Mois', 'Tickets', 'CHF'], b.historique.map(x => `<tr ${x.mois === mois ? 'class="ici"' : ''}><th scope="row"><button type="button" data-m="${x.mois}">${nomMois(x.mois)}</button></th><td>${x.nombre}</td><td class="${b.objectif !== null && x.total > b.objectif ? 'trop' : ''}">${nb(x.total)}</td></tr>`).join(''),
      `<tr><th scope="row">Total</th><td>${b.historique.reduce((n, x) => n + x.nombre, 0)}</td><td>${nb(somme)}</td></tr>${finis.length ? `<tr><th scope="row" colspan="2">Moyenne par mois terminé</th><td>${nb(finis.reduce((n, x) => n + x.total, 0) / finis.length)}</td></tr>` : ''}`)}</section>` : ''}
    <h2>Tickets du mois</h2>${b.tickets.length ? `<ul class="liste simple">${b.tickets.map(t => `<li><a href="#/t/${t.id}"><span><b>${esc(t.magasin || t.objet)}</b><span class="petit gris">${jour(t.date)}${t.magasin && t.objet !== 'Courses' ? ', ' + esc(t.objet) : ''}</span></span><span class="prix petit">${chf(t.montant) || 'sans prix'}</span></a></li>`).join('')}</ul>` : '<p class="gris">Aucun ticket de nourriture ce mois.</p>'}
    <a class="btn clair" href="#/groupe">${attente ? `Reprendre l'ajout groupé (${attente})` : 'Ajouter plusieurs tickets d\'un coup'}</a><a class="btn clair" href="#/importer">Importer un fichier Excel</a><a class="btn ajout" href="#/ajouter/nourriture">Ajouter un ticket de courses</a>`;
  const aller = x => { moisBudget = x === ici ? '' : x; vue(); };
  $('#av').onclick = () => aller(autreMois(mois, -1)); $('#ap').onclick = () => aller(autreMois(mois, 1)); $app.querySelectorAll('[data-m]').forEach(x => x.onclick = () => aller(x.dataset.m));
  $('#fb').onsubmit = e => { e.preventDefault(); agir($('#fb .btn'), $('#fb .erreur'), async () => { await api('PUT', 'budget', { objectif: $('#ob').value.replace(/['’\s]/g, '').replace(',', '.') }); vue(); }); };
}
async function importer(actuelle) {
  const X = await import('./excel.js'); if (!actuelle()) return;
  $app.innerHTML = `<h1>Importer un fichier</h1><p>Un tableau Excel (.xlsx) ou CSV, avec un ticket par ligne : la date, le prix et, si possible, le magasin.</p>
    <label class="btn">Choisir le fichier<input type="file" id="fi" accept=".xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label><p class="erreur" id="ei" role="alert"></p><div id="apercu"></div><a class="btn danger" href="#/budget">Annuler</a>`;
  $('#fi').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('#ei').textContent = ''; $('#apercu').innerHTML = '<p class="gris">Lecture du fichier…</p>';
    try { const feuilles = await X.lireFichier(f); if (actuelle()) choisir(feuilles, 0); } catch (err) { if (actuelle()) { $('#apercu').innerHTML = ''; $('#ei').textContent = err.message; } } };
  const ROLES = { date: 'Date', montant: 'Prix', magasin: 'Magasin', objet: 'Achat', categorie: 'Catégorie' };
  const choisir = (feuilles, n) => {
    const f = feuilles[n], d = X.deviner(f); let defaut = 'Nourriture';
    $('#apercu').innerHTML = `${feuilles.length > 1 ? `<label for="fe">Feuille</label><select id="fe">${feuilles.map((x, i) => `<option value="${i}" ${i === n ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select>` : ''}
      <details ${d.col.date === undefined || d.col.montant === undefined ? 'open' : ''}><summary>Vérifier les colonnes</summary><div class="deux">${Object.entries(ROLES).map(([k, t]) => `<div><label for="c-${k}">${t}</label><select id="c-${k}" data-c="${k}"><option value="">Aucune</option>${d.noms.map((x, i) => `<option value="${i}" ${d.col[k] === i ? 'selected' : ''}>${esc(x.slice(0, 40))}</option>`).join('')}</select></div>`).join('')}</div></details>
      <label for="cd">Catégorie, si le fichier n'en donne pas</label><select id="cd">${moi.categories.map(c => `<option>${esc(c)}</option>`).join('')}</select><div id="res"></div>`;
    if ($('#fe')) $('#fe').onchange = e => choisir(feuilles, +e.target.value);
    const montrer = () => {
      const { ok, ignores } = X.convertir(f, d.entete, d.col, moi.categories, defaut), manque = d.col.date === undefined || d.col.montant === undefined;
      $('#res').innerHTML = `${manque ? '<p class="erreur">Indiquez les colonnes de la date et du prix.</p>' : ''}${ok.length ? `<h2>${ok.length} ticket${ok.length > 1 ? 's' : ''}, ${chf(ok.reduce((s, x) => s + x.montant, 0))}</h2><section class="jour"><table><thead><tr><th scope="col">Date</th><th scope="col">Magasin</th><th scope="col">CHF</th></tr></thead><tbody>${ok.slice(0, 6).map(x => `<tr><td>${jour(x.date)}</td><td>${esc(x.magasin || x.objet || x.categorie)}</td><td>${x.montant.toFixed(2)}</td></tr>`).join('')}</tbody></table></section>${ok.length > 6 ? `<p class="petit gris">Et ${ok.length - 6} autres.</p>` : ''}` : manque ? '' : '<p class="gris">Aucun ticket trouvé dans cette feuille.</p>'}
        ${ignores ? `<p class="petit gris">${ignores} ligne${ignores > 1 ? 's' : ''} sans date ou sans prix, ou avec un prix négatif : ignorée${ignores > 1 ? 's' : ''}.</p>` : ''}${ok.length ? '<button class="btn" type="button" id="go">Importer ces tickets</button><p class="erreur" id="eg" role="alert"></p>' : ''}`;
      if ($('#go')) $('#go').onclick = () => agir($('#go'), $('#eg'), async () => { const r = await api('POST', 'tickets/importer', { lignes: ok }); if (!actuelle()) return;
        moisBudget = ok.map(x => x.date.slice(0, 7)).filter(x => x <= auj().slice(0, 7)).sort().pop() || ''; $app.innerHTML = `<h1>Import terminé</h1><p>${r.ajoutes} ticket${r.ajoutes > 1 ? 's' : ''} ajouté${r.ajoutes > 1 ? 's' : ''}.${r.deja ? ` ${r.deja} étai${r.deja > 1 ? 'en' : ''}t déjà là.` : ''}</p><a class="btn" href="#/budget">Voir le budget</a>`; });
    };
    $app.querySelectorAll('[data-c]').forEach(c => c.onchange = () => { if (c.value === '') delete d.col[c.dataset.c]; else d.col[c.dataset.c] = +c.value; montrer(); });
    $('#cd').onchange = e => { defaut = e.target.value; montrer(); }; montrer();
  };
}
async function tickets(actuelle) {
  const liste = (await api('GET', 'tickets')).filter(t => t.categorie !== 'Nourriture'); if (!actuelle()) return;
  const bientot = liste.filter(t => etat(t).k === 'bientot').length;
  const F = { tous: 'Tous', garantie: 'Sous garantie', bientot: 'Finit bientôt', finie: 'Garantie finie' };
  $app.innerHTML = `${ongletsTickets('tickets')}${bientot ? `<p class="bandeau">${bientot === 1 ? 'Une garantie finit' : bientot + ' garanties finissent'} dans les 60 prochains jours.</p>` : ''}
    <input type="search" id="q" aria-label="Rechercher" placeholder="Rechercher un achat, un magasin…" value="${esc(recherche)}">
    <div class="filtres">${Object.entries(F).map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${k === filtre}">${t}</button>`).join('')}</div>
    <div id="l"></div><a class="btn ajout" href="#/ajouter">Ajouter un ticket</a>`;
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const montrer = () => {
    const mots = norm(recherche).split(/\s+/).filter(Boolean);
    const l = liste.filter(t => { const k = etat(t).k, x = norm([t.objet, t.magasin, t.categorie, t.note, t.auteur].join(' '));
      return (filtre === 'tous' || k === filtre || (filtre === 'garantie' && k === 'bientot')) && mots.every(m => x.includes(m)); });
    if (filtre === 'bientot') l.sort((a, b) => a.fin < b.fin ? -1 : 1);
    $('#l').innerHTML = l.length ? `<ul class="liste">${l.map(t => { const e = etat(t), v = t.vignette; return `<li><a href="#/t/${t.id}">
      ${v && v.type !== 'application/pdf' ? `<img class="vig" src="api.php?r=fichiers/${v.id}" alt="" loading="lazy">` : `<span class="vig">${v ? 'PDF' : ''}</span>`}
      <span><b>${esc(t.objet)}</b><span class="petit gris">${esc([t.magasin, jour(t.date)].filter(Boolean).join(', '))}</span><br><span class="etat ${e.cls}">${e.txt}</span></span>
      <span class="prix petit">${chf(t.montant)}</span></a></li>`; }).join('')}</ul>`
      : `<p class="gris">${liste.length ? 'Aucun ticket ne correspond.' : 'Aucun ticket pour le moment. Photographiez le premier avec le bouton ci-dessous.'}</p>`;
  };
  $('#q').oninput = e => { recherche = e.target.value; montrer(); };
  $app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filtre = b.dataset.f; $app.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); montrer(); });
  montrer();
}

// Photo réduite sur le téléphone avant l'envoi
async function preparer(f) {
  if (f.type === 'application/pdf') return f;
  const url = URL.createObjectURL(f);
  try {
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch { throw new Error(`« ${f.name} » n'est pas une photo lisible`); }
    const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
    if (!b) throw new Error('Cette photo ne peut pas être préparée'); return b;
  } finally { URL.revokeObjectURL(url); }
}

async function formulaire(actuelle, id, courses) {
  const t = id ? await api('GET', 'tickets/' + id) : { objet: courses ? 'Courses' : '', magasin: '', date: auj(), montant: null, garantie_mois: courses ? 0 : 24, categorie: courses ? 'Nourriture' : 'Autre', note: '', fichiers: [] };
  if (!actuelle()) return;
  const pages = [...t.fichiers], durees = { 0: 'Pas de garantie', 6: '6 mois', 12: '1 an', 24: '2 ans', 36: '3 ans', 60: '5 ans', 120: '10 ans' };
  if (!durees[t.garantie_mois]) durees[t.garantie_mois] = t.garantie_mois + ' mois';
  $app.innerHTML = `<h1>${id ? 'Modifier' : 'Nouveau ticket'}</h1><form>
    <div class="pages"></div>
    <div class="deux"><label class="btn">Photographier<input type="file" accept="image/*" capture="environment"></label>
    <label class="btn clair">Photo ou PDF<input type="file" accept="image/*,application/pdf" multiple></label></div>
    <p class="gris petit">Ticket, carte de garantie, facture : ajoutez autant de pages que nécessaire.</p><p class="lecture petit" id="lu" role="status"></p>${moi.ia ? '<button class="btn clair" type="button" id="lire" hidden>Lire le ticket avec l\'IA</button>' : ''}<p class="erreur" id="e1" role="alert"></p>
    <label for="objet">Qu'avez-vous acheté ?</label><input id="objet" maxlength="120" required placeholder="ex. Machine à laver" value="${esc(t.objet)}">
    <label for="magasin">Magasin</label><input id="magasin" maxlength="80" placeholder="ex. Fust" value="${esc(t.magasin)}">
    <div class="deux"><div><label for="date">Date d'achat</label><input type="date" id="date" required value="${t.date}"></div>
    <div><label for="montant">Prix (CHF)</label><input id="montant" inputmode="decimal" placeholder="0.00" value="${t.montant == null ? '' : t.montant.toFixed(2)}"></div></div>
    <div class="deux"><div id="zg"><label for="garantie">Garantie</label><select id="garantie">${Object.entries(durees).map(([m, n]) => `<option value="${m}" ${m == t.garantie_mois ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label for="categorie">Catégorie</label><select id="categorie">${moi.categories.map(c => `<option ${c === t.categorie ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
    <label for="note">Remarque</label><textarea id="note" maxlength="1000" placeholder="ex. numéro de série">${esc(t.note)}</textarea>
    <button class="btn" id="ok">Enregistrer</button><p class="erreur" id="e2" role="alert"></p><a class="btn danger" href="#/${id ? 't/' + id : courses ? 'budget' : 'tickets'}">Annuler</a></form>`;
  const dessiner = () => { $('.pages').innerHTML = pages.map((f, i) => `<div>${f.type === 'application/pdf' ? '<span class="pdf">PDF</span>' : `<img src="api.php?r=fichiers/${f.id}" alt="Page ${i + 1}">`}<button type="button" data-i="${i}">Enlever</button></div>`).join('');
    $app.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { pages.splice(b.dataset.i, 1); dessiner(); }); };
  dessiner();
  // La nourriture n'a pas de garantie
  const selonCategorie = () => { const n = $('#categorie').value === 'Nourriture'; $('#zg').hidden = n; if (n && !$('#objet').value.trim()) $('#objet').value = 'Courses'; };
  $('#categorie').onchange = () => { selonCategorie(); if (!$('#zg').hidden && $('#objet').value === 'Courses') $('#objet').value = ''; }; selonCategorie();
  // L'IA remplit seulement les cases que la personne n'a pas touchées ; rien n'est enregistré sans elle
  const touchees = new Set(id ? ['objet', 'magasin', 'date', 'montant', 'categorie', 'garantie'] : []); let lecture = 0;
  $('form').addEventListener('input', e => touchees.add(e.target.id));
  const lire = async force => {
    if (!moi.ia || !pages.length) return; const n = ++lecture, lu = $('#lu'), b = $('#lire'); lu.className = 'lecture petit'; lu.textContent = 'Lecture du ticket par l\'IA…'; b.hidden = true;
    try {
      const x = await api('POST', 'lire', { fichiers: pages.map(f => f.id) }); if (!actuelle() || n !== lecture) return;
      const poser = (k, v) => { if (v !== null && v !== '' && (force || !touchees.has(k))) { $('#' + k).value = v; return true; } };
      const etranger = x.devise && x.devise !== 'CHF';
      if (poser('categorie', x.categorie) && x.categorie !== 'Nourriture' && $('#objet').value === 'Courses' && !touchees.has('objet')) $('#objet').value = '';
      poser('magasin', x.magasin); poser('date', x.date); poser('objet', x.objet); if (!etranger) poser('montant', x.montant === null ? '' : x.montant.toFixed(2)); selonCategorie();
      const manque = [!x.magasin && 'le magasin', !x.date && 'la date', x.montant === null && 'le prix'].filter(Boolean);
      lu.textContent = etranger && x.montant !== null ? `Ticket en ${x.devise} : ${x.montant.toFixed(2)}. Écrivez le prix en francs.` : manque.length ? `L'IA n'a pas trouvé ${manque.join(' ni ')}. Complétez les cases.` : 'Ticket lu. Vérifiez les cases avant d\'enregistrer.';
    } catch (e) { if (actuelle() && n === lecture) { lu.className = 'erreur petit'; lu.textContent = e.message; } } finally { if (actuelle() && n === lecture) b.hidden = !pages.length; }
  };
  if ($('#lire')) { $('#lire').hidden = !pages.length; $('#lire').onclick = () => lire(true); }
  $app.querySelectorAll('input[type=file]').forEach(c => c.onchange = async () => {
    const choisis = [...c.files]; c.value = ''; const e1 = $('#e1'), ok = $('#ok'); e1.textContent = ''; ok.disabled = true; ok.textContent = 'Envoi de la photo…';
    try { for (const f of choisis) { const envoye = await api('POST', 'fichiers', await preparer(f)); if (!actuelle()) return; pages.push(envoye); dessiner(); } if (choisis.length && !id) lire(false); }
    catch (e) { e1.textContent = e.message; } finally { ok.disabled = false; ok.textContent = 'Enregistrer'; }
  });
  $('form').onsubmit = e => { e.preventDefault(); agir($('#ok'), $('#e2'), async () => {
    const r = await api(id ? 'PUT' : 'POST', 'tickets' + (id ? '/' + id : ''), { objet: $('#objet').value, magasin: $('#magasin').value, date: $('#date').value,
      montant: $('#montant').value.replace(/['’\s]/g, '').replace(',', '.'), garantie_mois: $('#categorie').value === 'Nourriture' ? 0 : $('#garantie').value, categorie: $('#categorie').value, note: $('#note').value, fichiers: pages.map(f => f.id) });
    location.replace('#/t/' + r.id); }); };
}

async function detail(actuelle, id) {
  const t = await api('GET', 'tickets/' + id); if (!actuelle()) return; const e = etat(t), nourriture = t.categorie === 'Nourriture';
  $app.innerHTML = `<h1>${esc(t.objet)}</h1>${nourriture ? '' : `<p class="etat ${e.cls}">${e.txt}</p>`}
    <dl>${[['Magasin', t.magasin], ['Achat', jour(t.date)], ['Prix', chf(t.montant)], ['Catégorie', t.categorie], ['Ajouté par', t.auteur], ['Remarque', t.note]].filter(x => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
    ${t.fichiers.map((f, i) => f.type === 'application/pdf' ? `<a class="btn clair" href="api.php?r=fichiers/${f.id}" target="_blank">Ouvrir le PDF</a>` : `<a href="api.php?r=fichiers/${f.id}" target="_blank"><img class="photo" src="api.php?r=fichiers/${f.id}" alt="Page ${i + 1}"></a>`).join('') || '<p class="gris">Aucune photo.</p>'}
    <a class="btn" href="#/t/${id}/modifier">Modifier</a><button class="btn danger" id="sup">Supprimer</button><p class="erreur" role="alert"></p>`;
  $('#sup').onclick = () => { if (confirm(`Supprimer « ${t.objet} » et ses photos pour toute la famille ?\n\nUne copie déjà faite sur kDrive y reste.`))
    agir($('#sup'), $('.erreur'), async () => { await api('DELETE', 'tickets/' + id); location.replace(nourriture ? '#/budget' : '#/tickets'); }); };
}

// ---------- Notifications
const pushPossible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const cleBinaire = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const abonnement = a => { const j = a.toJSON(); return { adresse: j.endpoint, cle: j.keys.p256dh, secret: j.keys.auth }; };
async function montrerPush() {
  const z = $('#push'); if (!z) return;
  if (!pushPossible) {
    z.innerHTML = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone
      ? '<p class="gris">Sur iPhone, ajoutez d\'abord l\'application à l\'écran d\'accueil : Partager, puis « Sur l\'écran d\'accueil ». Ouvrez-la ensuite avec sa nouvelle icône et revenez ici.</p>'
      : '<p class="gris">Ce navigateur ne permet pas les notifications.</p>'; return;
  }
  if (Notification.permission === 'denied') { z.innerHTML = '<p class="gris">Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du téléphone.</p>'; return; }
  const p = await api('GET', 'push'), sw = await navigator.serviceWorker.getRegistration(), a = sw && await sw.pushManager.getSubscription(), actif = a && p.choix;
  if (!$('#push')) return;
  const T = { table: 'À table ! Le repas est prêt', rappel: 'Rappel des repas du jour', plat: 'Un plat est choisi pour aujourd\'hui ou demain', presence: 'Quelqu\'un change sa présence du jour' };
  z.innerHTML = (actif ? Object.entries(T).map(([k, t]) => `<div class="idee"><label><input type="checkbox" data-p="${k}" ${p.choix.includes(k) ? 'checked' : ''}><span>${t}</span></label></div>`).join('') + '<button class="btn clair" type="button" id="poff">Arrêter sur ce téléphone</button>'
    : '<p class="gris">Pour savoir ce qu\'on mange et ne pas oublier de dire si vous êtes là.</p><button class="btn" type="button" id="pon">Activer sur ce téléphone</button>') + `<p class="erreur" role="alert"></p>
    <details><summary>Heure du rappel des repas</summary><p class="petit gris">À régler une seule fois pour toute la famille, dans le planificateur de tâches d'Infomaniak. Appeler cette adresse chaque jour, par exemple à 9 h :</p><p class="petit adresse">${esc(new URL(p.rappel, location.href).href)}</p><p class="petit gris">${p.rappel_fait ? 'Dernier rappel : ' + jour(p.rappel_fait) : 'Aucun rappel envoyé pour le moment.'}</p></details>`;
  const err = z.querySelector('.erreur');
  if (actif) {
    z.querySelectorAll('[data-p]').forEach(b => b.onchange = async () => { err.textContent = '';
      try { await api('PUT', 'push', { ...abonnement(a), choix: [...z.querySelectorAll('[data-p]:checked')].map(x => x.dataset.p) }); } catch (e) { b.checked = !b.checked; err.textContent = e.message; } });
    $('#poff').onclick = () => agir($('#poff'), err, async () => { await api('DELETE', 'push'); await a.unsubscribe(); await montrerPush(); });
  } else $('#pon').onclick = () => { const permission = Notification.requestPermission(); agir($('#pon'), err, async () => {
    if (await permission !== 'granted') throw new Error('Les notifications n\'ont pas été autorisées.');
    await navigator.serviceWorker.register('sw.js'); const r = await navigator.serviceWorker.ready;
    let n; try { n = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleBinaire(p.cle) }); } catch { throw new Error('Le téléphone a refusé l\'inscription aux notifications.'); }
    const x = await api('PUT', 'push', { ...abonnement(n), essai: true }); await montrerPush();
    if (!x.essai) $('#push .erreur').textContent = 'Inscrit, mais la notification d\'essai n\'est pas partie. Réessayez plus tard.';
  }); };
}
// À l'ouverture : l'adresse du téléphone peut avoir changé, ou une autre personne s'être connectée
async function rafraichirPush() {
  if (!pushPossible || Notification.permission !== 'granted') return;
  try { const r = await navigator.serviceWorker.getRegistration(), a = r && await r.pushManager.getSubscription(); if (a) await api('PUT', 'push', abonnement(a)); } catch (e) { console.warn(e); }
}
if (pushPossible) navigator.serviceWorker.addEventListener('message', e => { if (/^#\//.test(e.data?.page || '')) { if (location.hash === e.data.page) vue(); else location.hash = e.data.page; } });

// ---------- Mise à jour de l'application, réservée à la personne qui a le mot de passe des mises à jour
const b64 = t => btoa(String.fromCharCode(...new Uint8Array(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const faceNom = /iPhone|iPad/.test(navigator.userAgent) ? 'Face ID' : 'le visage ou l\'empreinte';
const facePossible = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
const faceErreur = e => new Error(e.name === 'NotAllowedError' ? 'Vérification annulée. Réessayez.' : 'Ce téléphone n\'a pas accepté la vérification.');
async function faceActiver(mdp) {
  const { defi } = await api('POST', 'maj/defi'); let c;
  try { c = await navigator.credentials.create({ publicKey: { challenge: cleBinaire(defi), rp: { name: "Ema's Tolo" }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Mises à jour', displayName: 'Mises à jour' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } }); } catch (e) { throw faceErreur(e); }
  const cle = c.response.getPublicKey?.(); if (!cle) throw faceErreur({});
  await api('PUT', 'maj/cle', { mdp, id: b64(c.rawId), cle: b64(cle), client: b64(c.response.clientDataJSON) }); localStorage.setItem('majCle', b64(c.rawId));
}
async function faceSigner(id) {
  const { defi } = await api('POST', 'maj/defi'); let c;
  try { c = await navigator.credentials.get({ publicKey: { challenge: cleBinaire(defi), allowCredentials: [{ type: 'public-key', id: cleBinaire(id) }], userVerification: 'required', timeout: 60000 } }); } catch (e) { throw faceErreur(e); }
  return { id: b64(c.rawId), client: b64(c.response.clientDataJSON), auth: b64(c.response.authenticatorData), signature: b64(c.response.signature) };
}
async function montrerMaj() {
  const [m, possible] = await Promise.all([api('GET', 'maj'), facePossible()]), z = $('#maj'); if (!z) return;
  const id = localStorage.getItem('majCle'), face = possible && m.cles.includes(id);
  const etat = m.erreur ? `<p class="erreur">${esc(m.erreur)}</p>` : m.nouvelle ? `<p><b>Une nouvelle version est prête.</b></p>${m.nouvelle.nouveautes ? `<p class="petit nouveautes">${esc(m.nouvelle.nouveautes)}</p>` : ''}` : '<p>L\'application est à jour.</p>';
  const formulaire = (f, texte, bouton, clair) => `<form id="${f}"><label for="${f}m">${texte}</label><input id="${f}m" type="password" autocomplete="off" required><button class="btn${clair ? ' clair' : ''}">${bouton}</button><p class="erreur" role="alert"></p></form>`;
  const parMdp = formulaire('fv', 'Mot de passe des mises à jour', 'Mettre à jour', face);
  z.innerHTML = etat + `<p class="gris petit">Version ${m.version}</p>` + (m.libre
    ? '<form id="fl"><label for="flm">Choisissez un mot de passe pour les mises à jour (10 caractères ou plus)</label><input id="flm" type="password" autocomplete="off" minlength="10" required><p class="gris petit">Gardez-le pour vous : il est différent de celui de la famille.</p><button class="btn">Enregistrer ce mot de passe</button><p class="erreur" role="alert"></p></form>'
    : !m.mdp ? '' : (m.nouvelle ? face ? `<button class="btn" type="button" id="face">Mettre à jour avec ${faceNom}</button><p class="erreur" id="facee" role="alert"></p><details><summary>Utiliser le mot de passe</summary>${parMdp}</details>` : parMdp : '')
      + (face ? `<p class="gris petit">Ce téléphone utilise ${faceNom} pour les mises à jour.</p>` : possible ? `<details><summary>Utiliser ${faceNom} pour les mises à jour</summary>${formulaire('ff', 'Mot de passe des mises à jour, une dernière fois', 'Activer sur ce téléphone', true)}</details>` : ''));
  const fini = () => { z.innerHTML = '<p><b>Mise à jour terminée.</b> L\'application redémarre…</p>'; setTimeout(() => location.reload(), 2500); };
  const brancher = (f, action) => { if ($('#' + f)) $('#' + f).onsubmit = e => { e.preventDefault(); agir($(`#${f} .btn`), $(`#${f} .erreur`), () => action($(`#${f}m`).value)); }; };
  if (m.nouvelle || m.libre) $('#s-maj').open = true;
  $('#s-maj > summary').textContent = 'Mise à jour de l\'application' + (m.nouvelle ? ' : nouvelle version' : '');
  brancher('fl', async mdp => { await api('PUT', 'maj', { mdp }); await montrerMaj(); });
  brancher('fv', async mdp => { await api('POST', 'maj', { mdp }); fini(); });
  brancher('ff', async mdp => { await faceActiver(mdp); await montrerMaj(); });
  if ($('#face')) $('#face').onclick = () => agir($('#face'), $('#facee'), async () => { await api('POST', 'maj', { cle: await faceSigner(id) }); fini(); });
}
async function reglages(actuelle) {
  const [r, gens, agendas] = await Promise.all([api('GET', 'reglages'), api('GET', 'personnes'), api('GET', 'agendas')]); if (!actuelle()) return;
  const situation = !r.actif ? 'Pas encore relié : les photos sont seulement sur le site.' : r.erreur ? 'Dernière copie échouée : ' + r.erreur : r.en_attente ? `${r.en_attente} ticket(s) en attente de copie.` : 'Tout est copié sur kDrive.';
  $app.innerHTML = `<h1>Réglages</h1><p>Vous êtes connecté sous le nom de ${esc(moi.prenom)}.</p>
    <details class="section" id="s-notif" open><summary>Notifications</summary><div><div id="push"></div>
    </div></details><details class="section" id="s-tel"><summary>Connecter un téléphone</summary><div>${gens.length ? `<form id="fq"><label for="qp">Pour qui ?</label><select id="qp">${gens.map(g => `<option>${esc(g.nom)}</option>`).join('')}</select>
    <button class="btn">Afficher le QR code</button><p class="erreur" role="alert"></p></form><div id="qr" class="qr"></div>` : '<p class="gris">Enregistrez d\'abord les prénoms ci-dessous.</p>'}
    </div></details><details class="section" id="s-gens"><summary>Qui mange à la maison</summary><div>${formulaireGens(gens)}
    </div></details><details class="section" id="s-agendas"><summary>Agendas</summary><div><div id="ags"></div><form id="fa"><label for="an">Nom de l'agenda</label><input id="an" maxlength="40" required placeholder="ex. Famille">
    <label for="aa">Lien de l'agenda</label><input id="aa" type="password" autocomplete="off" required>
    <details><summary>Où trouver le lien sur iPhone (iCloud)</summary><ol class="petit"><li>Ouvrez l'app Calendrier d'Apple.</li><li>Touchez « Calendriers », en bas.</li><li>Touchez le ⓘ à côté du calendrier de la famille.</li><li>Activez « Calendrier public ».</li><li>Touchez « Partager le lien », puis « Copier ».</li><li>Revenez ici et collez-le dans la case.</li></ol><p class="petit gris">Toute personne qui a ce lien peut lire le calendrier. Ne le collez qu'ici.</p></details>
    <details><summary>Où trouver le lien dans Google Agenda</summary><p class="gris petit">Sur un ordinateur : Paramètres, choisissez l'agenda à gauche, puis « Intégrer l'agenda ». Copiez l'adresse <b>secrète</b> au format iCal.</p></details>
    <button class="btn">Ajouter cet agenda</button><p class="erreur" role="alert"></p></form>
    </div></details><details class="section" id="s-meteo"><summary>Météo de la page d'accueil</summary><div><form id="fme"><label for="npa">Code postal</label><input id="npa" inputmode="numeric" maxlength="4" required placeholder="ex. 1003"><button class="btn">Chercher</button><p class="erreur" role="alert"></p></form><div id="lieux" role="status"></div><p class="gris petit">Le même lieu pour toute la famille.</p></div></details>
    <details class="section" id="s-ia"><summary>Lecture des tickets par l'IA</summary><div><p id="iae">${moi.ia ? 'Activée : une nouvelle photo de ticket remplit les cases toute seule.' : 'Pas encore activée.'}</p>
    <form id="fia"><label for="iac">Clé IA (Anthropic)</label><input id="iac" type="password" autocomplete="off" required placeholder="${moi.ia ? 'déjà enregistrée' : 'sk-ant-…'}"><p class="gris petit">La photo du ticket est envoyée à Anthropic pour être lue, et chaque lecture coûte quelques centimes sur votre compte. La clé reste sur votre site.</p>
    <button class="btn">Enregistrer et tester</button><p class="erreur" role="alert"></p></form><button class="btn danger" type="button" id="iax" ${moi.ia ? '' : 'hidden'}>Retirer la clé</button></div></details>
    <details class="section" id="s-kdrive"><summary>Copie des tickets sur kDrive</summary><div><p id="sit" class="${r.erreur ? 'erreur' : 'gris'}">${esc(situation)}</p>
    <form id="fk"><label for="ki">ID kDrive</label><input id="ki" inputmode="numeric" required value="${esc(r.kdrive_id)}"><p class="gris petit">Le nombre dans l'adresse de votre kDrive, après « /drive/ ».</p>
    <label for="ku">E-mail du compte Infomaniak</label><input id="ku" type="email" autocomplete="off" required value="${esc(r.kdrive_user)}">
    <label for="kp">Mot de passe d'application</label><input id="kp" type="password" autocomplete="new-password" ${r.kdrive_mdp_enregistre ? 'placeholder="déjà enregistré"' : 'required'}>
    <label for="kd">Dossier</label><input id="kd" required value="${esc(r.kdrive_dossier)}"><p class="gris petit">Le nom exact d'un dossier qui existe dans kDrive. Choisissez un dossier privé.</p>
    <button class="btn">Enregistrer et tester</button><p class="erreur" role="alert"></p></form>
    </div></details><details class="section" id="s-mdp"><summary>Mot de passe de la famille</summary><div><form id="fm"><label for="ma">Actuel</label><input id="ma" type="password" autocomplete="current-password" required>
    <label for="mn">Nouveau (10 caractères ou plus)</label><input id="mn" type="password" autocomplete="new-password" minlength="10" required>
    <div class="idee"><label><input type="checkbox" id="mv"><span>Afficher les mots de passe</span></label></div>
    <button class="btn">Changer</button><p class="erreur" role="alert"></p><p class="gris petit" id="mok">Les autres téléphones devront le saisir à nouveau, et les liens et QR codes déjà envoyés ne marcheront plus.</p></form>
    </div></details><details class="section" id="s-maj"><summary>Mise à jour de l'application</summary><div><div id="maj"><p class="gris">Recherche d'une nouvelle version…</p></div></div></details><button class="btn clair" id="sortir">Se déconnecter</button>`;
  montrerMaj().catch(e => { if ($('#maj')) $('#maj').innerHTML = `<p class="erreur">${esc(e.message)}</p>`; });
  montrerPush().catch(e => { if ($('#push')) $('#push').innerHTML = `<p class="erreur">${esc(e.message)}</p>`; });
  if ($('#fq')) $('#fq').onsubmit = e => { e.preventDefault(); agir($('#fq .btn'), $('#fq .erreur'), async () => {
    const [{ default: qrcode }, x] = await Promise.all([import('./qrcode.js'), api('POST', 'inviter', { prenom: $('#qp').value })]);
    const code = qrcode(0, 'M'); const lien = location.origin + location.pathname + '#/code/' + x.code; code.addData(lien); code.make();
    const n = code.getModuleCount(), t = 8, c = document.createElement('canvas'); c.width = c.height = (n + 8) * t; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code de connexion');
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (code.isDark(i, k)) g.fillRect((k + 4) * t, (i + 4) * t, t, t);
    const message = `Bonjour ${x.prenom}, voici ton accès à l'application Ema's Tolo. Touche ce lien :\n${lien}\n\nSi l'application demande un mot de passe, écris ce code : ${x.code}\nValable 24 heures, à garder pour toi.`;
    $('#qr').innerHTML = `<p><b>${esc(x.prenom)}</b> scanne ce code avec l'appareil photo.</p><a class="btn clair" id="wa" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">Envoyer le lien par WhatsApp</a><p>Si l'application demande encore un mot de passe après l'ajout à l'écran d'accueil, saisir : <b class="code">${x.code.replace(/(.{5})/, '$1 ')}</b></p><p class="gris petit">Valable 24 heures. Ne le montrez qu'à la famille.</p>`;
    $('#qr').prepend(c); c.scrollIntoView({ block: 'center' }); }); };
  brancherGens(() => { if (!gens.length) return vue(); $('#fg .btn').textContent = 'Enregistré'; });
  const montrerAgendas = l => { $('#ags').innerHTML = l.map(a => `<div class="rang"><span>${esc(a.nom)}</span><button type="button" data-a="${a.id}">Retirer</button></div>`).join('') || '<p class="gris">Aucun agenda relié.</p>';
    $app.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { try { montrerAgendas(await api('DELETE', 'agendas/' + b.dataset.a)); } catch (e) { $('#fa .erreur').textContent = e.message; } }); };
  montrerAgendas(agendas);
  $('#fa').onsubmit = e => { e.preventDefault(); agir($('#fa .btn'), $('#fa .erreur'), async () => { montrerAgendas(await api('POST', 'agendas', { nom: $('#an').value, adresse: $('#aa').value })); $('#fa').reset(); }); };
  const ia = x => { moi.ia = x.ia; $('#iae').textContent = x.ia ? 'Clé acceptée : une nouvelle photo de ticket remplit les cases toute seule.' : 'La clé est retirée.'; $('#iac').value = ''; $('#iac').placeholder = x.ia ? 'déjà enregistrée' : 'sk-ant-…'; $('#iax').hidden = !x.ia; };
  $('#fme').onsubmit = e => { e.preventDefault(); $('#lieux').innerHTML = ''; agir($('#fme .btn'), $('#fme .erreur'), async () => {
    const npa = $('#npa').value.trim(), l = await api('GET', 'lieux?npa=' + encodeURIComponent(npa)); if (!actuelle()) return;
    const choisir = async id => { const x = await api('PUT', 'meteo', { npa, id }); if (actuelle()) $('#lieux').innerHTML = `<p><b>Météo réglée pour ${esc(x.lieu)}.</b></p>`; };
    if (l.length === 1) return choisir(l[0].id);
    $('#lieux').innerHTML = `<p>Quel lieu ?</p>${l.map(x => `<button class="btn clair" type="button" data-l="${x.id}">${esc(x.nom)}</button>`).join('')}`;
    $app.querySelectorAll('[data-l]').forEach(b => b.onclick = () => agir(b, $('#fme .erreur'), () => choisir(+b.dataset.l))); }); };
  if (location.hash === '#/reglages/meteo') { $('#s-notif').open = false; $('#s-meteo').open = true; }
  $('#fia').onsubmit = e => { e.preventDefault(); agir($('#fia .btn'), $('#fia .erreur'), async () => ia(await api('PUT', 'ia', { cle: $('#iac').value }))); };
  $('#iax').onclick = () => agir($('#iax'), $('#fia .erreur'), async () => ia(await api('DELETE', 'ia')));
  $('#sortir').onclick = async () => { await api('POST', 'sortir').catch(() => {}); (await import('./lot.js')).oublier(); moi = null; pushVu = false; entrer(); };
  $('#fk').onsubmit = e => { e.preventDefault(); agir($('#fk .btn'), $('#fk .erreur'), async () => {
    const x = await api('PUT', 'reglages', { kdrive_id: $('#ki').value, kdrive_user: $('#ku').value, kdrive_pass: $('#kp').value, kdrive_dossier: $('#kd').value });
    $('#sit').className = 'gris'; $('#sit').textContent = `Connexion réussie. Les tickets sont copiés dans « ${x.dossier} ».`; $('#kp').value = ''; $('#sit').scrollIntoView({ block: 'center' }); }); };
  $('#mv').onchange = e => { $('#ma').type = $('#mn').type = e.target.checked ? 'text' : 'password'; };
  $('#fm').onsubmit = e => { e.preventDefault(); agir($('#fm .btn'), $('#fm .erreur'), async () => { await api('PUT', 'mdp', { ancien: $('#ma').value, nouveau: $('#mn').value }); $('#fm').reset(); $('#mok').textContent = 'Mot de passe changé.'; }); };
}

// ---------- Repas
const ajouterJours = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const jourLong = d => new Intl.DateTimeFormat('fr-CH', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));
const nomJour = d => d === auj() ? 'Aujourd\'hui, ' + jourLong(d) : jourLong(d);
let decalage = 0;
const formulaireGens = gens => `<form id="fg"><p class="gris petit">Un prénom par case. Videz une case pour retirer la personne et ses présences.</p><div class="noms">${[...gens, ...Array(Math.max(1, 6 - gens.length)).fill({ nom: '' })].map((p, i) => `<input aria-label="Prénom ${i + 1}" maxlength="30" data-id="${p.id || ''}" placeholder="Prénom ${i + 1}" value="${esc(p.nom)}">`).join('')}</div><button class="btn">Enregistrer les prénoms</button><p class="erreur" role="alert"></p></form>`;
function brancherGens(fini) {
  $('#fg').onsubmit = e => { e.preventDefault(); let ok; agir($('#fg .btn'), $('#fg .erreur'), async () => {
    const l = await api('PUT', 'personnes', { personnes: [...$app.querySelectorAll('#fg input')].map(i => ({ id: i.dataset.id, nom: i.value })) });
    $('#fg').outerHTML = formulaireGens(l); brancherGens(fini); ok = true; }).then(() => ok && fini()); };
}
// Présences : pas de ligne = pas encore répondu
const ETATS = { oui: ['✓', 'Présent'], non: ['✗', 'Non présent'], peutetre: ['?', 'Peut-être'] }, SUITE = { '': 'oui', oui: 'non', non: 'peutetre', peutetre: '' };
function marquer(b, etat) { b.dataset.etat = etat; b.querySelector('i').textContent = etat ? ETATS[etat][0] + ' ' : ''; b.setAttribute('aria-label', `${b.dataset.nom} : ${etat ? ETATS[etat][1] : 'pas encore répondu'}`); }
async function repas(actuelle) {
  const du = ajouterJours(auj(), decalage * 7), s = await api('GET', 'repas?du=' + du); if (!actuelle()) return;
  if (!s.personnes.length) {
    $app.innerHTML = `<h1>Qui mange à la maison ?</h1>${formulaireGens([])}`; brancherGens(vue); return;
  }
  const cle = (...x) => x.join('|');
  const montrer = s => {
    const la = Object.fromEntries(s.presences.map(p => [cle(p.date, p.service, p.personne_id), p.etat])), plats = Object.fromEntries(s.plats.map(p => [cle(p.date, p.service), p.plat]));
    $app.innerHTML = `<div class="sem"><button class="btn clair" id="av" aria-label="7 jours avant">‹</button><span>${jour(du).slice(0, 5)} au ${jour(ajouterJours(du, 6)).slice(0, 5)}</span><button class="btn clair" id="ap" aria-label="7 jours après">›</button></div>
      <p class="petit gris legende">Touchez un prénom pour changer sa réponse.<span>${Object.entries(ETATS).map(([k, [i, t]]) => `<b data-etat="${k}">${i} ${t}</b>`).join('')}</span></p><p class="erreur" role="alert"></p>${[0, 1, 2, 3, 4, 5, 6].map(n => { const d = ajouterJours(du, n); return `<section class="jour"><h2>${nomJour(d)}</h2>${['midi', 'soir'].map(v => { const p = plats[cle(d, v)];
        return `<div class="service"><a href="#/plat/${d}/${v}"><b>${v === 'midi' ? 'Midi' : 'Soir'}</b><span class="${p ? '' : 'vide'}">${p ? esc(p) : 'Choisir un plat'}</span><small class="gris" data-n></small></a>
        <div class="gens">${s.personnes.map(g => `<button type="button" data-k="${cle(d, v, g.id)}" data-nom="${esc(g.nom)}" data-etat="${la[cle(d, v, g.id)] || ''}"><i></i>${esc(g.nom)}</button>`).join('')}</div></div>`; }).join('')}</section>`; }).join('')}
      <button class="btn clair" id="rep">Reprendre les présences des 7 jours d'avant</button><a class="btn clair" href="#/idees">Voir les idées de repas</a>`;
    const compter = () => $app.querySelectorAll('.service').forEach(x => { const n = x.querySelectorAll('[data-etat=oui]').length; x.querySelector('[data-n]').textContent = n ? n + ' à table' : ''; });
    compter();
    $app.querySelectorAll('[data-k]').forEach(b => {
      const [date, service, personne_id] = b.dataset.k.split('|'); let garde = b.dataset.etat, minuterie, file = Promise.resolve(); marquer(b, garde);
      // On attend la fin des touches : seule la dernière réponse est envoyée
      const envoyer = () => { clearTimeout(minuterie); minuterie = 0; document.removeEventListener('visibilitychange', envoyer); file = file.then(async () => {
        const etat = b.dataset.etat; if (etat === garde) return;
        try { await api('PUT', 'presence', { date, service, personne_id, etat }); garde = etat; }
        catch (e) { if (!minuterie) marquer(b, garde); if (actuelle()) { compter(); $('.erreur').textContent = e.message; scrollTo(0, 0); } } }); return file; };
      b.onclick = () => { marquer(b, SUITE[b.dataset.etat]); compter(); $('.erreur').textContent = ''; clearTimeout(minuterie); minuterie = setTimeout(envoyer, 700); document.addEventListener('visibilitychange', envoyer); };
    });
    $('#av').onclick = () => { decalage--; vue(); }; $('#ap').onclick = () => { decalage++; vue(); };
    $('#rep').onclick = () => agir($('#rep'), $('.erreur'), async () => { const x = await api('POST', 'presences/reprendre', { du }); if (actuelle()) { montrer(x); scrollTo(0, 0); } });
  };
  montrer(s);
}
async function choisirPlat(actuelle, date, service) {
  const [{ idees: l }, s] = await Promise.all([api('GET', 'idees'), api('GET', 'repas?du=' + date)]); if (!actuelle()) return;
  const prevu = s.plats.find(p => p.date === date && p.service === service)?.plat || '';
  l.sort((a, b) => b.envies.length - a.envies.length);
  $app.innerHTML = `<h1>${jourLong(date)}, ${service}</h1><form><label for="plat">Plat</label><input id="plat" maxlength="100" value="${esc(prevu)}" placeholder="Écrire un plat"><button class="btn">Enregistrer</button>
    ${prevu ? '<button type="button" class="btn danger" id="vider">Retirer ce plat</button>' : ''}<p class="erreur" role="alert"></p></form>
    <h2>Ou choisir une idée</h2><p class="gris petit">Les plats dont quelqu'un a envie sont en premier.</p><ul class="liste">${l.map((i, n) => `<li><button class="choix" data-n="${n}">${esc(i.nom)}${i.envies.length ? `<small>Envie : ${esc(i.envies.join(', '))}</small>` : ''}</button></li>`).join('')}</ul><a class="btn danger" href="#/repas">Annuler</a>`;
  const poser = (b, plat) => agir(b, $('.erreur'), async () => { await api('PUT', 'plat', { date, service, plat }); location.replace('#/repas'); });
  $('form').onsubmit = e => { e.preventDefault(); poser($('form .btn'), $('#plat').value); };
  if (prevu) $('#vider').onclick = e => poser(e.target, '');
  $app.querySelectorAll('[data-n]').forEach(b => b.onclick = () => poser($('form .btn'), l[b.dataset.n].nom));
}
async function idees(actuelle) {
  const x = await api('GET', 'idees'); if (!actuelle()) return;
  $app.innerHTML = `<h1>Idées de repas</h1><p class="gris">Cochez ce dont vous avez envie. Ces plats seront proposés en premier.</p><p class="erreur" role="alert"></p><div id="l"></div>
    <form><label for="n">Ajouter une idée</label><input id="n" maxlength="100" required><button class="btn">Ajouter</button></form>`;
  const montrer = ({ categories, idees }) => {
    $('#l').innerHTML = categories.map(c => { const l = idees.filter(i => i.categorie === c); return l.length ? `<h2>${c}</h2><ul class="liste">${l.map(i => `<li class="idee"><label><input type="checkbox" data-i="${i.id}" ${i.envies.includes(moi.prenom) ? 'checked' : ''}><span>${esc(i.nom)}${i.envies.length ? `<br><small>${esc(i.envies.join(', '))}</small>` : ''}</span></label><button type="button" data-x="${i.id}" aria-label="Retirer ${esc(i.nom)}">Retirer</button></li>`).join('')}</ul>` : ''; }).join('');
    const faire = async f => { $('.erreur').textContent = ''; try { const r = await f(); if (actuelle()) montrer(r); } catch (e) { if (actuelle()) { montrer({ categories, idees }); $('.erreur').textContent = e.message; scrollTo(0, 0); } } };
    $app.querySelectorAll('[data-i]').forEach(b => b.onchange = () => faire(() => api('PUT', 'idees/' + b.dataset.i, { envie: b.checked })));
    $app.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { if (confirm('Retirer cette idée pour toute la famille ?')) faire(() => api('DELETE', 'idees/' + b.dataset.x)); });
  };
  montrer(x);
  $('form').onsubmit = e => { e.preventDefault(); agir($('form .btn'), $('.erreur'), async () => { montrer(await api('POST', 'idees', { nom: $('#n').value })); $('#n').value = ''; }); };
}

// ---------- Agenda (lu chez iCloud ou Google)
const p2 = n => String(n).padStart(2, '0');
const isoJour = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function lireAgenda(ICAL, texte, du, au) {
  const cal = new ICAL.Component(ICAL.parse(texte)), out = [];
  if (cal.name !== 'vcalendar') throw new Error('pas un agenda');
  for (const z of cal.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(z);
  const tous = cal.getAllSubcomponents('vevent'), estExc = v => v.hasProperty('recurrence-id'), uid = v => v.getFirstPropertyValue('uid');
  const maitres = new Set(tous.filter(v => !estExc(v)).map(uid)), exc = new Map();
  for (const v of tous) if (estExc(v)) exc.set(uid(v), [...(exc.get(uid(v)) || []), v]);
  const limite = new Date(au + 'T23:59:59'); limite.setDate(limite.getDate() + 31);   // une date déplacée peut revenir dans la période
  const ajouter = (ev, debut, fin) => {
    if (ev.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const entier = debut.isDate, a = debut.toJSDate(), b = fin.toJSDate();
    const dernier = new Date(Math.max(a, b - 1)), jour = isoJour(a), jourFin = isoJour(dernier);
    if (jourFin < du || jour > au) return;
    out.push({ uid: ev.uid, titre: String(ev.summary || 'Occupé').slice(0, 200), lieu: String(ev.location || '').slice(0, 200), jour, jourFin,
      heure: entier ? '' : `${p2(a.getHours())}:${p2(a.getMinutes())}`, heureFin: entier || +a === +b ? '' : `${p2(b.getHours())}:${p2(b.getMinutes())}` });
  };
  for (const v of tous) {
    if (estExc(v) && maitres.has(uid(v))) continue;
    try {
      const ev = new ICAL.Event(v, { exceptions: estExc(v) ? [] : exc.get(uid(v)) || [] });
      if (estExc(v) || !ev.isRecurring()) { ajouter(ev, ev.startDate, ev.endDate); continue; }
      const it = ev.iterator(); let t;
      for (let n = 0; n < 20000 && (t = it.next()) && t.toJSDate() <= limite; n++) { const o = ev.getOccurrenceDetails(t); ajouter(o.item, o.startDate, o.endDate); }
    } catch (e) { console.error('Événement illisible ignoré :', e.message); }
  }
  return out;
}

async function evenements() {
  const [{ default: ICAL }, l] = await Promise.all([import('./ical.min.js'), api('GET', 'evenements')]);
  const du = auj(), au = ajouterJours(du, 45), vus = new Set(), x = { agendas: l, evenements: [], erreurs: [], notes: [] };
  l.forEach((a, i) => {
    // Une panne courte n'inquiète personne : on dit seulement de quand datent les rendez-vous
    const lu = new Date(a.quand * 1000), age = Date.now() - lu, le = lu.toLocaleString('fr-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    if (a.erreur && age > 2 * 3600000) x.erreurs.push(`${a.nom} : ${a.erreur}.${a.contenu ? ` Rendez-vous du ${le}.` : ''}`);
    else if (a.erreur) x.notes.push(`${a.nom} : dernière lecture le ${le}`);
    if (a.contenu) try { for (const e of lireAgenda(ICAL, a.contenu, du, au)) { const k = e.uid + e.jour + e.heure; if (!vus.has(k)) { vus.add(k); x.evenements.push({ ...e, affiche: e.jour < du ? du : e.jour, agenda: i }); } } }
    catch (e) { console.error(e); x.erreurs.push(`${a.nom} : agenda illisible`); }
  });
  x.evenements.sort((a, b) => (a.affiche + a.heure).localeCompare(b.affiche + b.heure));
  return x;
}
const ligneEvt = (x, e, d) => `<div class="evt c${e.agenda % 6}"><i></i><span class="petit">${e.jour < d ? 'en cours' : e.heure || 'journée'}</span>
      <div><b>${esc(e.titre)}</b><span class="petit gris">${esc([x.agendas[e.agenda].nom, e.jourFin > d ? 'jusqu\'au ' + jour(e.jourFin) : e.heureFin && 'jusqu\'à ' + e.heureFin, e.lieu].filter(Boolean).join(', '))}</span></div></div>`;
async function agenda(actuelle) {
  $app.innerHTML = '<p class="gris">Lecture des agendas…</p>';
  const x = await evenements(); if (!actuelle()) return;
  if (!x.agendas.length) { $app.innerHTML = '<h1>Agenda</h1><p>Votre calendrier n\'est pas encore relié.</p><a class="btn" href="#/reglages">Relier un agenda</a>'; return; }
  const jours = [...new Set(x.evenements.map(e => e.affiche))], a = s => x.agendas.some(g => g.source === s), ajouts = [];
  if (a('icloud')) ajouts.push([/iPhone|iPad/.test(navigator.userAgent) ? 'calshow://' : 'https://www.icloud.com/calendar/', 'Ajouter dans Calendrier']);
  if (a('google')) ajouts.push(['https://calendar.google.com/calendar/render?action=TEMPLATE', 'Ajouter dans Google Agenda']);
  $app.innerHTML = `<h1>Agenda</h1>${x.erreurs.map(e => `<p class="erreur">${esc(e)}</p>`).join('')}${x.notes.map(e => `<p class="petit gris">${esc(e)}</p>`).join('')}
    ${jours.map(d => `<section class="jour"><h2>${nomJour(d)}</h2>${x.evenements.filter(e => e.affiche === d).map(e => ligneEvt(x, e, d)).join('')}</section>`).join('') || '<p class="gris">Rien de prévu dans les 45 prochains jours.</p>'}
    ${ajouts.map(([h, t]) => `<a class="btn ${ajouts.length === 1 ? 'ajout' : ''}" href="${h}" ${h.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>${t}</a>`).join('')}`;
}

// ---------- Accueil : l'essentiel du jour
// Symboles de MétéoSuisse : [icône, texte officiel]
const CIEL = { 1: ['☀️', 'ensoleillé'], 2: ['🌤️', 'assez ensoleillé, quelques passages nuageux'], 3: ['⛅', 'en partie ensoleillé, passages nuageux parfois denses'], 4: ['🌥️', 'nuageux'], 5: ['☁️', 'très nuageux'], 6: ['🌦️', 'éclaircies, averses isolées'], 7: ['🌨️', 'éclaircies, averses isolées de pluie et neige mêlées'], 8: ['🌨️', 'éclaircies, giboulées de neige'], 9: ['🌧️', 'nuageux, quelques averses'], 10: ['🌨️', 'nuageux, quelques averses de pluie et neige mêlées'], 11: ['🌨️', 'nuageux, quelques averses de neige'], 12: ['⛈️', 'éclaircies, faiblement orageux'], 13: ['⛈️', 'éclaircies, orageux'], 14: ['🌧️', 'très nuageux, faibles pluies'], 15: ['🌨️', 'très nuageux, faibles chutes de pluie et neige mêlées'], 16: ['🌨️', 'très nuageux, faibles chutes de neige'], 17: ['🌧️', 'très nuageux, pluies intermittentes'], 18: ['🌨️', 'très nuageux, chutes intermittentes de pluie et neige mêlées'], 19: ['🌨️', 'très nuageux, chutes de neige intermittentes'], 20: ['🌧️', 'très nuageux, pluie continue'], 21: ['🌨️', 'très nuageux, fréquentes chutes de pluie et neige mêlées'], 22: ['🌨️', 'très nuageux, fortes chutes de neige'], 23: ['⛈️', 'très nuageux, faiblement orageux'], 24: ['⛈️', 'très nuageux, orageux'], 25: ['⛈️', 'très nuageux, très orageux'], 26: ['🌤️', 'nuages élevés'], 27: ['☁️', 'stratus'], 28: ['🌫️', 'brouillard'], 29: ['🌦️', 'belles éclaircies, averses éparses'], 30: ['🌨️', 'belles éclaircies, giboulées de neige'], 31: ['🌨️', 'belles éclaircies, giboulées de pluie et de neige mêlées'], 32: ['🌦️', 'éclaircies, quelques averses'], 33: ['🌧️', 'rares éclaircies, fréquentes averses'], 34: ['🌨️', 'rares éclaircies, fréquentes averses de neige'], 35: ['☁️', 'couvert et sec'], 36: ['⛈️', 'partiellement ensoleillé, orageux'], 37: ['⛈️', 'partiellement ensoleillé, averses de neige orageuses'], 38: ['⛈️', 'nuageux, averses orageuses'], 39: ['⛈️', 'nuageux, averses de neige orageuses'], 40: ['⛈️', 'très nuageux, faiblement orageux'], 41: ['⛈️', 'nuageux, faiblement orageux'], 42: ['⛈️', 'très nuageux, averses de neige orageuses'] };
async function meteo(actuelle) {
  const m = await api('GET', 'meteo'), z = $('#meteo'); if (!actuelle() || !z) return;
  if (!m.lieu) { z.innerHTML = '<p class="service"><a href="#/reglages/meteo">Choisir le lieu pour la météo</a></p>'; z.hidden = false; return; }
  const d = auj(), l = m.jours.filter(j => j.date >= d).slice(0, 4), nom = j => j.date === d ? 'Aujourd\'hui' : new Date(j.date + 'T12:00:00').toLocaleDateString('fr-CH', { weekday: 'long' }), deg = n => Math.round(n) + '°';
  if (!l.length) { z.innerHTML = '<p class="service gris">Météo indisponible pour le moment.</p>'; z.hidden = false; return; }
  z.innerHTML = `<div class="ciel">${l.map((j, i) => `<button type="button" data-j="${i}"><span class="petit">${i ? nom(j).slice(0, 3) + '.' : nom(j)}</span><i aria-hidden="true">${(CIEL[j.symbole] || ['🌡️'])[0]}</i><b>${deg(j.max)}</b><span class="petit gris">${deg(j.min)}</span><span class="petit eau">${j.pluie >= .1 ? (j.pluie < 1 ? '< 1' : Math.round(j.pluie)) + ' mm' : 'sec'}</span></button>`).join('')}</div>
    <p class="petit" id="temps" role="status"></p><p class="petit gris source">${esc(m.lieu)}, ${new Date(m.quand * 1000).toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })}. Source : MétéoSuisse</p>`;
  const dire = i => { $('#temps').textContent = `${nom(l[i])} : ${(CIEL[l[i].symbole] || ['', 'prévision'])[1]}`; z.querySelectorAll('[data-j]').forEach((b, k) => b.setAttribute('aria-pressed', k === i)); };
  z.querySelectorAll('[data-j]').forEach((b, i) => b.onclick = () => dire(i)); dire(0); z.hidden = false;
}

async function accueil(actuelle) {
  const d = auj(), s = await api('GET', 'repas?du=' + d); if (!actuelle()) return;
  if (!s.personnes.length) { $app.innerHTML = `<h1>Bienvenue ${esc(moi.prenom)}</h1><p>Pour commencer, qui mange à la maison ?</p>${formulaireGens([])}`; brancherGens(vue); return; }
  const mienne = s.personnes.find(p => p.nom.toLowerCase() === moi.prenom.toLowerCase());
  const reponse = (v, id) => s.presences.find(p => p.date === d && p.service === v && p.personne_id === id)?.etat || '';
  const table = v => { const l = e => s.personnes.filter(p => reponse(v, p.id) === e).map(p => esc(p.nom)), o = l('oui'), t = l('peutetre'), n = l('non');
    return [o.length ? `${o.length} à table : ${o.join(', ')}` : 'Personne d\'inscrit', t.length && `Peut-être : ${t.join(', ')}`, n.length && `Non présent : ${n.join(', ')}`].filter(Boolean).join('<br>'); };
  $app.innerHTML = `<h1>Bonjour ${esc(moi.prenom)}</h1><p class="gris date">${jourLong(d)}</p><section class="jour" id="meteo" aria-label="Météo"><p class="service gris">Météo…</p></section><button class="btn table" type="button" id="table">À table !</button><p class="petit gris" id="appel" role="status">Prévient tous les téléphones que le repas est prêt.</p><p class="erreur" role="alert"></p>
    <section class="jour"><h2>À table aujourd'hui</h2>${['midi', 'soir'].map(v => { const p = s.plats.find(x => x.date === d && x.service === v)?.plat;
      return `<div class="service"><a href="#/plat/${d}/${v}"><b>${v === 'midi' ? 'Midi' : 'Soir'}</b><span class="${p ? '' : 'vide'}">${p ? esc(p) : 'Choisir un plat'}</span></a>
      <p class="petit gris" data-t="${v}">${table(v)}</p>${mienne ? `<div class="gens reponse">${Object.entries(ETATS).map(([k, [i, t]]) => `<button type="button" data-v="${v}" data-r="${k}" data-etat="${reponse(v, mienne.id) === k ? k : ''}" aria-pressed="${reponse(v, mienne.id) === k}"><i aria-hidden="true">${i}</i>${t}</button>`).join('')}</div>` : ''}</div>`; }).join('')}</section>
    <section class="jour"><h2>Prochains rendez-vous</h2><div id="rdv"><p class="service gris">Lecture des agendas…</p></div></section>
    <a class="btn" href="#/repas">Planning des repas</a><a class="btn clair" href="#/ajouter">Ajouter un ticket</a>`;
  $('#table').onclick = () => agir($('#table'), $('.erreur'), async () => {
    const x = await api('POST', 'table'); if ($('#appel')) $('#appel').textContent = `C'est parti : ${x.telephones} téléphone${x.telephones > 1 ? 's' : ''} prévenu${x.telephones > 1 ? 's' : ''}.`; });
  $app.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => {
    const service = b.dataset.v, etat = b.dataset.etat ? '' : b.dataset.r, freres = [...$app.querySelectorAll(`[data-v=${service}]`)]; freres.forEach(x => x.disabled = true); $('.erreur').textContent = '';
    try {
      await api('PUT', 'presence', { date: d, service, personne_id: mienne.id, etat });
      s.presences = s.presences.filter(p => !(p.date === d && p.service === service && p.personne_id === mienne.id));
      if (etat) s.presences.push({ date: d, service, personne_id: mienne.id, etat });
      if (actuelle()) { freres.forEach(x => { x.dataset.etat = x.dataset.r === etat ? etat : ''; x.setAttribute('aria-pressed', x.dataset.r === etat); }); $(`[data-t=${service}]`).innerHTML = table(service); }
    } catch (e) { if (actuelle()) $('.erreur').textContent = e.message; } finally { freres.forEach(x => x.disabled = false); }
  });
  meteo(actuelle).catch(() => { if (actuelle()) $('#meteo').hidden = true; });
  // Les agendas peuvent être lents : le reste de la page n'attend pas
  evenements().then(x => { if (!actuelle()) return;
    const h = new Date().toTimeString().slice(0, 5), l = x.evenements.filter(e => !(e.jourFin === d && e.heureFin && e.heureFin <= h)).slice(0, 4); let dernier = '';
    $('#rdv').innerHTML = !x.agendas.length ? '<div class="service"><a href="#/reglages"><span class="vide">Relier un agenda</span></a></div>'
      : (l.map(e => { const t = e.affiche !== dernier ? `<h3>${nomJour(dernier = e.affiche)}</h3>` : ''; return t + ligneEvt(x, e, e.affiche); }).join('') || (x.erreurs.length ? '' : '<p class="service gris">Rien de prévu.</p>'))
        + x.erreurs.map(e => `<p class="service erreur">${esc(e)}</p>`).join('') + x.notes.map(e => `<p class="service petit gris">${esc(e)}</p>`).join('');
  }).catch(e => { if (actuelle()) $('#rdv').innerHTML = `<p class="service erreur">${esc(e.message)}</p>`; });
}

async function vue() {
  const n = ++numeroVue, actuelle = () => n === numeroVue && moi, inv = /^#\/code\/([a-z0-9]{10})$/.exec(location.hash);
  if (inv) {   // arrivée par le QR code
    history.replaceState(null, '', '#/');
    try { moi = await api('POST', 'entrer', { mdp: inv[1], invitation: true }); } catch (e) { entrer(); $('.erreur').textContent = e.message; return; }
  }
  if (!moi) { try { moi = await api('GET', 'moi'); } catch (e) { if (e.message !== 'Connexion nécessaire') $app.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; } }
  $haut.hidden = $bas.hidden = false;
  if (!pushVu) { pushVu = true; rafraichirPush(); }
  const h = location.hash.slice(1) || '/'; let r;
  const onglet = h === '/agenda' ? '#/agenda' : /^\/(tickets|budget|groupe|importer|ajouter|t\/)/.test(h) ? '#/tickets' : /^\/(repas|idees|plat\/)/.test(h) ? '#/repas' : h.startsWith('/reglages') ? '' : '#/';
  $bas.querySelectorAll('a').forEach(a => a.getAttribute('href') === onglet ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  try {
    if (h === '/ajouter') await formulaire(actuelle);
    else if (h === '/ajouter/nourriture') await formulaire(actuelle, undefined, true);
    else if (h === '/budget') await budget(actuelle);
    else if (h === '/groupe') await (await import('./lot.js')).page(actuelle);
    else if (h === '/importer') await importer(actuelle);
    else if (h === '/reglages' || h === '/reglages/meteo') await reglages(actuelle);
    else if ((r = /^\/t\/(\d+)\/modifier$/.exec(h))) await formulaire(actuelle, r[1]);
    else if ((r = /^\/t\/(\d+)$/.exec(h))) await detail(actuelle, r[1]);
    else if (h === '/tickets') await tickets(actuelle);
    else if (h === '/agenda') await agenda(actuelle);
    else if (h === '/idees') await idees(actuelle);
    else if ((r = /^\/plat\/(\d{4}-\d\d-\d\d)\/(midi|soir)$/.exec(h))) await choisirPlat(actuelle, r[1], r[2]);
    else if (h === '/repas') await repas(actuelle);
    else await accueil(actuelle);
    scrollTo(0, 0);
  } catch (e) { if (actuelle()) $app.innerHTML = `<p class="erreur">${esc(e.message)}</p><a class="btn clair" href="#/">Retour à l\u2019accueil</a>`; }
}
addEventListener('hashchange', vue); vue();
// Au retour sur l'application, on reprend ce que les autres ont changé
let quitte = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) quitte = Date.now(); else if (moi && Date.now() - quitte > 60000 && /^#?\/?(agenda|tickets|budget|repas)?$/.test(location.hash)) vue(); });
