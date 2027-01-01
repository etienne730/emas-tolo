<?php
// Notifications sur les téléphones (Web Push : RFC 8291 pour le chiffrement, RFC 8292 pour la signature)
declare(strict_types=1);
const CHOIX = ['table', 'rappel', 'plat', 'presence'];
const DEBUT_CLE = "\x30\x59\x30\x13\x06\x07\x2a\x86\x48\xce\x3d\x02\x01\x06\x08\x2a\x86\x48\xce\x3d\x03\x01\x07\x03\x42\x00";
function b64u(string $b): string { return rtrim(strtr(base64_encode($b), '+/', '-_'), '='); }
function deb64u(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/'), true); }
function nouvelleCle(): OpenSSLAsymmetricKey {
  $k = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
  if (!$k) throw new Exception('Le serveur ne peut pas créer de clé pour les notifications');
  return $k;
}
function pointPublic(OpenSSLAsymmetricKey $k): string { $e = openssl_pkey_get_details($k)['ec']; return "\x04" . str_pad($e['x'], 32, "\0", STR_PAD_LEFT) . str_pad($e['y'], 32, "\0", STR_PAD_LEFT); }
function cleServeur(): OpenSSLAsymmetricKey {
  if (!param('push_cle')) { openssl_pkey_export(nouvelleCle(), $pem); q('INSERT OR IGNORE INTO params VALUES (?, ?)', ['push_cle', $pem]); }
  return openssl_pkey_get_private(param('push_cle'));
}
function adressePushOk(string $u): bool {
  if (($t = getenv('PUSH_TEST')) && str_starts_with($u, $t)) return true;   // essais seulement
  $p = parse_url($u);
  return strlen($u) <= 1000 && ($p['scheme'] ?? '') === 'https' && !isset($p['port']) && !isset($p['user'])
    && preg_match('/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/D', $p['host'] ?? '') === 1;
}
function chiffrer(string $texte, string $pubTel, string $auth): string {
  $moi = nouvelleCle(); $pub = pointPublic($moi); $sel = random_bytes(16);
  $tel = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(DEBUT_CLE . $pubTel), 64, "\n") . "-----END PUBLIC KEY-----\n");
  $commun = $tel ? openssl_pkey_derive($tel, $moi) : false;
  if ($commun === false) throw new Exception('Clé du téléphone invalide');
  $ikm = hash_hkdf('sha256', $commun, 32, "WebPush: info\0$pubTel$pub", $auth);
  $c = openssl_encrypt("$texte\x02", 'aes-128-gcm', hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $sel), OPENSSL_RAW_DATA, hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $sel), $tag);
  return $sel . pack('N', 4096) . chr(65) . $pub . $c . $tag;
}
function signature(string $adresse): string {
  $p = parse_url($adresse); $hote = preg_replace('/[^a-z0-9.:-]/i', '', $_SERVER['HTTP_HOST'] ?? 'localhost');
  $t = b64u('{"typ":"JWT","alg":"ES256"}') . '.' . b64u(json_encode(['aud' => "{$p['scheme']}://{$p['host']}" . (isset($p['port']) ? ":{$p['port']}" : ''), 'exp' => time() + 43200, 'sub' => "https://$hote"], JSON_UNESCAPED_SLASHES));
  $k = cleServeur(); openssl_sign($t, $der, $k, OPENSSL_ALGO_SHA256);
  $lr = ord($der[3]); $r = substr($der, 4, $lr); $s = substr($der, 6 + $lr, ord($der[5 + $lr]));   // DER vers r||s
  $f = fn($n) => str_pad(ltrim($n, "\0"), 32, "\0", STR_PAD_LEFT);
  return "vapid t=$t." . b64u($f($r) . $f($s)) . ', k=' . b64u(pointPublic($k));
}
// Envoie à une liste d'abonnements ; ceux qui n'existent plus sont effacés. Rend le nombre d'envois acceptés.
function pousser(array $abonnes, array $message, bool $urgent = false): int {
  $n = 0;
  foreach ($abonnes as $a) try {
    $h = curl_init($a['adresse']);
    curl_setopt_array($h, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 15,
      CURLOPT_POSTFIELDS => chiffrer(json_encode($message, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), deb64u($a['cle']), deb64u($a['secret'])),
      CURLOPT_HTTPHEADER => ['Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm', $urgent ? 'TTL: 1800' : 'TTL: 36000', $urgent ? 'Urgency: high' : 'Urgency: normal', 'Expect:', 'Authorization: ' . signature($a['adresse'])]]);
    curl_exec($h); $s = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
    if ($s === 404 || $s === 410) q('DELETE FROM abonnements WHERE adresse = ?', [$a['adresse']]);
    elseif ($s >= 200 && $s < 300) $n++;
    else error_log("Famille : notification refusée ($s) par " . parse_url($a['adresse'], PHP_URL_HOST));
  } catch (Exception $e) { error_log('Famille : notification : ' . $e->getMessage()); }
  return $n;
}
$aPousser = [];
// Prévient les autres, après la réponse
function prevenir(string $genre, array $moi, string $titre, string $corps, string $page, string $sujet): void {
  global $aPousser; $aPousser[] = [$genre, $moi['prenom'], ['titre' => $titre, 'corps' => $corps, 'page' => $page, 'sujet' => $sujet], null];
}
function pousserTout(): void {
  global $aPousser;
  foreach ($aPousser as [$genre, $sauf, $m, $vers]) pousser($vers ?? array_filter(q('SELECT a.*, s.prenom FROM abonnements a JOIN sessions s ON s.jeton = a.jeton')->fetchAll(), fn($a) => $a['prenom'] !== $sauf && in_array($genre, explode(',', $a['choix']), true)), $m);
}
function rappelDuJour(): array {
  $d = date('Y-m-d');
  if (param('rappel_fait') === $d) return ['message' => 'Rappel déjà envoyé aujourd\'hui'];
  regler('rappel_fait', $d);
  $l = [];
  foreach (['midi' => 'Midi', 'soir' => 'Soir'] as $s => $nom) {
    $plat = q('SELECT plat FROM plats WHERE date = ? AND service = ?', [$d, $s])->fetchColumn();
    $l[] = "$nom : " . ($plat ?: 'plat à choisir') . ", " . aTableTexte($d, $s);
  }
  $a = array_filter(q('SELECT * FROM abonnements')->fetchAll(), fn($a) => in_array('rappel', explode(',', $a['choix']), true));
  return ['message' => 'Rappel envoyé', 'telephones' => pousser($a, ['titre' => 'Êtes-vous là aujourd\'hui ?', 'corps' => implode("\n", $l), 'page' => '#/', 'sujet' => 'rappel'])];
}
// Appel immédiat aux autres téléphones (tous, ou seulement $vers), une fois par minute au plus
function appeler(array $moi, string $sujet, string $titre, string $corps, string $dejaDit, ?array $vers = null): array {
  $a = $vers ?? array_values(array_filter(q('SELECT * FROM abonnements WHERE jeton <> ?', [$moi['jeton']])->fetchAll(), fn($a) => in_array('table', explode(',', $a['choix']), true)));
  if (!$a) throw new Refus(409, 'Aucun autre téléphone n\'a activé les notifications. Chacun doit le faire dans Réglages');
  $pris = q('INSERT INTO params VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur WHERE CAST(valeur AS INTEGER) <= ?', ["{$sujet}_quand", (string)time(), time() - 60])->rowCount();
  if (!$pris) throw new Refus(429, $dejaDit);
  $n = pousser($a, ['titre' => $titre, 'corps' => $corps, 'page' => '#/', 'sujet' => $sujet], true);
  if (!$n) { regler("{$sujet}_quand", '0'); throw new Refus(502, 'L\'appel n\'est pas parti. Réessayez'); }
  return ['telephones' => $n];
}
// Le repas du moment : midi jusqu'à 16 h, puis le soir. Seuls les présents sont appelés, sauf si on demande tout le monde.
function aTable(array $moi, bool $tous): array {
  $s = (int)date('G') < 16 ? 'midi' : 'soir'; $vers = null; $sans = [];
  if (!$tous) {
    $gens = array_values(array_filter(q("SELECT p.id, p.nom FROM presences x JOIN personnes p ON p.id = x.personne_id WHERE x.date = ? AND x.service = ? AND x.etat = 'oui' ORDER BY p.id", [date('Y-m-d'), $s])->fetchAll(), fn($p) => nomSimple($p['nom']) !== nomSimple($moi['prenom'])));
    if (!$gens) return ['telephones' => 0, 'personne' => true];
    [$tel, $sans] = telephonesDe($gens); $vers = array_values(array_filter($tel, fn($a) => $a['jeton'] !== $moi['jeton']));
    if (!$vers) throw new Refus(409, 'Notifications pas activées pour : ' . implode(', ', $sans) . '. Chacun doit le faire dans Réglages');
  }
  $plat = q('SELECT plat FROM plats WHERE date = ? AND service = ?', [date('Y-m-d'), $s])->fetchColumn();
  return appeler($moi, 'table', 'À table !', ($plat ? "$plat, c'est prêt" : 'Le repas est prêt') . ". {$moi['prenom']} vous attend.", 'La famille vient d\'être appelée. Attendez une minute avant de recommencer', $vers) + ['sans' => $sans];
}
function apiPush(string $c, array $moi): mixed {
  if ($c === 'POST table') return aTable($moi, !empty(corps()['tous']));
  if ($c === 'POST faim') return appeler($moi, 'faim', "J'ai faim !", "{$moi['prenom']} a faim.", 'La famille est déjà prévenue. Attendez une minute avant de recommencer');
  if ($c === 'GET push') {
    if (!param('rappel_cle')) q('INSERT OR IGNORE INTO params VALUES (?, ?)', ['rappel_cle', bin2hex(random_bytes(16))]);
    $a = q('SELECT choix FROM abonnements WHERE jeton = ?', [$moi['jeton']])->fetchColumn();
    return ['cle' => b64u(pointPublic(cleServeur())), 'choix' => $a === false ? null : array_values(array_filter(explode(',', $a), 'strlen')), 'rappel' => 'api.php?r=rappel/' . param('rappel_cle'), 'rappel_fait' => param('rappel_fait')];
  }
  if ($c === 'PUT push') {
    $o = corps(); $u = is_string($o['adresse'] ?? null) ? $o['adresse'] : ''; $cle = texte($o['cle'] ?? '', 100); $sec = texte($o['secret'] ?? '', 50);
    if (!adressePushOk($u) || strlen(deb64u($cle)) !== 65 || deb64u($cle)[0] !== "\x04" || strlen(deb64u($sec)) !== 16) throw new Refus(400, 'Ce navigateur ne permet pas les notifications');
    $ancien = q('SELECT choix FROM abonnements WHERE adresse = ?', [$u])->fetchColumn();
    $choix = is_array($o['choix'] ?? null) ? implode(',', array_intersect(CHOIX, $o['choix'])) : ($ancien === false ? 'table,rappel,plat' : $ancien);
    q('DELETE FROM abonnements WHERE jeton = ? AND adresse <> ?', [$moi['jeton'], $u]);
    q('INSERT INTO abonnements VALUES (?, ?, ?, ?, ?) ON CONFLICT(adresse) DO UPDATE SET cle = excluded.cle, secret = excluded.secret, jeton = excluded.jeton, choix = excluded.choix', [$u, $cle, $sec, $moi['jeton'], $choix]);
    $envoye = null;
    if (!empty($o['essai'])) $envoye = pousser(q('SELECT * FROM abonnements WHERE adresse = ?', [$u])->fetchAll(), ['titre' => 'Notifications activées', 'corps' => 'Ce téléphone recevra les nouvelles de la famille.', 'page' => '#/', 'sujet' => 'essai']);
    return ['choix' => array_values(array_filter(explode(',', $choix), 'strlen')), 'essai' => $envoye];
  }
  if ($c === 'DELETE push') { q('DELETE FROM abonnements WHERE jeton = ?', [$moi['jeton']]); return (object)[]; }
  return false;
}
