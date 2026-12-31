<?php
// Budget nourriture : total par mois, et import de tickets depuis un fichier Excel ou CSV (lu sur le téléphone)
declare(strict_types=1);
function moisOk(mixed $m): string { return substr(dateOk(is_string($m) ? "$m-01" : null), 0, 7); }
function periodeBudget(string $mois): array {
  // Les douze derniers mois ; pour un mois plus ancien, les douze mois qui finissent par lui
  $debut = fn($m) => date('Y-m', strtotime("$m-01 12:00 -11 months")); $a = date('Y-m'); if ($mois > $a || $mois < $debut($a)) $a = $mois;
  return [$debut($a), $a];
}
function budget(string $mois): array {
  [$du, $a] = periodeBudget($mois);
  $l = q("SELECT substr(date, 1, 7) AS mois, COUNT(*) AS nombre, COALESCE(SUM(montant), 0) AS total FROM tickets WHERE categorie = 'Nourriture' AND substr(date, 1, 7) BETWEEN ? AND ? GROUP BY 1 ORDER BY 1 DESC", [$du, $a])->fetchAll();
  return ['mois' => $mois, 'objectif' => param('budget_nourriture') === null ? null : (float)param('budget_nourriture'), 'historique' => $l,
    'tickets' => q("SELECT id, objet, magasin, date, montant FROM tickets WHERE categorie = 'Nourriture' AND substr(date, 1, 7) = ? ORDER BY date DESC, id DESC", [$mois])->fetchAll()];
}
function importer(array $lignes, string $prenom): array {
  if (!$lignes || count($lignes) > 3000) throw new Refus(400, 'Importez entre 1 et 3000 tickets à la fois');
  $propres = [];
  foreach (array_values($lignes) as $i => $x) {
    $m = is_array($x) ? ($x['montant'] ?? null) : null;
    if (!is_int($m) && !is_float($m) || $m < 0 || $m >= 1e7) throw new Refus(400, 'Montant incorrect, ticket ' . ($i + 1));
    $propres[] = [dateOk($x['date'] ?? null), texte($x['magasin'] ?? '', 80), round((float)$m, 2), texte($x['objet'] ?? '', 120), in_array($x['categorie'] ?? '', CATEGORIES, true) ? $x['categorie'] : 'Autre', is_array($x['articles'] ?? null) ? $x['articles'] : []];
  }
  // Même date, même magasin, même prix : déjà là. Deux achats identiques dans le fichier restent deux achats.
  $cle = fn($d, $m, $p) => "$d|" . mb_strtolower($m) . '|' . number_format((float)$p, 2, '.', '');
  [$ajoutes, $detailles] = transaction(function () use ($propres, $cle, $prenom) {
    $vus = []; foreach (q('SELECT id, date, magasin, montant FROM tickets WHERE montant IS NOT NULL ORDER BY id')->fetchAll() as $t) { $k = $cle($t['date'], $t['magasin'], $t['montant']); $vus[$k][] = $t['id']; }
    $n = 0; $det = 0;
    foreach ($propres as [$d, $m, $p, $o, $c, $art]) {
      $k = $cle($d, $m, $p); if ($vus[$k] ?? []) {   // déjà là : on ajoute seulement le détail qui manquait
        $id = array_shift($vus[$k]); if ($art && !q('SELECT 1 FROM articles WHERE ticket_id = ?', [$id])->fetchColumn()) { garderArticles($art, $id, null); $det++; } continue;
      }
      if ($o === '') $o = $c === 'Nourriture' ? 'Courses' : ($m !== '' ? $m : 'Achat');
      q('INSERT INTO tickets (objet,magasin,date,montant,garantie_mois,fin,categorie,note,auteur) VALUES (?,?,?,?,0,NULL,?,?,?)', [$o, $m, $d, $p, $c, '', $prenom]); $n++; if ($art) garderArticles($art, (int)$GLOBALS['db']->lastInsertId(), null);
    }
    return [$n, $det];
  });
  if ($ajoutes) { regler('liste_a_copier', '1'); aCopier(); }
  return ['ajoutes' => $ajoutes, 'deja' => count($propres) - $ajoutes, 'detailles' => $detailles];
}
// Ajout groupé : une photo par ticket. Renvoyer deux fois le même paquet n'enregistre rien en double.
function enregistrerLot(array $l, string $prenom): array {
  if (!$l || count($l) > 50) throw new Refus(400, 'Enregistrez entre 1 et 50 tickets à la fois');
  $erreurs = [];
  foreach (array_values($l) as $i => $x) {
    $erreurs[$i] = '';
    try {
      if (!is_array($x)) throw new Refus(400, 'Ticket illisible');
      $f = q('SELECT * FROM fichiers WHERE id = ?', [is_int($x['fichier'] ?? null) ? $x['fichier'] : 0])->fetch();
      if (!$f) throw new Refus(404, 'La photo n\'est plus sur le site. Enlevez ce ticket et reprenez la photo');
      if ($f['ticket_id'] !== null) continue;
      if (!is_int($x['montant'] ?? null) && !is_float($x['montant'] ?? null)) throw new Refus(400, 'Montant incorrect');
      $c = in_array($x['categorie'] ?? '', CATEGORIES, true) ? $x['categorie'] : 'Autre'; $o = texte($x['objet'] ?? '', 120);
      if ($o === '') $o = $c === 'Nourriture' ? 'Courses' : (texte($x['magasin'] ?? '', 80) ?: 'Achat');
      enregistrer(['objet' => $o, 'magasin' => $x['magasin'] ?? '', 'date' => $x['date'] ?? null, 'montant' => $x['montant'], 'garantie_mois' => $c === 'Nourriture' ? 0 : 24, 'categorie' => $c, 'fichiers' => [$f['id']]], null, $prenom);
    } catch (Refus $e) { $erreurs[$i] = $e->getMessage(); }
  }
  return ['erreurs' => $erreurs];
}
function apiBudget(string $c, array $moi): mixed {
  if ($c === 'GET budget') return budget(moisOk($_GET['mois'] ?? date('Y-m')));
  if ($c === 'PUT budget') {
    $v = corps()['objectif'] ?? null;
    if ($v === null || $v === '') { q("DELETE FROM params WHERE cle = 'budget_nourriture'"); return (object)[]; }
    $v = filter_var($v, FILTER_VALIDATE_FLOAT); if ($v === false || $v <= 0 || $v > 1e6) throw new Refus(400, 'Montant incorrect');
    regler('budget_nourriture', (string)$v); return (object)[];
  }
  if ($c === 'POST tickets/importer') { $l = corps()['lignes'] ?? null; if (!is_array($l)) throw new Refus(400, 'Fichier illisible'); return importer($l, $moi['prenom']); }
  if ($c === 'POST tickets/lot') { $l = corps()['tickets'] ?? null; return enregistrerLot(is_array($l) ? $l : [], $moi['prenom']); }
  return false;
}
