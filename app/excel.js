// Lit un fichier Excel (.xlsx) ou CSV sur le téléphone, sans rien envoyer
async function decompresser(octets) { return new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
async function ouvrirZip(tampon) {
  const v = new DataView(tampon), o = new Uint8Array(tampon); let f = o.length - 22;
  while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
  if (f < 0) throw new Error('Ce fichier Excel est illisible.');
  const table = {}; let p = v.getUint32(f + 16, true);
  for (let i = v.getUint16(f + 10, true); i > 0; i--) {
    const nom = v.getUint16(p + 28, true); table[new TextDecoder().decode(o.subarray(p + 46, p + 46 + nom))] = { m: v.getUint16(p + 10, true), t: v.getUint32(p + 20, true), d: v.getUint32(p + 42, true) };
    p += 46 + nom + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async n => { const e = table[n]; if (!e) return null; const d = e.d + 30 + v.getUint16(e.d + 26, true) + v.getUint16(e.d + 28, true), b = o.subarray(d, d + e.t);
    return new DOMParser().parseFromString(new TextDecoder().decode(e.m ? await decompresser(b) : b), 'application/xml'); };
}
const T = (n, nom) => [...n.getElementsByTagNameNS('*', nom)];
const texteDe = n => T(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
async function xlsx(tampon) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Ce téléphone est trop ancien pour lire Excel. Enregistrez le fichier en CSV.');
  const lire = await ouvrirZip(tampon), classeur = await lire('xl/workbook.xml'); if (!classeur) throw new Error('Ce fichier n\'est pas un classeur Excel.');
  const liens = Object.fromEntries(T(await lire('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/')]));
  const ss = await lire('xl/sharedStrings.xml'), chaines = ss ? T(ss, 'si').map(texteDe) : [], decal = /^(1|true)$/.test(T(classeur, 'workbookPr')[0]?.getAttribute('date1904') || '') ? 1462 : 0, feuilles = [];
  for (const f of T(classeur, 'sheet')) {
    const x = await lire(liens[f.getAttribute('r:id') || f.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]); if (!x) continue;
    const lignes = T(x, 'row').map(r => { const l = []; let i = -1;
      for (const c of T(r, 'c')) { const a = /^[A-Z]+/.exec(c.getAttribute('r') || ''); i = a ? [...a[0]].reduce((n, k) => n * 26 + k.charCodeAt(0) - 64, 0) - 1 : i + 1; if (i > 100) break;
        const t = c.getAttribute('t'), v = T(c, 'v')[0]?.textContent ?? ''; l[i] = t === 's' ? chaines[+v] ?? '' : t === 'inlineStr' ? texteDe(c) : t === 'e' ? '' : t === 'str' || t === 'b' || t === 'd' || v === '' ? v : Number(v); }
      return Array.from(l, c => c ?? ''); });
    if (lignes.some(l => l.some(c => c !== ''))) feuilles.push({ nom: f.getAttribute('name'), lignes, decal });
  }
  return feuilles;
}
function csv(tampon) {
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(tampon); } catch { t = new TextDecoder('windows-1252').decode(tampon); }
  const tete = t.split(/\r?\n/, 5).join('\n'), sep = [';', '\t', ','].sort((a, b) => tete.split(b).length - tete.split(a).length)[0], lignes = []; let l = [], c = '', g = false;
  for (let i = 0; i < t.length; i++) { const k = t[i];
    if (g) { if (k !== '"') c += k; else if (t[i + 1] === '"') { c += k; i++; } else g = false; }
    else if (k === '"' && c === '') g = true; else if (k === sep) { l.push(c); c = ''; } else if (k === '\n') { l.push(c.replace(/\r$/, '')); lignes.push(l); l = []; c = ''; } else c += k; }
  if (c || l.length) { l.push(c.replace(/\r$/, '')); lignes.push(l); }
  return [{ nom: 'CSV', lignes, decal: 0 }];
}
// Export du compte Migros : une ligne par article. On rassemble les articles de chaque passage en caisse.
function migros(feuille) {
  const i = Object.fromEntries((feuille.lignes[0] || []).map((c, n) => [String(c).trim(), n])), C = ['Datum', 'Zeit', 'Filiale', 'Kassennummer', 'Transaktionsnummer'];
  if (![...C, 'Umsatz'].every(c => c in i)) return feuille;
  const tickets = new Map();
  for (const l of feuille.lignes.slice(1)) { if (!l.some(c => c !== '')) continue; const k = C.map(c => l[i[c]]).join('|'), t = tickets.get(k) || { date: l[i.Datum], lieu: String(l[i.Filiale]).trim(), ct: 0, articles: [] }, m = enMontant(l[i.Umsatz]), nom = String(l[i.Artikel] ?? '').trim(); if (m && nom) t.articles.push({ nom, montant: m }); t.ct = m === null ? NaN : t.ct + Math.round(m * 100); tickets.set(k, t); }
  // La caisse arrondit aux 5 centimes inférieurs
  return { nom: 'Migros', decal: 0, note: `Fichier Migros reconnu : ${tickets.size} ticket${tickets.size > 1 ? 's' : ''} retrouvé${tickets.size > 1 ? 's' : ''}.`,
    lignes: [['Date', 'Magasin', 'Libellé', 'Prix'], ...[...tickets.values()].map(t => Object.assign([t.date, 'Migros', `Courses, ${t.lieu}`, isNaN(t.ct) ? '' : Math.floor(t.ct / 5) * 5 / 100], { articles: t.articles }))] };
}
export async function lireFichier(f) {
  if (f.size > 15 * 1048576) throw new Error('Fichier trop lourd (15 Mo au maximum).');
  const b = await f.arrayBuffer(), o = new Uint8Array(b);
  if (o[0] === 0xd0 && o[1] === 0xcf) throw new Error('Ce fichier est à l\'ancien format Excel, ou protégé par un mot de passe. Enregistrez-le en « .xlsx ».');
  const r = o[0] === 0x50 && o[1] === 0x4b ? (await xlsx(b)).map(migros) : csv(b).map(migros);
  if (!r.some(x => x.lignes.length)) throw new Error('Ce fichier est vide.'); return r;
}
const deux = n => String(n).padStart(2, '0');
export function enDate(v, decal = 0) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((Math.floor(v) + decal - 25569) * 86400000)).toISOString().slice(0, 10) : null;
  let m = /^\s*(\d{4})-(\d\d?)-(\d\d?)/.exec(v), a, mo, j; if (m) [, a, mo, j] = m; else if ((m = /^\D{0,12}(\d\d?)[./-](\d\d?)[./-](\d{4}|\d\d)(?!\d)/.exec(v))) [, j, mo, a] = m; else return null;
  if (a.length === 2) a = '20' + a; const d = `${a}-${deux(mo)}-${deux(j)}`, x = new Date(d + 'T12:00:00Z'); return !isNaN(x) && x.toISOString().startsWith(d) ? d : null;
}
export function enMontant(v) {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  let t = String(v).replace(/chf|eur|fr\.?|€/gi, '').replace(/['’\s\u00a0\u202f]/g, '').replace(/[.,][-–—]+$/, ''); if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Math.round(t * 100) / 100 : null;
}
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const MOTS = { date: /^(date|jour|achat$|quand)/, montant: /(montant|total|prix|chf|somme|depense|cout)/, magasin: /(magasin|commerce|enseigne|lieu|fournisseur|boutique|^ou$)/, categorie: /(categorie|type|rubrique|genre)/, objet: /(objet|article|description|libelle|designation|achats|produit|quoi)/ };
// Devine l'en-tête et le rôle de chaque colonne ; la personne peut corriger
export function deviner({ lignes, decal }) {
  const roles = l => { const r = {}; for (const [k, m] of Object.entries(MOTS)) { const i = l.findIndex((c, i) => typeof c === 'string' && m.test(norm(c)) && !Object.values(r).includes(i)); if (i >= 0) r[k] = i; } return r; };
  let entete = -1, col = {};
  for (let i = 0; i < Math.min(20, lignes.length); i++) { const r = roles(lignes[i]); if (Object.keys(r).length >= 2 && Object.keys(r).length > Object.keys(col).length) { entete = i; col = r; } }
  const suite = lignes.slice(entete + 1, entete + 60), large = Math.max(0, ...lignes.slice(0, 200).map(l => l.length)), pris = i => Object.values(col).includes(i), part = (i, f) => suite.filter(l => l[i] !== undefined && l[i] !== '' && f(l[i])).length;
  const meilleur = f => { let b = -1, n = 0; for (let i = 0; i < large; i++) if (!pris(i) && part(i, f) > n) { n = part(i, f); b = i; } return b; };
  if (col.date === undefined) { const i = meilleur(v => enDate(v, decal)); if (i >= 0) col.date = i; }
  if (col.montant === undefined) { const i = meilleur(v => enMontant(v) !== null); if (i >= 0) col.montant = i; }
  if (col.magasin === undefined && col.objet === undefined) { const i = meilleur(v => typeof v === 'string' && /[a-z]{2}/i.test(v)); if (i >= 0) col.magasin = i; }
  return { entete, col, noms: Array.from({ length: large }, (_, i) => String((entete >= 0 && lignes[entete][i]) || '').trim() || 'Colonne ' + (i > 25 ? 'A' : '') + String.fromCharCode(65 + i % 26)) };
}
export function convertir({ lignes, decal }, entete, col, categories, defaut) {
  const ok = []; let ignores = 0; const val = (l, k) => col[k] === undefined || l[col[k]] === undefined ? '' : l[col[k]];
  for (const l of lignes.slice(entete + 1)) { if (!l.some(c => c !== '')) continue;
    const date = enDate(val(l, 'date'), decal), montant = enMontant(val(l, 'montant')); if (!date || montant === null || montant < 0) { ignores++; continue; }
    const c = norm(val(l, 'categorie')), categorie = !c ? defaut : categories.find(x => norm(x) === c) || (/(aliment|nourrit|course|epicerie|supermarche|food|boucher|boulang)/.test(c) ? 'Nourriture' : 'Autre');
    ok.push({ date, montant, magasin: String(val(l, 'magasin')).trim(), objet: String(val(l, 'objet')).trim(), categorie, ...(l.articles ? { articles: l.articles } : {}) }); }
  return { ok, ignores };
}
