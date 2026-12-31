// Liste de courses partagée et recettes (chargé par app.js, dont les fonctions communes sont réutilisées)
const adresse = p => `#/recette/${encodeURIComponent(p.plat)}/${p.date}/${p.service}`;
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
    const p = x.plats;
    $('#pl').innerHTML = p.length ? `<h2>Plats des prochains jours</h2><p class="gris petit">Ouvrez un plat pour ajouter ses ingrédients à la liste.</p><ul class="liste">${p.map(p => `<li><a class="versplat" href="${adresse(p)}"><span>${esc(p.plat)}<small class="gris">${nomJour(p.date)}, ${p.service}</small></span><b aria-hidden="true">›</b></a></li>`).join('')}</ul>` : '';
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
const FRACTIONS = { '½': .5, '¼': .25, '¾': .75 }, NB = '(?:\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?:\\s?[½¼¾])?|[½¼¾])';
const nombre = t => { const f = t.match(/[½¼¾]/)?.[0], [a, b] = t.replace(/[½¼¾]/, '').replace(',', '.').split('/'); return (parseFloat(a) || 0) / (b ? +b || 1 : 1) + (f ? FRACTIONS[f] : 0); };
// Arrondis de cuisine : les grammes par 5 ou 10, les cuillères par demi, les pièces entières
function arrondir(n, unite) {
  if (/^(g|gr|ml|grammes?)\b/i.test(unite)) return Math.max(1, n >= 100 ? Math.round(n / 10) * 10 : n >= 20 ? Math.round(n / 5) * 5 : Math.round(n));
  if (/^(kg|l|dl|cl|litres?|kilos?)\b/i.test(unite)) return Math.max(.1, Math.round(n * 10) / 10);
  if (/^(c\.|cuill|cs\b|cc\b|tasse|verre)/i.test(unite)) return Math.max(.5, Math.round(n * 2) / 2);
  return n <= .5 ? .5 : Math.max(1, Math.ceil(n - .25));
}
export function adapter(quantite, facteur) {
  if (facteur === 1) return quantite;
  const m = new RegExp(`^((?:environ|env\\.) )?(${NB})(?:(\\s*(?:à|-|–)\\s*)(${NB}))?\\s*(.*)$`, 'i').exec(quantite); if (!m) return quantite;
  const f = t => arrondir(nombre(t) * facteur, m[5]), ecrire = n => n === .5 ? '½' : String(Math.round(n * 100) / 100).replace('.', ','), a = f(m[2]), b = m[4] && f(m[4]);
  return `${m[1] || ''}${ecrire(a)}${b && b !== a ? m[3] + ecrire(b) : ''}${m[5] ? ' ' + m[5] : ''}`;
}

