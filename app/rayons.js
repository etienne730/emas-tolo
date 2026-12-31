// Articles des tickets classés par genre (chargé par app.js, dont les fonctions communes sont réutilisées)
const nb = n => (Math.abs(n) < .005 ? 0 : n).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nomDe = (x, r) => r ? x.noms[r] : 'Pas encore trié';
export function tableau(x) {
  const l = x.genres.map(g => [nomDe(x, g.rayon), g.mois, g.an]); if (Math.abs(x.sans.an) >= .05 || Math.abs(x.sans.mois) >= .05) l.push([Math.abs(x.sans.an) < 1 ? 'Arrondis de caisse' : 'Sans détail', x.sans.mois, x.sans.an]);
  return `<table><thead><tr><th scope="col">Genre</th><th scope="col">Ce mois</th><th scope="col">12 mois</th></tr></thead><tbody>${l.map(([n, m, a]) => `<tr><th scope="row">${esc(n)}</th><td>${nb(m)}</td><td>${nb(a)}</td></tr>`).join('')}</tbody></table>`;
}
export async function page(actuelle, mois) {
  let x = await api('GET', 'rayons?mois=' + mois); if (!actuelle()) return; const ouverts = new Set();
  const pluriel = (n, t) => `${n} ${t}${n > 1 ? 's' : ''}`;
  const montrer = () => {
    $app.innerHTML = `<h1>Genres d'achats</h1><div class="sem"><button class="btn clair" type="button" id="av" aria-label="Mois d'avant">‹</button><span class="date">${nomMois(mois)}</span><button class="btn clair" type="button" id="ap" aria-label="Mois d'après" ${mois >= auj().slice(0, 7) ? 'disabled' : ''}>›</button></div>
      ${x.genres.length ? `<section class="jour">${tableau(x)}</section>` : '<p>Aucun ticket n\'a encore le détail de ses articles.</p>'}
      ${x.atrier ? (moi.ia ? `<button class="btn" type="button" id="trier">Trier ${pluriel(x.atrier, 'article')} avec l'IA</button>` : '<p class="bandeau">Pour trier les articles, ajoutez une clé IA dans <a href="#/reglages">Réglages</a>.</p>') : ''}
      ${moi.ia && x.photosMois ? `<button class="btn" type="button" id="photosmois">Lire ${x.photosMois > 1 ? `les ${x.photosMois} tickets` : 'le ticket'} ${/^[ao]/.test(nomMois(mois)) ? 'd\'' : 'de '}${nomMois(mois)}</button>` : ''}
      ${moi.ia && x.photos > x.photosMois ? `<button class="btn clair" type="button" id="photos">Lire tous les mois (${pluriel(x.photos, 'ticket')})</button>` : ''}
      ${moi.ia && x.photos ? '<p class="petit gris">L\'IA relit chaque photo : quelques centimes par ticket. Laissez l\'application ouverte.</p>' : ''}
      <p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>
      ${x.genres.length ? `<h2>Articles des 12 mois</h2><p class="petit gris">Un article est au mauvais endroit ? Touchez-le pour changer son genre.</p>${x.genres.map(g => { const l = x.articles.filter(a => a.rayon === g.rayon); return `<details class="section" data-g="${g.rayon}" ${ouverts.has(g.rayon) ? 'open' : ''}><summary>${esc(nomDe(x, g.rayon))} (${l.length})</summary><div></div></details>`; }).join('')}` : ''}
      <details class="section"><summary>Ajouter le détail des tickets</summary><div><p><b>Migros :</b> <a href="#/importer">importez le fichier CSV</a> de votre compte. Les articles s'ajoutent aussi aux tickets déjà importés, et rien n'est compté deux fois.</p><p><b>Photos :</b> l'IA note les articles quand elle lit un nouveau ticket.</p><p><b>Autres fichiers Excel :</b> il n'y a que le total, donc ces tickets restent « Sans détail ».</p></div></details><a class="btn clair" href="#/budget">Retour au budget</a>`;
    const remplir = d => { const z = d.querySelector('div'); if (!d.open) { ouverts.delete(d.dataset.g); return; } ouverts.add(d.dataset.g); if (z.childElementCount) return;
      z.innerHTML = `<ul class="arts">${x.articles.filter(a => a.rayon === d.dataset.g).map(a => `<li><button type="button" data-cle="${esc(a.cle)}"><span>${esc(a.nom)}${a.n > 1 ? ` <span class="gris petit">${a.n} fois</span>` : ''}</span><span class="prix">${nb(a.an)}</span></button></li>`).join('')}</ul>`;
      z.querySelectorAll('[data-cle]').forEach(b => b.onclick = () => changer(b)); };
    $app.querySelectorAll('[data-g]').forEach(d => { d.ontoggle = () => remplir(d); remplir(d); });
    if ($('#trier')) $('#trier').onclick = () => lancer(false);
    if ($('#photos')) $('#photos').onclick = () => lancer(true);
    if ($('#photosmois')) $('#photosmois').onclick = () => lancer(true, mois);
    const aller = m => { moisBudget = m === auj().slice(0, 7) ? '' : m; location.hash = '#/genres/' + m; }; $('#av').onclick = () => aller(autreMois(mois, -1)); $('#ap').onclick = () => aller(autreMois(mois, 1));
  };
  const changer = b => {
    const a = x.articles.find(a => a.cle === b.dataset.cle), li = b.parentNode; if (li.querySelector('select')) { li.querySelector('select').remove(); return; }
    const s = document.createElement('select'); s.setAttribute('aria-label', 'Genre de ' + a.nom); s.innerHTML = `${a.rayon ? '' : '<option value="">Choisir…</option>'}${Object.entries(x.noms).map(([k, n]) => `<option value="${k}" ${k === a.rayon ? 'selected' : ''}>${esc(n)}</option>`).join('')}`; li.append(s); s.focus();
    s.onchange = async () => { s.disabled = true; $('.erreur').textContent = ''; try { await api('PUT', 'rayons', { cle: a.cle, rayon: s.value }); const n = await api('GET', 'rayons?mois=' + mois); if (!actuelle()) return; x = n; const y = scrollY; montrer(); scrollTo(0, y); $('#dit').textContent = `« ${a.nom} » est maintenant dans « ${x.noms[s.value]} ».`; } catch (e) { s.disabled = false; $('.erreur').textContent = e.message; } };
  };
  const lancer = async (photos, unMois) => {
    const { insister } = await import('./lot.js'), k = photos ? 'photos' : 'atrier', total = unMois ? x.photosMois : x[k]; let erreur = '', reste = total, verrou = null;
    const veille = async () => { if (!document.hidden) try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* l'écran pourra s'éteindre */ } };
    $app.querySelectorAll('#trier,#photos,#photosmois').forEach(z => z.disabled = true); $('.erreur').textContent = ''; document.addEventListener('visibilitychange', veille); await veille();
    try { for (let avant = Infinity; reste && reste < avant && actuelle();) { $('#dit').textContent = photos ? `Lecture des photos : ${total - reste} sur ${total}…` : `L'IA trie les articles : ${total - reste} sur ${total}…`; avant = reste; reste = (await insister(() => api('POST', 'rayons/trier', { photos, ...(unMois ? { mois: unMois } : {}) })))[k]; } } catch (e) { erreur = e.message; }
    document.removeEventListener('visibilitychange', veille); verrou?.release().catch(() => {});
    if (!actuelle()) return; try { const n = await insister(() => api('GET', 'rayons?mois=' + mois)); if (!actuelle()) return; x = n; } catch (e) { erreur ||= e.message; }
    if (!actuelle()) return; montrer(); $('.erreur').textContent = erreur; if (!erreur) $('#dit').textContent = reste ? 'Il en reste : touchez encore le bouton.' : photos ? 'Les photos sont lues.' : 'Les articles sont triés.';
  };
  montrer();
}
