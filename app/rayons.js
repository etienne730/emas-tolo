// Articles des tickets classés par genre (chargé par app.js, dont les fonctions communes sont réutilisées)
const nb = n => (Math.abs(n) < .005 ? 0 : n).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomDe = (x, r) => r ? x.noms[r] : 'Pas encore trié';
export function tableau(x) {
  const l = x.genres.map(g => [nomDe(x, g.rayon), g.mois, g.an]); if (Math.abs(x.sans.an) >= .05 || Math.abs(x.sans.mois) >= .05) l.push([Math.abs(x.sans.an) < 1 ? 'Arrondis de caisse' : 'Sans détail', x.sans.mois, x.sans.an]);
  return `<table><thead><tr><th scope="col">Genre</th><th scope="col">Ce mois</th><th scope="col">12 mois</th></tr></thead><tbody>${l.map(([n, m, a]) => `<tr><th scope="row">${esc(n)}</th><td>${nb(m)}</td><td>${nb(a)}</td></tr>`).join('')}</tbody></table>`;
}
const COURTS = { nourriture: 'Nourriture', boissons: 'Boissons', hygiene: 'Hygiène', menage: 'Ménage', animaux: 'Animaux', autre: 'Autre', rabais: 'Rabais', '': 'Pas trié' };
// Une ligne par mois, une colonne par genre ; le nom du mois reste visible quand on fait glisser
function annee(x, mois) {
  const franc = n => { const v = Math.round(n); return v ? v.toLocaleString('de-CH') : '–'; }, ici = auj().slice(0, 7), finis = x.annee.filter(l => l.mois < ici && l.total > 0);
  const cols = [['Total', l => l.total], ...x.genres.map(g => [COURTS[g.rayon], l => l.genres[g.rayon] || 0])]; if (x.annee.some(l => Math.abs(l.sans) >= .5)) cols.push(['Sans détail', l => l.sans]);
  const somme = (l, f) => l.reduce((n, m) => n + f(m), 0), pied = (t, f) => `<tr><th scope="row">${t}</th>${cols.map(c => `<td>${franc(f(c[1]))}</td>`).join('')}</tr>`;
  return `<h2>Toute l'année</h2><p class="petit gris">En francs, sans les centimes. Faites glisser le tableau vers la gauche pour voir tous les genres.</p><div class="jour glisse" tabindex="0" role="region" aria-label="Tableau de toute l'année"><table><thead><tr><th scope="col">Mois</th>${cols.map(c => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead>
    <tbody>${x.annee.map(l => `<tr ${l.mois === mois ? 'class="ici"' : ''}><th scope="row"><button type="button" data-m="${l.mois}" aria-label="${nomMois(l.mois)}">${new Date(l.mois + '-15T12:00:00').toLocaleDateString('fr-CH', { month: 'short' })}</button></th>${cols.map(c => `<td>${franc(c[1](l))}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot>${pied('Total', f => somme(x.annee, f))}${finis.length ? pied('Par mois', f => somme(finis, f) / finis.length) : ''}</tfoot></table></div>${finis.length ? '<p class="petit gris">« Par mois » est la moyenne des mois terminés.</p>' : ''}`;
}
export async function page(actuelle, mois) {
  let x = await api('GET', 'rayons?mois=' + mois); if (!actuelle()) return; const ouverts = new Set();
  const pluriel = (n, t) => `${n} ${t}${n > 1 ? 's' : ''}`;
  const montrer = () => {
    $app.innerHTML = `<h1>Genres d'achats</h1><div class="sem"><button class="btn clair" type="button" id="av" aria-label="Mois d'avant">‹</button><span class="date">${nomMois(mois)}</span><button class="btn clair" type="button" id="ap" aria-label="Mois d'après" ${mois >= auj().slice(0, 7) ? 'disabled' : ''}>›</button></div>
      ${x.genres.length ? `<section class="jour">${tableau(x)}</section>` : '<p>Aucun ticket n\'a encore le détail de ses articles.</p>'}
      ${x.atrier ? (moi.ia ? `<button class="btn" type="button" id="trier">Trier ${pluriel(x.atrier, 'article')} avec l'IA</button>` : '<p class="bandeau">Pour trier les articles, ajoutez une clé IA dans <a href="#/reglages">Réglages</a>.</p>') : ''}
      ${moi.ia && x.photos ? `<button class="btn" type="button" id="photos">Lire le détail de ${pluriel(x.photos, 'ticket')} en photo</button>` : ''}
      ${moi.ia && x.photos ? '<p class="petit gris">L\'IA relit chaque photo : quelques centimes par ticket. L\'écran reste allumé pendant la lecture : laissez l\'application ouverte.</p>' : ''}
      <p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>
      ${x.genres.length ? annee(x, mois) : ''}
      ${x.genres.length ? `<h2>Articles des 12 mois</h2><p class="petit gris">Un article est au mauvais endroit ? Touchez-le pour changer son genre.</p>${x.genres.map(g => { const l = x.articles.filter(a => a.rayon === g.rayon); return `<details class="section" data-g="${g.rayon}" ${ouverts.has(g.rayon) ? 'open' : ''}><summary>${esc(nomDe(x, g.rayon))} (${l.length})</summary><div></div></details>`; }).join('')}` : ''}
      <details class="section"><summary>Ajouter le détail des tickets</summary><div><p><b>Migros :</b> <a href="#/importer">importez le fichier CSV</a> de votre compte. Les articles s'ajoutent aussi aux tickets déjà importés, et rien n'est compté deux fois.</p><p><b>Photos :</b> l'IA note les articles quand elle lit un nouveau ticket.</p><p><b>Autres fichiers Excel :</b> il n'y a que le total, donc ces tickets restent « Sans détail ».</p></div></details><a class="btn clair" href="#/budget">Retour au budget</a>`;
    const remplir = d => { const z = d.querySelector('div'); if (!d.open) { ouverts.delete(d.dataset.g); return; } ouverts.add(d.dataset.g); if (z.childElementCount) return;
      z.innerHTML = `<ul class="arts">${x.articles.filter(a => a.rayon === d.dataset.g).map(a => `<li><button type="button" data-cle="${esc(a.cle)}"><span>${esc(a.nom)}${a.n > 1 ? ` <span class="gris petit">${a.n} fois</span>` : ''}</span><span class="prix">${nb(a.an)}</span></button></li>`).join('')}</ul>`;
      z.querySelectorAll('[data-cle]').forEach(b => b.onclick = () => changer(b)); };
    $app.querySelectorAll('[data-g]').forEach(d => { d.ontoggle = () => remplir(d); remplir(d); });
    if ($('#trier')) $('#trier').onclick = () => lancer(false);
    if ($('#photos')) $('#photos').onclick = () => lancer(true);
    const aller = m => { moisBudget = m === auj().slice(0, 7) ? '' : m; location.hash = '#/genres/' + m; }; $app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => aller(b.dataset.m)); $('#av').onclick = () => aller(autreMois(mois, -1)); $('#ap').onclick = () => aller(autreMois(mois, 1));
  };
  const changer = b => {
    const a = x.articles.find(a => a.cle === b.dataset.cle), li = b.parentNode; if (li.querySelector('select')) { li.querySelector('select').remove(); return; }
    const s = document.createElement('select'); s.setAttribute('aria-label', 'Genre de ' + a.nom); s.innerHTML = `${a.rayon ? '' : '<option value="">Choisir…</option>'}${Object.entries(x.noms).map(([k, n]) => `<option value="${k}" ${k === a.rayon ? 'selected' : ''}>${esc(n)}</option>`).join('')}`; li.append(s); s.focus();
    s.onchange = async () => { s.disabled = true; $('.erreur').textContent = ''; try { await api('PUT', 'rayons', { cle: a.cle, rayon: s.value }); const n = await api('GET', 'rayons?mois=' + mois); if (!actuelle()) return; x = n; const y = scrollY; montrer(); scrollTo(0, y); $('#dit').textContent = `« ${a.nom} » est maintenant dans « ${x.noms[s.value]} ».`; } catch (e) { s.disabled = false; $('.erreur').textContent = e.message; } };
  };
  const lancer = async photos => {
    const { insister } = await import('./lot.js'), k = photos ? 'photos' : 'atrier', total = x[k]; let erreur = '', reste = total, verrou = null;
    const veille = async () => { if (!document.hidden) try { verrou = await navigator.wakeLock?.request('screen'); } catch { verrou = null; } };
    $app.querySelectorAll('#trier,#photos').forEach(z => z.disabled = true); $('.erreur').textContent = ''; document.addEventListener('visibilitychange', veille); await veille();
    try { for (let avant = Infinity; reste && reste < avant && actuelle();) { $('#dit').textContent = photos ? `Lecture des photos : ${total - reste} sur ${total}…${verrou ? '' : ' Touchez l\'écran de temps en temps pour qu\'il reste allumé.'}` : `L'IA trie les articles : ${total - reste} sur ${total}…`; avant = reste; reste = (await insister(() => api('POST', 'rayons/trier', { photos })))[k]; } } catch (e) { erreur = e.message; }
    document.removeEventListener('visibilitychange', veille); verrou?.release().catch(() => {});
    if (!actuelle()) return; try { const n = await insister(() => api('GET', 'rayons?mois=' + mois)); if (!actuelle()) return; x = n; } catch (e) { erreur ||= e.message; }
    if (!actuelle()) return; montrer(); $('.erreur').textContent = erreur; if (!erreur) $('#dit').textContent = reste ? 'Il en reste : touchez encore le bouton.' : photos ? 'Les photos sont lues.' : 'Les articles sont triés.';
  };
  montrer();
}
