// Ajout groupé : une photo = un ticket. L'IA lit, la personne vérifie, puis on enregistre par paquets.
// L'état reste ici pendant la visite et sur le téléphone ensuite : quitter la page ne perd pas ce qui est lu.
export const reglage = { pause: 15000 };
const CLE = 'lot', JOURS = 6;
let lignes = [], file = [], choisies = [], enCours = 0, faits = 0, prevus = 0, arret = '', manque = 0, connus = new Set(), verrou = null, tour = 0, envois = 0;
const vues = new Set();
try { const o = JSON.parse(localStorage.getItem(CLE)); if (o && Date.now() - o.quand < JOURS * 86400000) { lignes = o.lignes; manque = o.manque; } } catch { /* rien à reprendre */ }
const garder = () => { try { const m = manque + envois + file.filter(x => x instanceof Blob).length; if (lignes.length || m) localStorage.setItem(CLE, JSON.stringify({ quand: Date.now(), lignes, manque: m })); else localStorage.removeItem(CLE); } catch { /* téléphone plein ou navigation privée */ } };
const lues = () => lignes.filter(l => l.lu), cle = l => l.date && l.montant !== null ? `${l.date}|${l.montant.toFixed(2)}` : '';
export const enAttente = () => lignes.length;
export function oublier() { tour++; lignes = []; file = []; choisies = []; vues.clear(); enCours = faits = prevus = manque = envois = 0; arret = ''; garder(); }
// Pourquoi ce ticket demande un coup d'œil ; vide quand il est prêt
function raison(l) {
  if (!l.date) return 'Date à compléter'; if (l.montant === null) return l.etranger ? `Ticket en ${l.etranger} : écrivez le prix en francs` : 'Prix à compléter';
  if (l.valide) return ''; if (!l.magasin) return 'Magasin non trouvé'; if (l.date.slice(0, 4) < String(new Date().getFullYear() - 1)) return 'Date ancienne : est-elle juste ?';
  const k = cle(l); return connus.has(k) || lignes.some(x => x !== l && x.lu && cle(x) === k && lignes.indexOf(x) < lignes.indexOf(l)) ? 'Même date et même prix qu\'un autre ticket' : '';
}
export async function insister(fn) {   // réseau coupé ou IA surchargée : on attend, puis on réessaie
  for (let i = 0; ; i++) try { return await fn(); } catch (e) { if (i >= 3 || (e.statut !== undefined && e.statut !== 503)) throw e; await new Promise(ok => setTimeout(ok, reglage.pause)); }
}
async function ouvrier() {
  const t = tour; enCours++;
  while (file.length && !arret && t === tour) {
    let x = file.shift();
    try {
      if (x instanceof Blob) {
        const f = x; envois++; let b; try { b = await preparer(f); } catch { b = null; }
        if (!b) { if (t === tour) { faits++; envois--; manque++; vues.delete(signe(f)); garder(); dessiner(); } continue; }
        let r; try { r = await insister(() => api('POST', 'fichiers', b)); } catch (e) { if (t === tour) { envois--; file.unshift(f); } throw e; }
        if (t !== tour) return; x = { id: r.id, type: r.type, lu: false, magasin: '', date: '', montant: null, categorie: 'Nourriture', objet: '' }; lignes.push(x); envois--; garder();
      }
      let o = null; try { o = await insister(() => api('POST', 'lire', { fichiers: [x.id] })); } catch (e) { if (![413, 422, 502].includes(e.statut)) { if (t === tour) file.unshift(x); throw e; } }
      if (t !== tour) return;
      if (o) { const etr = o.devise && o.devise !== 'CHF' && o.montant !== null; Object.assign(x, { magasin: o.magasin, date: o.date || '', montant: etr ? null : o.montant, categorie: o.categorie, objet: o.objet, etranger: etr ? `${o.devise} (${o.montant.toFixed(2)})` : '' }); }
      x.lu = true; faits++; garder(); dessiner();
    } catch (e) { if (t !== tour) return; arret = e.message; }
  }
  if (t !== tour) return; enCours--; garder(); dessiner();
  if (!enCours) { faits = prevus = 0; verrou?.release().catch(() => {}); verrou = null; dessiner(); }
}
async function lancer() {
  arret = ''; for (const l of lignes) if (!l.lu && !file.includes(l)) file.push(l);
  faits = 0; prevus = file.length; garder(); dessiner();
  try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* l'écran pourra s'éteindre */ }
  while (enCours < 2 && file.length) ouvrier();
}
document.addEventListener('visibilitychange', async () => { if (!document.hidden && enCours) try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* sans importance */ } });
const s = n => n > 1 ? 's' : '';
function ligneHtml(l, r) {
  return `<summary><span><b>${esc(l.magasin || 'Magasin ?')}</b><span class="petit gris">${l.date ? jour(l.date) : 'Date ?'}, ${esc(l.categorie)}</span>${r || l.erreur ? `<span class="petit etat bientot">${esc(l.erreur || r)}</span>` : ''}</span><span class="prix petit">${chf(l.montant) || 'Prix ?'}</span></summary><div class="fiche"></div>`;
}
function ouvrir(el, l) {
  const f = el.querySelector('.fiche'), n = l.id;
  f.innerHTML = `${l.type === 'application/pdf' ? `<a class="btn clair" href="api.php?r=fichiers/${n}" target="_blank">Ouvrir le PDF</a>` : `<a href="api.php?r=fichiers/${n}" target="_blank"><img class="photo" src="api.php?r=fichiers/${n}" alt="Photo du ticket"></a>`}
    <form><label for="m${n}">Magasin</label><input id="m${n}" maxlength="80" value="${esc(l.magasin)}"><div class="deux"><div><label for="d${n}">Date d'achat</label><input type="date" id="d${n}" required value="${l.date}"></div>
    <div><label for="p${n}">Prix (CHF)</label><input id="p${n}" inputmode="decimal" required placeholder="0.00" value="${l.montant === null ? '' : l.montant.toFixed(2)}"></div></div>
    <label for="c${n}">Catégorie</label><select id="c${n}">${moi.categories.map(c => `<option ${c === l.categorie ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <button class="btn">C'est bon</button><p class="erreur" role="alert"></p><button class="btn danger" type="button">Enlever ce ticket</button></form>`;
  const v = k => f.querySelector('#' + k + n).value.trim();
  f.querySelector('form').onsubmit = e => { e.preventDefault(); const t = v('p').replace(/['’\s]/g, '').replace(',', '.');
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) { f.querySelector('.erreur').textContent = 'Écrivez le prix, par exemple 45.90'; return; }
    const c = v('c'); if (c !== l.categorie) l.objet = ''; Object.assign(l, { magasin: v('m'), date: v('d'), montant: +t, categorie: c, valide: true, erreur: '' }); el.open = false; garder(); dessiner(); };
  f.querySelector('.danger').onclick = () => { lignes = lignes.filter(x => x !== l); el.open = false; garder(); dessiner(); };
}
function dessiner() {
  const z = $('#lot'); if (!z) return;
  const L = lues(), prets = L.filter(l => !raison(l)), reste = file.length + enCours, attend = lignes.length - L.length;
  $('#etat').innerHTML = enCours || (file.length && !arret) ? `<p><b>Lecture : ${faits} sur ${prevus}</b></p><progress max="${prevus}" value="${faits}"></progress><p class="petit gris">Gardez l'application ouverte. Vous pouvez déjà vérifier les tickets lus.</p>`
    : arret ? `<p class="erreur">${esc(arret)}</p><p>${reste} photo${s(reste)} pas encore lue${s(reste)}.</p><button class="btn" type="button" id="reprendre">Reprendre la lecture</button>`
    : choisies.length ? `<p><b>${choisies.length} photo${s(choisies.length)} choisie${s(choisies.length)}</b></p><p class="petit gris">La lecture coûtera environ ${chf(choisies.length * .02)} à ${chf(choisies.length * .05)} sur votre compte Anthropic.</p><button class="btn" type="button" id="lancer">Lire ${choisies.length > 1 ? 'ces tickets' : 'ce ticket'}</button><button class="btn danger" type="button" id="vider">Annuler ce choix</button>`
    : attend ? `<p>${attend} photo${s(attend)} pas encore lue${s(attend)}.</p><button class="btn" type="button" id="reprendre">Reprendre la lecture</button>` : '';
  $('#etat').hidden = !$('#etat').innerHTML; $('#choix').hidden = !!enCours || !!arret || !!file.length;
  $('#manque').textContent = manque && !enCours ? `${manque} photo${s(manque)} n'${manque > 1 ? 'ont' : 'a'} pas pu être envoyée${s(manque)}. Choisissez-${manque > 1 ? 'les' : 'la'} à nouveau.` : '';
  if ($('#lancer')) $('#lancer').onclick = () => { file.push(...choisies); choisies = []; manque = 0; lancer(); };
  if ($('#vider')) $('#vider').onclick = () => { for (const f of choisies) vues.delete(signe(f)); choisies = []; dessiner(); };
  if ($('#reprendre')) $('#reprendre').onclick = lancer;
  // Une fiche ouverte n'est jamais redessinée : la personne est peut-être en train d'écrire
  const la = new Map([...z.querySelectorAll('details')].map(e => [+e.dataset.id, e]));
  for (const l of L) {
    let el = la.get(l.id); la.delete(l.id); if (el?.open) continue; const r = raison(l), html = ligneHtml(l, r), ou = r || l.erreur ? '#averif' : '#prets';
    if (!el) { el = document.createElement('details'); el.dataset.id = l.id; el.ontoggle = () => { if (el.open) ouvrir(el, l); else { el.html = ''; dessiner(); } }; }
    if (el.html !== html) { el.innerHTML = html; el.html = html; } if (el.parentNode !== $(ou)) $(ou).append(el);
  }
  for (const e of la.values()) e.remove();
  const av = L.length - prets.length; $('#ta').hidden = !$('#averif').children.length; $('#tp').hidden = !$('#prets').children.length;
  $('#ta').textContent = `À vérifier (${av})`; $('#tp').textContent = `Prêts (${prets.length})`;
  $('#tout').hidden = !prets.length; if (!$('#tout').disabled) $('#tout').textContent = `Enregistrer ${prets.length > 1 ? `les ${prets.length} tickets prêts` : 'le ticket prêt'}`;
  $('#somme').textContent = prets.length ? `Total des tickets prêts : ${chf(prets.reduce((n, l) => n + l.montant, 0))}` : '';
  $('#hors').hidden = !prets.some(l => l.categorie !== 'Nourriture');
}
const signe = f => `${f.name}|${f.size}`;   // iPhone change la date du fichier à chaque choix
async function enregistrerTout() {
  const prets = lues().filter(l => !raison(l) && !l.erreur); let n = 0;
  for (let i = 0; i < prets.length; i += 40) {
    const lot = prets.slice(i, i + 40), r = await api('POST', 'tickets/lot', { tickets: lot.map(l => ({ fichier: l.id, magasin: l.magasin, date: l.date, montant: l.montant, categorie: l.categorie, objet: l.objet })) });
    lot.forEach((l, k) => { if (r.erreurs[k]) { l.erreur = r.erreurs[k]; return; } n++; connus.add(cle(l)); lignes = lignes.filter(x => x !== l); }); garder();
  }
  const mois = prets.map(l => l.date.slice(0, 7)).filter(m => m <= auj().slice(0, 7)).sort().pop(); if (mois) moisBudget = mois === auj().slice(0, 7) ? '' : mois;
  return n;
}
export async function page(actuelle) {
  const t = await api('GET', 'tickets'); if (!actuelle()) return; connus = new Set(t.map(cle).filter(Boolean));
  $app.innerHTML = `<h1>Plusieurs tickets</h1>${moi.ia ? '' : '<p class="bandeau">Il faut d\'abord une clé IA. Ajoutez-la dans Réglages, « Lecture des tickets par l\'IA ».</p><a class="btn" href="#/reglages">Ouvrir Réglages</a>'}
    <div id="choix"><p>Choisissez beaucoup de photos d'un coup. <b>Une photo = un ticket.</b></p><p class="petit gris">Un PDF avec les tickets de toute l'année ne marche pas ici. Pour Migros, <a href="#/importer">importez le fichier CSV</a> de votre compte.</p><label class="btn">Choisir les photos<input type="file" id="ph" accept="image/*,application/pdf" multiple></label></div><p class="erreur" id="manque" role="status"></p>
    <section class="jour somme" id="etat" hidden></section><p id="fini" role="status"></p><div id="lot"><h2 id="ta" hidden></h2><div class="tk" id="averif"></div><h2 id="tp" hidden></h2><div class="tk" id="prets"></div></div>
    <p id="somme"></p><p class="petit gris" id="hors" hidden>Les achats qui ne sont pas de la nourriture reçoivent 2 ans de garantie. Vous pourrez la changer dans chaque ticket.</p>
    <button class="btn" type="button" id="tout" hidden></button><p class="erreur" id="et" role="alert"></p><a class="btn clair" href="#/budget">Retour au budget</a>`;
  if (!moi.ia) $('#choix').remove(); const choix = $('#choix'); if (!choix) { const d = document.createElement('div'); d.id = 'choix'; d.hidden = true; $app.append(d); }
  else $('#ph').onchange = e => { for (const f of e.target.files) if (!vues.has(signe(f))) { vues.add(signe(f)); choisies.push(f); } e.target.value = ''; $('#fini').textContent = ''; dessiner(); };
  $('#tout').onclick = async () => { let n = 0; await agir($('#tout'), $('#et'), async () => { n = await enregistrerTout(); }); if (!actuelle()) return; if (n) $('#fini').textContent = `${n} ticket${s(n)} enregistré${s(n)}.`; dessiner(); if (n) scrollTo(0, 0); };
  dessiner();
}
