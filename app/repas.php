<?php
// Planning des repas : qui est là midi et soir, plats prévus, idées à cocher
declare(strict_types=1);
const IDEES = [
  'Rapide' => ['Croque-monsieur', 'Omelette et salade', 'Wraps au poulet', 'Hot-dogs maison', 'Tartines gratinées', 'Œufs brouillés et rösti'],
  'Pâtes et riz' => ['Spaghetti bolognaise', 'Pâtes carbonara', 'Lasagnes', 'Risotto aux champignons', 'Riz sauté aux légumes', 'Gnocchis au pesto', 'Pâtes au saumon', 'Macaronis du chalet'],
  'Viande et poisson' => ['Poulet rôti et pommes de terre', 'Émincé à la zurichoise', 'Hamburgers maison', 'Cordon-bleu et haricots', 'Boulettes sauce tomate', 'Filets de perche et frites', 'Saumon au four et riz', 'Curry de poulet', 'Fajitas', 'Paella'],
  'Suisse' => ['Fondue', 'Raclette', 'Papet vaudois', 'Rösti et œuf au plat', 'Croûte au fromage', 'Gratin de cornettes'],
  'Sans viande' => ['Quiche aux légumes', 'Pizza maison', 'Gratin dauphinois et salade', 'Chili sans viande', 'Curry de pois chiches', 'Légumes farcis au riz', 'Tarte à la tomate', 'Crêpes salées'],
  'Soupes et salades' => ['Soupe à la courge', 'Soupe de légumes et pain', 'Minestrone', 'Salade César', 'Salade de riz', 'Salade grecque', 'Taboulé et poulet froid'],
];
function plusJours(string $d, int $n): string { return date('Y-m-d', strtotime("$d 12:00 " . ($n < 0 ? $n : "+$n") . ' days')); }
function serviceOk(mixed $s): string { if ($s !== 'midi' && $s !== 'soir') throw new Refus(400, 'Repas incorrect'); return $s; }
function semaine(string $du): array {
  $v = [$du, plusJours($du, 7)];
  return ['faim' => (int)param('faim_qui'), 'personnes' => q('SELECT * FROM personnes ORDER BY id')->fetchAll(), 'plats' => q('SELECT * FROM plats WHERE date >= ? AND date < ?', $v)->fetchAll(),
    'presences' => q('SELECT * FROM presences WHERE date >= ? AND date < ?', $v)->fetchAll()];
}
function aTableTexte(string $d, string $s): string {
  $n = array_column(q('SELECT etat, COUNT(*) AS n FROM presences WHERE date = ? AND service = ? GROUP BY etat', [$d, $s])->fetchAll(), 'n', 'etat');
  return ($n['oui'] ?? 0) . ' à table' . (isset($n['peutetre']) ? ", {$n['peutetre']} peut-être" : '');
}
function idees(): array {
  $e = []; foreach (q('SELECT * FROM envies ORDER BY prenom')->fetchAll() as $x) $e[$x['idee_id']][] = $x['prenom'];
  return ['categories' => [...array_keys(IDEES), 'Nos idées'], 'idees' => array_map(fn($i) => $i + ['envies' => $e[$i['id']] ?? []], q('SELECT * FROM idees ORDER BY nom')->fetchAll())];
}
function apiRepas(string $c, array $moi): mixed {
  if ($c === 'GET repas') return semaine(dateOk($_GET['du'] ?? null));
  if ($c === 'GET personnes') return q('SELECT * FROM personnes ORDER BY id')->fetchAll();
  if ($c === 'GET idees') return idees();
  if ($c === 'PUT presence') {
    $o = corps(); $v = [dateOk($o['date'] ?? null), serviceOk($o['service'] ?? null), (int)texte($o['personne_id'] ?? '', 15)];
    if (!q('SELECT 1 FROM personnes WHERE id = ?', [$v[2]])->fetchColumn()) throw new Refus(404, 'Cette personne n\'est plus dans la liste');
    // Sans réponse, la ligne n'existe pas. « present » vient des téléphones restés sur l'ancienne version.
    $e = array_key_exists('etat', $o) ? $o['etat'] : (!empty($o['present']) ? 'oui' : '');
    if (!in_array($e, ['', 'oui', 'non', 'peutetre'], true)) throw new Refus(400, 'Réponse incorrecte');
    $change = $e !== (string)q('SELECT etat FROM presences WHERE date = ? AND service = ? AND personne_id = ?', $v)->fetchColumn();
    if ($e === '') q('DELETE FROM presences WHERE date = ? AND service = ? AND personne_id = ?', $v);
    else q('INSERT INTO presences (date, service, personne_id, etat) VALUES (?, ?, ?, ?) ON CONFLICT(date, service, personne_id) DO UPDATE SET etat = excluded.etat', [...$v, $e]);
    if ($change && $e !== '' && $v[0] === date('Y-m-d')) {
      $nom = q('SELECT nom FROM personnes WHERE id = ?', [$v[2]])->fetchColumn();
      prevenir('presence', $moi, $nom . ['oui' => ' sera là ', 'non' => ' ne sera pas là ', 'peutetre' => ' sera peut-être là '][$e] . ($v[1] === 'midi' ? 'à midi' : 'ce soir'), aTableTexte($v[0], $v[1]), '#/', "presence-{$v[1]}-{$v[2]}");
    }
    return (object)[];
  }
  if ($c === 'PUT plat') {
    $o = corps(); $d = dateOk($o['date'] ?? null); $s = serviceOk($o['service'] ?? null); $p = texte($o['plat'] ?? '', 100);
    $avant = q('SELECT plat FROM plats WHERE date = ? AND service = ?', [$d, $s])->fetchColumn();
    if ($p !== '' && $p !== $avant && ($d === date('Y-m-d') || $d === plusJours(date('Y-m-d'), 1)))
      prevenir('plat', $moi, ($d === date('Y-m-d') ? ($s === 'midi' ? 'Ce midi' : 'Ce soir') : 'Demain ' . $s) . " : $p", "Choisi par {$moi['prenom']}", '#/', "plat-$d-$s");
    if ($p !== '') q('INSERT INTO plats VALUES (?, ?, ?) ON CONFLICT(date, service) DO UPDATE SET plat = excluded.plat', [$d, $s, $p]);
    else q('DELETE FROM plats WHERE date = ? AND service = ?', [$d, $s]);
    return (object)[];
  }
  if ($c === 'POST presences/reprendre') {
    $du = dateOk(corps()['du'] ?? null);
    q("INSERT OR IGNORE INTO presences (date, service, personne_id, etat) SELECT date(date, '+7 days'), service, personne_id, etat FROM presences WHERE date >= ? AND date < ?", [plusJours($du, -7), $du]);
    return semaine($du);
  }
  if ($c === 'GET faim') return ['id' => (int)param('faim_qui')];
  if ($c === 'PUT faim') {   // qui a le bouton « J'ai faim ! » sur sa page d'accueil ; 0 = personne
    $id = (int)texte(corps()['id'] ?? '', 15);
    if ($id && !q('SELECT 1 FROM personnes WHERE id = ?', [$id])->fetchColumn()) throw new Refus(404, 'Cette personne n\'est plus dans la liste');
    regler('faim_qui', (string)$id); return ['id' => $id];
  }
  if ($c === 'PUT personnes') {
    $l = corps()['personnes'] ?? null;
    if (!is_array($l) || count($l) > 20) throw new Refus(400, 'Liste incorrecte');
    $l = array_filter(array_map(fn($p) => ['id' => (int)texte($p['id'] ?? '', 15), 'nom' => texte($p['nom'] ?? '', 30)], array_filter($l, 'is_array')), fn($p) => $p['nom'] !== '');
    transaction(function () use ($l) {
      foreach (q('SELECT id FROM personnes')->fetchAll() as $p) if (!in_array($p['id'], array_column($l, 'id'), true)) q('DELETE FROM personnes WHERE id = ?', [$p['id']]);
      foreach ($l as $p) $p['id'] ? q('UPDATE personnes SET nom = ? WHERE id = ?', [$p['nom'], $p['id']]) : q('INSERT INTO personnes (nom) VALUES (?)', [$p['nom']]);
    });
    return q('SELECT * FROM personnes ORDER BY id')->fetchAll();
  }
  if ($c === 'POST idees') {
    $nom = texte(corps()['nom'] ?? '', 100); if ($nom === '') throw new Refus(400, 'Écrivez le nom du plat');
    q('INSERT INTO idees (nom, categorie) VALUES (?, ?)', [$nom, 'Nos idées']); return idees();
  }
  if (preg_match('/^(PUT|DELETE) idees\/(\d{1,15})$/D', $c, $r)) {
    $id = (int)$r[2];
    if ($r[1] === 'DELETE') { q('DELETE FROM idees WHERE id = ?', [$id]); return idees(); }
    if (!q('SELECT 1 FROM idees WHERE id = ?', [$id])->fetchColumn()) throw new Refus(404, 'Cette idée n\'existe plus');
    q(!empty(corps()['envie']) ? 'INSERT OR IGNORE INTO envies VALUES (?, ?)' : 'DELETE FROM envies WHERE idee_id = ? AND prenom = ?', [$id, $moi['prenom']]);
    return idees();
  }
  return false;
}
