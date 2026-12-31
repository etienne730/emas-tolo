// Liste de courses partagée et recettes (chargé par app.js, dont les fonctions communes sont réutilisées)
const adresse = plat => '#/recette/' + encodeURIComponent(plat);
// Une coche faite sans réseau (au magasin) est gardée sur le téléphone, puis envoyée
const lireCoches = () => { try { return JSON.parse(localStorage.coches || '{}'); } catch { return {}; } };
const garderCoches = c => { try { localStorage.coches = JSON.stringify(c); } catch { } };
let envoi = null, derniere = null;
const envoyer = () => envoi ||= (async () => {
  await null;   // sinon « envoi » serait vidé avant d'être rempli
  let r = null;
  try { for (let c; (c = Object.entries(lireCoches())[0]);) { r = await api('PUT', 'courses/' + c[0], { fait: c[1] }); const x = lireCoches(); if (x[c[0]] === c[1]) { delete x[c[0]]; garderCoches(x); } } return r; } finally { envoi = null; }
})();

// Feuille de partage du téléphone (Imprimer, WhatsApp, Fichiers) ; sur ordinateur, le fichier est téléchargé
async function sortirPdf() {
  await envoyer(); let r; try { r = await fetch('api.php?r=courses/pdf'); } catch { throw new Error('Pas de connexion internet. Réessayez.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur || 'Le PDF n\'a pas pu être créé.');
  const f = new File([await r.blob()], `Courses ${jour(auj())}.pdf`, { type: 'application/pdf' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

addEventListener('online', () => envoyer().catch(() => { }));

export async function courses(actuelle) {
  try { await envoyer(); derniere = await api('GET', 'courses'); } catch (e) { if (e.statut || !derniere) throw e; }
  if (!actuelle()) return;
  $app.innerHTML = `<h1>Courses</h1><form id="fc"><label for="art">Que faut-il acheter ?</label><div class="ajouter"><input id="art" maxlength="500" enterkeyhint="done" autocomplete="off" placeholder="ex. lait, pain, pommes"><button class="btn">Ajouter</button></div><p class="erreur" role="alert"></p></form>
    <p class="petit bandeau" id="hors" role="status" hidden>Pas de réseau. Vos coches sont gardées et partiront dès que possible.</p><div id="lc"></div><div id="pl"></div>`;
  let vu = '';
  const montrer = x => {
    derniere = x; const c = lireCoches(), l = x.articles.map(a => ({ ...a, fait: c[a.id] ?? a.fait })), reste = l.filter(a => !a.fait), faits = l.filter(a => a.fait), t = JSON.stringify([l, x.plats]); if (t === vu) return; vu = t;
    const ligne = a => { const [nom, ...q] = a.nom.split(' : '); return `<li class="idee ${a.fait ? 'fait' : ''}"><label><input type="checkbox" data-c="${a.id}" ${a.fait ? 'checked' : ''}><span>${esc(nom)}${q.length ? ` <span class="gris">${esc(q.join(' : ')).replace(/(\d) /g, '$1\u00a0')}</span>` : ''}${a.pour && !a.fait ? `<br><small>${esc(a.pour)}</small>` : ''}</span></label>${a.fait ? '' : `<button type="button" data-s="${a.id}" aria-label="Retirer ${esc(nom)}">✕</button>`}</li>`; };
    $('#lc').innerHTML = (reste.length ? `<h2>À acheter (${reste.length})</h2><ul class="liste">${reste.map(ligne).join('')}</ul><button class="btn clair" type="button" id="pdf">Imprimer ou envoyer en PDF</button>` : `<p class="gris">${faits.length ? 'Tout est dans le panier.' : 'La liste est vide.'}</p>`)
      + (faits.length ? `<h2>Dans le panier (${faits.length})</h2><ul class="liste">${faits.map(ligne).join('')}</ul><button class="btn clair" type="button" id="vf">Vider le panier</button>` : '');
    const p = [...new Map(x.plats.map(p => [p.plat.toLowerCase(), p])).values()];
    $('#pl').innerHTML = p.length ? `<h2>Plats des prochains jours</h2><p class="gris petit">Ouvrez un plat pour ajouter ses ingrédients à la liste.</p><ul class="liste">${p.map(p => `<li><a class="versplat" href="${adresse(p.plat)}"><span>${esc(p.plat)}<small class="gris">${nomJour(p.date)}, ${p.service}</small></span><b aria-hidden="true">›</b></a></li>`).join('')}</ul>` : '';
    $app.querySelectorAll('[data-c]').forEach(b => b.onchange = () => { garderCoches({ ...lireCoches(), [b.dataset.c]: b.checked }); montrer(derniere); actualiser(); });
    $app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => faire(() => api('DELETE', 'courses/' + b.dataset.s)));
    if ($('#pdf')) $('#pdf').onclick = () => agir($('#pdf'), $('.erreur'), sortirPdf);
    if ($('#vf')) $('#vf').onclick = () => faire(async () => { await envoyer(); return api('DELETE', 'courses/faits'); });
  };
  const faire = async f => { $('.erreur').textContent = ''; try { const x = await f(); if (actuelle()) montrer(x); } catch (e) { if (actuelle()) $('.erreur').textContent = e.message; } };
  const actualiser = async () => {
    try { await envoyer(); const x = await api('GET', 'courses'); if (actuelle()) { $('#hors').hidden = true; montrer(x); } }
    catch (e) { if (actuelle()) $('#hors').hidden = !!e.statut || !Object.keys(lireCoches()).length; }
  };
  $('#fc').onsubmit = e => { e.preventDefault(); if (!$('#art').value.trim()) return; agir($('#fc .btn'), $('.erreur'), async () => { const x = await api('POST', 'courses', { noms: $('#art').value }); if (actuelle()) { $('#art').value = ''; montrer(x); $('#art').focus(); } }); };
  montrer(derniere);
  // Les autres peuvent cocher en même temps
  const minuteur = setInterval(() => { if (!actuelle()) clearInterval(minuteur); else if (!document.hidden) actualiser(); }, 8000);
}

const PLACARD = /^(sel|poivre|eau|huile)\b/i;
export async function recette(actuelle, plat) {
  let { recette: r } = await api('GET', 'recette?plat=' + encodeURIComponent(plat)); if (!actuelle()) return;
  const retour = '<a class="btn clair" href="#/courses">Voir la liste de courses</a>';
  const proposer = b => agir(b, $('.erreur'), async () => { $('#dit').textContent = 'L\'IA écrit la recette, cela prend quelques secondes…'; try { r = (await api('POST', 'recette', { plat })).recette; } finally { if (actuelle()) $('#dit').textContent = ''; } if (actuelle()) { montrer(); scrollTo(0, 0); } });
  const montrer = () => {
    if (!r) {
      $app.innerHTML = `<h1>${esc(plat)}</h1><p class="gris">Pas encore de recette pour ce plat.</p>${moi.ia ? '<button class="btn" type="button" id="ia">Proposer une recette</button>' : ''}<button class="btn ${moi.ia ? 'clair' : ''}" type="button" id="mod">Écrire notre recette</button><p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>${retour}`;
    } else {
      $app.innerHTML = `<h1>${esc(plat)}</h1><p class="gris">Pour ${r.personnes} personne${r.personnes > 1 ? 's' : ''}${r.minutes ? `, environ ${r.minutes} minutes` : ''}</p>
        <section class="jour"><h2>Ingrédients</h2><p class="service petit gris">Décochez ce que vous avez déjà à la maison.</p><ul class="ing">${r.ingredients.map((t, i) => { const [n, ...q] = t.split(' : '); return `<li class="idee"><label><input type="checkbox" data-g="${i}" ${PLACARD.test(n) ? '' : 'checked'}><span>${esc(n)}${q.length ? ` <span class="gris">${esc(q.join(' : ')).replace(/(\d) /g, '$1\u00a0')}</span>` : ''}</span></label></li>`; }).join('')}</ul></section>
        <button class="btn" type="button" id="aj">Ajouter à la liste de courses</button><p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>
        ${r.etapes.length ? `<section class="jour"><h2>Préparation</h2><ol class="etapes">${r.etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol></section>` : ''}
        <p class="gris petit">${r.auteur ? `Recette de ${esc(r.auteur)}.` : 'Recette proposée par l\'IA. Vérifiez les quantités, les cuissons et les allergies.'}</p>${retour}
        <button class="btn clair" type="button" id="mod">Modifier la recette</button>${moi.ia ? '<button class="btn clair" type="button" id="ia">Proposer une autre recette</button>' : ''}`;
      $('#aj').onclick = () => { const noms = [...$app.querySelectorAll('[data-g]:checked')].map(b => r.ingredients[b.dataset.g]); if (!noms.length) { $('.erreur').textContent = 'Cochez au moins un ingrédient.'; return; }
        agir($('#aj'), $('.erreur'), async () => { await api('POST', 'courses', { noms, pour: plat }); if (actuelle()) $('#dit').textContent = `${noms.length} ingrédient${noms.length > 1 ? 's' : ''} dans la liste de courses.`; }); };
    }
    if ($('#ia')) $('#ia').onclick = () => { if (!r || confirm('Remplacer la recette actuelle par une autre ?')) proposer($('#ia')); };
    $('#mod').onclick = modifier;
  };
  const modifier = () => {
    $app.innerHTML = `<h1>${esc(plat)}</h1><form id="fr"><div class="deux"><div><label for="rp">Personnes</label><input id="rp" inputmode="numeric" maxlength="2" value="${r?.personnes || 6}"></div><div><label for="rm">Minutes</label><input id="rm" inputmode="numeric" maxlength="4" value="${r?.minutes || ''}"></div></div>
      <label for="ri">Ingrédients, un par ligne</label><textarea id="ri" rows="9" placeholder="Spaghetti : 500 g">${esc((r?.ingredients || []).join('\n'))}</textarea><label for="re">Préparation, une étape par ligne</label><textarea id="re" rows="9">${esc((r?.etapes || []).join('\n'))}</textarea>
      <button class="btn">Enregistrer</button><p class="erreur" role="alert"></p></form><button class="btn clair" type="button" id="an">Annuler</button>${r ? '<button class="btn danger" type="button" id="ef">Effacer cette recette</button>' : ''}`;
    $('#an').onclick = montrer; scrollTo(0, 0);
    $('#fr').onsubmit = e => { e.preventDefault(); let ok; agir($('#fr .btn'), $('.erreur'), async () => { r = (await api('PUT', 'recette', { plat, personnes: $('#rp').value, minutes: $('#rm').value, ingredients: $('#ri').value, etapes: $('#re').value })).recette; ok = true; }).then(() => { if (ok && actuelle()) { montrer(); scrollTo(0, 0); } }); };
    if ($('#ef')) $('#ef').onclick = () => { if (confirm('Effacer cette recette pour toute la famille ?')) agir($('#ef'), $('.erreur'), async () => { r = (await api('DELETE', 'recette', { plat })).recette; if (actuelle()) montrer(); }); };
  };
  montrer();
}