export async function recette(actuelle, plat, date, service) {
  let { recette: r } = await api('GET', 'recette?plat=' + encodeURIComponent(plat)); if (!actuelle()) return;
  // Qui mange à ce repas ? Les « peut-être » sont comptés ; sans aucune inscription, toute la famille
  let personnes = 0, qui = '';
  if (date) {
    const s = await api('GET', 'repas?du=' + date); if (!actuelle()) return;
    const l = s.presences.filter(p => p.date === date && p.service === service), n = e => l.filter(p => p.etat === e).length, oui = n('oui'), pe = n('peutetre'), sans = s.personnes.length - l.length, quand = `${nomJour(date)}, ${service}`;
    personnes = oui + pe || s.personnes.length;
    qui = oui + pe ? `${quand} : ${[`${oui} présent${oui > 1 ? 's' : ''}`, pe && `${pe} peut-être`, sans && `${sans} sans réponse`].filter(Boolean).join(', ')}.` : `${quand} : personne d'inscrit au planning, quantités pour toute la famille.`;
  }
  const nb = () => personnes || r.personnes, qte = t => { const [n, ...q] = t.split(' : '); return [n, q.length ? adapter(q.join(' : '), nb() / r.personnes) : '']; };
  const pour = date ? `${plat} (${new Date(date + 'T12:00:00').toLocaleDateString('fr-CH', { weekday: 'long' })} ${service})` : plat;
  const retour = '<a class="btn clair" href="#/courses">Voir la liste de courses</a>';
  const proposer = b => agir(b, $('.erreur'), async () => { $('#dit').textContent = 'L\'IA écrit la recette, cela prend quelques secondes…'; try { r = (await api('POST', 'recette', { plat })).recette; } finally { if (actuelle()) $('#dit').textContent = ''; } if (actuelle()) { montrer(); scrollTo(0, 0); } });
  const montrer = () => {
    if (!r) {
      $app.innerHTML = `<h1>${esc(plat)}</h1><p class="gris">Pas encore de recette pour ce plat.</p>${moi.ia ? '<button class="btn" type="button" id="ia">Proposer une recette</button>' : ''}<button class="btn ${moi.ia ? 'clair' : ''}" type="button" id="mod">Écrire notre recette</button><p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>${retour}`;
    } else {
      $app.innerHTML = `<h1>${esc(plat)}</h1><div class="combien"><button type="button" id="moins" aria-label="Une personne de moins">−</button><b id="nb" role="status"></b><button type="button" id="plus" aria-label="Une personne de plus">+</button></div>
        <p class="gris petit">${[esc(qui), r.minutes ? `Environ ${r.minutes} minutes.` : ''].filter(Boolean).join('<br>')}</p>
        <section class="jour"><h2>Ingrédients</h2><p class="service petit gris">Décochez ce que vous avez déjà à la maison.</p><ul class="ing">${r.ingredients.map((t, i) => { const [n] = t.split(' : '); return `<li class="idee"><label><input type="checkbox" data-g="${i}" ${PLACARD.test(n) ? '' : 'checked'}><span>${esc(n)} <span class="gris" data-q="${i}"></span></span></label></li>`; }).join('')}</ul></section>
        <button class="btn" type="button" id="aj">Ajouter à la liste de courses</button><p class="petit" id="dit" role="status"></p><p class="erreur" role="alert"></p>
        ${r.etapes.length ? `<section class="jour"><h2>Préparation</h2><p class="service petit gris" id="base">Écrite pour ${r.personnes} personne${r.personnes > 1 ? 's' : ''} : suivez les quantités des ingrédients ci-dessus.</p><ol class="etapes">${r.etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol></section>` : ''}
        <p class="gris petit">${r.auteur ? `Recette de ${esc(r.auteur)}.` : 'Recette proposée par l\'IA. Vérifiez les quantités, les cuissons et les allergies.'}</p>${retour}
        <button class="btn clair" type="button" id="mod">Modifier la recette</button>${moi.ia ? '<button class="btn clair" type="button" id="ia">Proposer une autre recette</button>' : ''}`;
      const compter = () => { const n = nb(); $('#nb').textContent = `Pour ${n} personne${n > 1 ? 's' : ''}`; $('#moins').disabled = n <= 1; $('#plus').disabled = n >= 50; if ($('#base')) $('#base').hidden = n === r.personnes;
        $app.querySelectorAll('[data-q]').forEach(x => x.textContent = qte(r.ingredients[x.dataset.q])[1].replace(/([\d½]) /g, '$1\u00a0')); };
      $('#moins').onclick = () => { personnes = nb() - 1; $('#dit').textContent = ''; compter(); }; $('#plus').onclick = () => { personnes = nb() + 1; $('#dit').textContent = ''; compter(); }; compter();
      $('#aj').onclick = () => { const noms = [...$app.querySelectorAll('[data-g]:checked')].map(b => qte(r.ingredients[b.dataset.g]).filter(Boolean).join(' : ')); if (!noms.length) { $('.erreur').textContent = 'Cochez au moins un ingrédient.'; return; }
        agir($('#aj'), $('.erreur'), async () => { await api('POST', 'courses', { noms, pour }); if (actuelle()) $('#dit').textContent = `${noms.length} ingrédient${noms.length > 1 ? 's' : ''} dans la liste de courses, pour ${nb()} personne${nb() > 1 ? 's' : ''}.`; }); };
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
