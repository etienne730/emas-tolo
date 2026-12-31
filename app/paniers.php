<?php
// « Les paniers sont prêts » : une personne appelle, chacun valide quand il a monté son panier
declare(strict_types=1);
const PANIERS_DUREE = 7 * 86400;   // un appel oublié disparaît tout seul
// Même règle que sur la page d'accueil : accents et majuscules ne comptent pas
function nomSimple(string $n): string {
  $n = mb_strtolower(trim($n)); $n = preg_replace('/\p{Mn}/u', '', $n) ?? $n;
  return strtr($n, ['à' => 'a', 'â' => 'a', 'ä' => 'a', 'á' => 'a', 'ã' => 'a', 'ç' => 'c', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i', 'ñ' => 'n', 'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'ö' => 'o', 'õ' => 'o', 'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ÿ' => 'y']);
}
function paniersQui(): int { return (int)param('paniers_qui'); }
// Ceux qui ont un panier ; tant que rien n'est choisi, tout le monde sauf la personne qui appelle
function paniersGens(): array {
  $c = param('paniers_gens'); $l = $c === null ? null : array_map('intval', explode(',', $c));
  return array_values(array_filter(q('SELECT id, nom FROM personnes ORDER BY id')->fetchAll(), fn($p) => $p['id'] !== paniersQui() && ($l === null || in_array($p['id'], $l, true))));
}
function paniers(): array {
  $l = q('SELECT p.id, p.nom, b.fait FROM paniers b JOIN personnes p ON p.id = b.personne_id ORDER BY p.id')->fetchAll(); $quand = (int)param('paniers_debut');
  return ['qui' => paniersQui(), 'gens' => array_column(paniersGens(), 'id'), 'appel' => $l && $quand > time() - PANIERS_DUREE ? ['quand' => $quand, 'liste' => array_map(fn($p) => ['fait' => (bool)$p['fait']] + $p, $l)] : null];
}
// Les téléphones de ces personnes, et celles qu'on ne peut pas joindre
function telephonesDe(array $gens): array {
  $t = array_filter(q('SELECT a.*, s.prenom FROM abonnements a JOIN sessions s ON s.jeton = a.jeton')->fetchAll(), fn($a) => in_array('table', explode(',', $a['choix']), true));
  $noms = array_map(fn($p) => nomSimple($p['nom']), $gens);
  return [array_values(array_filter($t, fn($a) => in_array(nomSimple($a['prenom']), $noms, true))), array_values(array_column(array_filter($gens, fn($p) => !in_array(nomSimple($p['nom']), array_map(fn($a) => nomSimple($a['prenom']), $t), true)), 'nom'))];
}
function appelerPaniers(bool $rappel): array {
  $gens = transaction(function () use ($rappel) {
    if ($rappel) {
      $l = array_values(array_filter(paniers()['appel']['liste'] ?? [], fn($p) => !$p['fait'])); if (!$l) throw new Refus(409, 'Tous les paniers sont déjà montés');
    } else { $l = paniersGens(); if (!$l) throw new Refus(409, 'Choisissez d\'abord dans Réglages qui a un panier'); }
    if ((int)param('paniers_quand') > time() - 60) throw new Refus(429, 'La famille vient d\'être prévenue. Attendez une minute avant de recommencer');
    regler('paniers_quand', (string)time());
    if (!$rappel) { q('DELETE FROM paniers'); foreach ($l as $p) q('INSERT INTO paniers VALUES (?, 0)', [$p['id']]); regler('paniers_debut', (string)time()); }
    return $l;
  });
  [$tel, $sans] = telephonesDe($gens);
  $n = $tel ? pousser($tel, ['titre' => $rappel ? 'Votre panier vous attend' : 'Les paniers sont prêts', 'corps' => 'Montez votre panier, puis touchez « J\'ai monté mon panier ».', 'page' => '#/', 'sujet' => 'paniers'], true) : 0;
  return paniers() + ['telephones' => $n, 'sans' => $sans];
}
function panierFait(array $moi, int $id, bool $fait): array {
  $fini = transaction(function () use ($id, $fait) {
    if (!paniers()['appel']) throw new Refus(409, 'Cet appel est terminé');
    $avant = q('SELECT fait FROM paniers WHERE personne_id = ?', [$id])->fetchColumn(); if ($avant === false) throw new Refus(404, 'Cette personne n\'a pas de panier');
    q('UPDATE paniers SET fait = ? WHERE personne_id = ?', [$fait ? time() : 0, $id]);
    return $fait && !$avant && !q('SELECT 1 FROM paniers WHERE fait = 0')->fetchColumn();
  });
  if ($fini && ($p = q('SELECT id, nom FROM personnes WHERE id = ?', [paniersQui()])->fetch())) {
    global $aPousser; $tel = array_values(array_filter(telephonesDe([$p])[0], fn($a) => $a['jeton'] !== $moi['jeton']));
    if ($tel) $aPousser[] = ['', '', ['titre' => 'Tous les paniers sont montés', 'corps' => 'Tout le monde a validé.', 'page' => '#/', 'sujet' => 'paniers'], $tel];
  }
  return paniers();
}
function apiPaniers(string $c, array $moi): mixed {
  if ($c === 'GET paniers') return paniers();
  if ($c === 'POST paniers') return appelerPaniers(!empty(corps()['rappel']));
  if ($c === 'PUT paniers/fait') { $o = corps(); return panierFait($moi, (int)texte($o['id'] ?? '', 15), !empty($o['fait'])); }
  if ($c === 'DELETE paniers') { q('DELETE FROM paniers'); return paniers(); }
  if ($c === 'PUT paniers') {
    $o = corps(); $tous = array_column(q('SELECT id FROM personnes')->fetchAll(), 'id'); $qui = (int)texte($o['qui'] ?? '', 15);
    if ($qui && !in_array($qui, $tous, true)) throw new Refus(404, 'Cette personne n\'est plus dans la liste');
    regler('paniers_qui', (string)$qui); if (is_array($o['gens'] ?? null)) regler('paniers_gens', implode(',', array_intersect($tous, $o['gens'])));
    return paniers();
  }
  return false;
}
