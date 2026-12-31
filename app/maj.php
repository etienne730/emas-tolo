<?php
// Mise à jour depuis l'application : le site lit maj.json sur GitHub et remplace ses propres fichiers.
declare(strict_types=1);
const VERSION = 14;
const MAJ_ADRESSE = 'https://raw.githubusercontent.com/etienne730/emas-tolo/main/maj.json';
// Créé par installer.php : seule la personne qui a accès à l'hébergement peut choisir le mot de passe (ou le remettre à zéro)
const MAJ_LIBRE = __DIR__ . '/.maj-libre';

function majLire(): array {
  $h = curl_init(getenv('MAJ_TEST') ?: MAJ_ADRESSE);
  curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 40, CURLOPT_USERAGENT => 'Tolo']);
  $b = curl_exec($h); $s = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
  if ($s !== 200 || !is_string($b)) throw new Refus(502, "Impossible de lire les mises à jour ($s). Réessayez plus tard");
  $o = json_decode($b, true);
  if (!is_array($o) || !is_int($o['version'] ?? null) || !is_array($o['fichiers'] ?? null)) throw new Refus(502, 'Mise à jour illisible. Rien n\'a été changé');
  return $o;
}
// Vérifie tout avant d'écrire quoi que ce soit
function majVerifier(array $o): array {
  $r = [];
  foreach ($o['fichiers'] as $n => $c) {
    $b = is_string($c) ? @gzinflate((string)base64_decode($c, true)) : false;
    if (!preg_match('/^(\.htaccess|\.user\.ini|[A-Za-z0-9][A-Za-z0-9._-]*\.(php|js|css|html|json|png|txt))$/D', (string)$n) || $n === 'depart.php' || !is_string($b) || $b === '') throw new Refus(502, 'Mise à jour abîmée. Rien n\'a été changé');
    if (str_ends_with($n, '.php') && function_exists('token_get_all')) try { token_get_all($b, TOKEN_PARSE); } catch (ParseError) { throw new Refus(502, 'Mise à jour abîmée. Rien n\'a été changé'); }
    $r[$n] = $b;
  }
  foreach (['api.php', 'maj.php', 'app.js', 'index.html'] as $n) if (!isset($r[$n])) throw new Refus(502, 'Mise à jour incomplète. Rien n\'a été changé');
  return $r;
}
// Garde les réglages de l'hébergeur et remplace seulement notre bloc (même règle que dans installer.php)
function majFusion(string $n, string $b, string $avant): string {
  $m = $n === '.htaccess' ? '#' : ';'; $debut = "$m DEBUT FAMILLE"; $fin = "$m FIN FAMILLE";
  $avant = rtrim(preg_replace('/^' . preg_quote($debut, '/') . '$.*?^' . preg_quote($fin, '/') . '$\n?/ms', '', $avant));
  return ($avant === '' ? '' : "$avant\n\n") . "$debut\n" . rtrim($b) . "\n$fin\n";
}
function majEcrire(array $fichiers): void {
  $avant = []; $neufs = [];
  try {
    foreach ($fichiers as $n => $b) {
      $p = __DIR__ . "/$n"; $a = is_file($p) ? file_get_contents($p) : null;
      if ($a === false) throw new Exception("lecture de $n");
      if ($n === '.htaccess' || $n === '.user.ini') $b = majFusion($n, $b, $a ?? '');
      if ($a === $b) continue;
      if (@file_put_contents(__DIR__ . "/.$n.neuf", $b) !== strlen($b)) { @unlink(__DIR__ . "/.$n.neuf"); throw new Exception("écriture de $n"); }
      $avant[$n] = $a; $neufs[$n] = false;
    }
    foreach ($neufs as $n => $_) { if (!@rename(__DIR__ . "/.$n.neuf", __DIR__ . "/$n")) throw new Exception("remplacement de $n"); $neufs[$n] = true; }
  } catch (Throwable $e) {
    error_log('Famille : mise à jour : ' . $e->getMessage());
    foreach ($neufs as $n => $fait) if (!$fait) @unlink(__DIR__ . "/.$n.neuf"); elseif ($avant[$n] === null) @unlink(__DIR__ . "/$n"); else @file_put_contents(__DIR__ . "/$n", $avant[$n]);
    throw new Refus(500, 'Le site n\'a pas pu écrire les nouveaux fichiers. L\'ancienne version est gardée');
  } finally {
    if (function_exists('opcache_invalidate')) foreach ($neufs as $n => $_) if (str_ends_with($n, '.php')) @opcache_invalidate(__DIR__ . "/$n", true);
  }
}
function majMdp(array $o): void {
  $n = $o['mdp'] ?? ''; $vrai = param('maj_mdp');
  if ($vrai === null || is_file(MAJ_LIBRE)) throw new Refus(403, 'Choisissez d\'abord le mot de passe des mises à jour');
  if (q('SELECT COUNT(*) FROM essais WHERE qui = ? AND quand > ?', ['maj', time() - 900])->fetchColumn() >= 10) throw new Refus(429, 'Trop d\'essais. Réessayez dans 15 minutes');
  if (!is_string($n) || !password_verify(substr($n, 0, 200), $vrai)) { q('INSERT INTO essais VALUES (?, ?)', [time(), 'maj']); throw new Refus(400, 'Mot de passe des mises à jour incorrect'); }
}
function apiMaj(string $c, array $moi): mixed {
  global $data;
  if ($c === 'GET maj') {
    $r = ['version' => VERSION, 'mdp' => param('maj_mdp') !== null && !is_file(MAJ_LIBRE), 'libre' => is_file(MAJ_LIBRE), 'cles' => array_column(q('SELECT id FROM cles')->fetchAll(), 'id'), 'nouvelle' => null, 'erreur' => ''];
    try { $o = majLire(); if ($o['version'] > VERSION) $r['nouvelle'] = ['version' => $o['version'], 'nouveautes' => texte($o['nouveautes'] ?? '', 1000)]; } catch (Refus $e) { $r['erreur'] = $e->getMessage(); }
    return $r;
  }
  if ($c === 'PUT maj') {
    $n = corps()['mdp'] ?? '';
    if (!is_file(MAJ_LIBRE)) throw new Refus(403, 'Le mot de passe des mises à jour est déjà choisi');
    if (!is_string($n) || mb_strlen($n) < 10 || strlen($n) > 70) throw new Refus(400, 'Choisissez entre 10 et 70 caractères');
    if (verifier($n)) throw new Refus(400, 'Choisissez un autre mot de passe que celui de la famille');
    if (!@unlink(MAJ_LIBRE)) throw new Refus(500, 'Le site n\'a pas pu enregistrer ce mot de passe');
    q('DELETE FROM cles');
    regler('maj_mdp', password_hash($n, PASSWORD_DEFAULT));
    return (object)[];
  }
  if ($c === 'POST maj/defi') return defiNouveau($moi);
  if ($c === 'PUT maj/cle') { $o = corps(); majMdp($o); cleAjouter($moi, $o); return (object)[]; }
  if ($c === 'POST maj') {
    $o = corps();
    if (isset($o['cle']) && !is_file(MAJ_LIBRE)) cleVerifier($moi, $o['cle']); else majMdp($o);
    $v = fopen("$data/maj.verrou", 'c');
    if (!$v || !flock($v, LOCK_EX | LOCK_NB)) throw new Refus(409, 'Une mise à jour est déjà en cours');
    @set_time_limit(120); ignore_user_abort(true);
    $o = majLire();
    if ($o['version'] <= VERSION) return ['version' => VERSION, 'faite' => false];
    majEcrire(majVerifier($o));
    return ['version' => $o['version'], 'faite' => true];
  }
  return false;
}
