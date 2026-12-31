// « Les paniers sont prêts » : bouton et suivi pour la personne choisie, validation pour les autres (chargé par app.js)
const s = n => n > 1 ? 's' : '';
export function montrer(zone, x, moiId, actuelle) {
  let minuterie = 0, occupe = false, note = '';
  const dessiner = () => {
    const a = x.appel, mien = a?.liste.find(p => p.id === moiId), chef = moiId && moiId === x.qui, reste = a ? a.liste.filter(p => !p.fait).length : 0;
    let h = '';
    if (chef && (!a || !reste)) h = `<button class="btn paniers" type="button" data-p="appel">Les paniers sont prêts</button><p class="petit gris">${a ? 'Dernière fois : tous les paniers ont été montés.' : 'Prévient ceux qui ont un panier à monter.'}</p>`;
    else if (chef) h = `<section class="jour"><h2>Les paniers sont prêts</h2><div class="service"><p>${a.liste.length - reste} panier${s(a.liste.length - reste)} monté${s(a.liste.length - reste)} sur ${a.liste.length}</p>
      <ul class="suivi">${a.liste.map(p => `<li><button type="button" data-id="${p.id}" aria-pressed="${p.fait}"><span>${esc(p.nom)}</span><span class="${p.fait ? 'monte' : 'gris'}">${p.fait ? '✓ Monté' : 'En attente'}</span></button></li>`).join('')}</ul>
      <p class="petit gris">Touchez un nom pour valider à sa place.</p><button class="btn clair" type="button" data-p="rappel">Rappeler ceux qui restent</button><button class="btn clair" type="button" data-p="fin">Terminer</button></div></section>`;
    else if (mien && reste) h = mien.fait ? `<section class="jour"><div class="service"><p class="monte">✓ Votre panier est monté</p><button class="lien" type="button" data-id="${mien.id}" aria-pressed="true">Annuler</button></div></section>`
      : `<section class="jour"><h2>Les paniers sont prêts</h2><div class="service"><p>Montez votre panier, puis validez ici.</p><button class="btn paniers" type="button" data-id="${mien.id}" aria-pressed="false">J'ai monté mon panier</button></div></section>`;
    zone.innerHTML = h && h + `<p class="petit" role="status">${esc(note)}</p><p class="erreur" role="alert"></p>`;
    zone.querySelectorAll('[data-id]').forEach(b => b.onclick = () => faire(() => api('PUT', 'paniers/fait', { id: b.dataset.id, fait: b.getAttribute('aria-pressed') !== 'true' })));
    zone.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { if (b.dataset.p === 'fin' && !confirm('Terminer sans attendre les autres ?')) return; faire(() => b.dataset.p === 'fin' ? api('DELETE', 'paniers') : api('POST', 'paniers', { rappel: b.dataset.p === 'rappel' })); });
    clearTimeout(minuterie); if (a && reste && (chef || mien)) minuterie = setTimeout(suivre, 15000);
  };
  const faire = async fn => {
    occupe = true; zone.querySelectorAll('button').forEach(b => b.disabled = true); let erreur = '';
    try { x = await fn(); note = x.telephones === undefined ? '' : `${x.telephones} téléphone${s(x.telephones)} prévenu${s(x.telephones)}.${x.sans.length ? ` Sans notification : ${x.sans.join(', ')}.` : ''}`; } catch (e) { erreur = e.message; }
    occupe = false; if (!actuelle()) return; dessiner(); if (erreur && zone.querySelector('.erreur')) zone.querySelector('.erreur').textContent = erreur;
  };
  // La page se met à jour toute seule tant qu'il reste des paniers
  const suivre = async () => {
    if (!actuelle()) return;
    if (!document.hidden && !occupe) try { const n = await api('GET', 'paniers'); if (!actuelle()) return; if (!occupe && JSON.stringify(n.appel) !== JSON.stringify(x.appel)) { x = n; dessiner(); return; } } catch { /* prochain essai dans un instant */ }
    minuterie = setTimeout(suivre, 15000);
  };
  dessiner();
}
export function reglage(zone, gens, x) {
  const dessiner = () => {
    zone.innerHTML = gens.length ? `<label for="pq">Qui a le bouton ?</label><select id="pq"><option value="0">Personne</option>${gens.map(g => `<option value="${g.id}" ${g.id === x.qui ? 'selected' : ''}>${esc(g.nom)}</option>`).join('')}</select>
      ${x.qui ? `<p>Qui a un panier à monter ?</p>${gens.filter(g => g.id !== x.qui).map(g => `<label class="coche"><input type="checkbox" value="${g.id}" ${x.gens.includes(g.id) ? 'checked' : ''}> ${esc(g.nom)}</label>`).join('')}` : ''}
      <p class="petit" role="status"></p><p class="erreur" role="alert"></p><p class="gris petit">Chaque personne doit être connectée avec ce prénom et avoir activé les notifications.</p>` : '<p class="gris">Écrivez d\'abord les prénoms dans « Qui mange à la maison ».</p>';
    const garder = async corps => { zone.querySelectorAll('select,input').forEach(b => b.disabled = true); let e = ''; try { x = await api('PUT', 'paniers', corps); } catch (z) { e = z.message; } dessiner(); zone.querySelector(e ? '.erreur' : '[role=status]').textContent = e || 'Enregistré.'; };
    if (zone.querySelector('#pq')) zone.querySelector('#pq').onchange = e => garder({ qui: e.target.value });
    zone.querySelectorAll('input').forEach(c => c.onchange = () => garder({ qui: x.qui, gens: [...zone.querySelectorAll('input:checked')].map(i => +i.value) }));
  };
  dessiner();
}
