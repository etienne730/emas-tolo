<?php
// Prévisions de MétéoSuisse par code postal (données ouvertes, CC BY : la source doit être citée)
declare(strict_types=1);
const METEO = 'https://data.geo.admin.ch/ch.meteoschweiz.ogd-local-forecasting';
function meteoLire(string $chemin): ?string {
  $h = curl_init((getenv('METEO_TEST') ?: METEO) . $chemin);
  curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_TIMEOUT => 20, CURLOPT_ENCODING => '', CURLOPT_USERAGENT => 'Famille/2.0']);
  $t = curl_exec($h); $s = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
  if ($s === 404 || $s === 403) return null;
  if ($t === false || $s !== 200) throw new Exception('MétéoSuisse ne répond pas');
  return $t;
}
function meteoCharger(int $point): array {
  // Une série de fichiers par heure (UTC) ; la dernière peut ne pas être encore là
  for ($i = 0; $i < 5; $i++) {
    $h = gmdate('YmdH', time() - $i * 3600); $jours = [];
    foreach (['symbole' => 'jp2000d0', 'max' => 'tre200px', 'min' => 'tre200pn', 'pluie' => 'rka150p0'] as $nom => $p) {
      $t = meteoLire('/' . substr($h, 0, 8) . "-ch/vnut12.lssw.{$h}00.$p.csv"); if ($t === null) continue 2;
      preg_match_all("/^$point;2;(\d{4})(\d\d)(\d\d)\d{4};(-?\d+(?:\.\d+)?)\r?$/m", $t, $l, PREG_SET_ORDER);
      foreach ($l as $x) $jours["$x[1]-$x[2]-$x[3]"][$nom] = (float)$x[4];
    }
    $jours = array_filter($jours, fn($j) => isset($j['symbole'], $j['max'], $j['min'], $j['pluie'])); ksort($jours);
    if ($jours) return array_map(fn($d, $j) => ['date' => $d] + $j, array_keys($jours), $jours);
  }
  throw new Exception('MétéoSuisse n\'a pas de prévision pour ce lieu en ce moment');
}
function meteo(): array {
  [$point, $nom] = explode('|', (param('meteo_lieu') ?? '') . '|'); if ($point === '') return ['lieu' => null];
  $c = json_decode(param('meteo') ?? '', true); if (!is_array($c) || ($c['point'] ?? '') !== $point) $c = ['point' => $point, 'quand' => 0, 'essai' => 0, 'jours' => []];
  if (time() - $c['quand'] > 3600 && time() - $c['essai'] > 300) {
    $c['essai'] = time(); regler('meteo', json_encode($c));   // un seul téléphone va chercher la nouvelle prévision
    try { $c['jours'] = meteoCharger((int)$point); $c['quand'] = time(); if (explode('|', param('meteo_lieu') ?? '')[0] === $point) regler('meteo', json_encode($c)); }
    catch (Exception $e) { error_log('Famille : météo : ' . $e->getMessage()); }
  }
  // Une prévision de plus d'un jour n'est plus montrée
  return ['lieu' => $nom, 'quand' => $c['quand'], 'jours' => time() - $c['quand'] < 86400 ? $c['jours'] : []];
}
function apiMeteo(string $c, array $moi): mixed {
  if ($c === 'GET meteo') return meteo();
  if ($c === 'GET lieux' || $c === 'PUT meteo') {
    $npa = $c === 'GET lieux' ? ($_GET['npa'] ?? '') : (corps()['npa'] ?? '');
    if (!is_string($npa) || !preg_match('/^[1-9]\d{3}$/D', $npa)) throw new Refus(400, 'Écrivez un code postal suisse, par exemple 1003');
    try { $t = meteoLire('/ogd-local-forecasting_meta_point.csv'); } catch (Exception $e) { throw new Refus(502, $e->getMessage()); }
    preg_match_all("/^(\d+);2;[^;]*;$npa;([^;]+);/m", mb_convert_encoding((string)$t, 'UTF-8', 'ISO-8859-1'), $l, PREG_SET_ORDER);
    if (!$l) throw new Refus(404, "MétéoSuisse ne connaît pas le code postal $npa");
    $l = array_map(fn($x) => ['id' => (int)$x[1], 'nom' => $x[2]], $l); if ($c === 'GET lieux') return $l;
    foreach ($l as $x) if ($x['id'] === (corps()['id'] ?? 0)) { regler('meteo_lieu', "$x[id]|$x[nom]"); return ['lieu' => $x['nom']]; }
    throw new Refus(400, 'Choisissez un lieu de la liste');
  }
  return false;
}
