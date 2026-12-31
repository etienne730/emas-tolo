<?php
// Face ID ou empreinte pour les mises à jour (WebAuthn). Le site ne garde qu'une clé publique, jamais le visage.
declare(strict_types=1);
function defiNouveau(array $moi): array {
  $d = b64u(random_bytes(32));
  q('INSERT INTO defis VALUES (?, ?, ?) ON CONFLICT(jeton) DO UPDATE SET defi = excluded.defi, quand = excluded.quand', [$moi['jeton'], $d, time()]);
  return ['defi' => $d];
}
function cleHote(): string { return strtolower(preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '')); }
// Le défi ne sert qu'une fois, pour ce téléphone et ce site
function defiVerifier(array $moi, string $client, string $type): void {
  $d = q('SELECT defi FROM defis WHERE jeton = ? AND quand > ?', [$moi['jeton'], time() - 300])->fetchColumn();
  q('DELETE FROM defis WHERE jeton = ?', [$moi['jeton']]);
  $o = json_decode($client, true); $u = parse_url(is_string($o['origin'] ?? null) ? $o['origin'] : '');
  if (!is_string($d) || !is_array($o) || ($o['type'] ?? '') !== $type || !is_string($o['challenge'] ?? null) || !hash_equals($d, rtrim($o['challenge'], '='))
    || ($u['host'] ?? '') !== cleHote() || (($u['scheme'] ?? '') !== 'https' && cleHote() !== 'localhost')) throw new Refus(400, 'Vérification expirée. Réessayez');
}
function cleChamp(mixed $o, string $n): string { $v = is_array($o) ? ($o[$n] ?? '') : ''; return is_string($v) && strlen($v) <= 4000 ? deb64u($v) : ''; }
function cleAjouter(array $moi, array $o): void {
  defiVerifier($moi, cleChamp($o, 'client'), 'webauthn.create');
  $id = cleChamp($o, 'id'); $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(cleChamp($o, 'cle')), 64, "\n") . "-----END PUBLIC KEY-----\n";
  $k = @openssl_pkey_get_public($pem);
  if ($id === '' || strlen($id) > 1023 || !$k || !in_array(openssl_pkey_get_details($k)['type'], [OPENSSL_KEYTYPE_EC, OPENSSL_KEYTYPE_RSA], true)) throw new Refus(400, 'Ce téléphone ne permet pas d\'utiliser Face ID ici');
  q('INSERT OR REPLACE INTO cles VALUES (?, ?, ?)', [b64u($id), $pem, time()]);
}
function cleVerifier(array $moi, mixed $o): void {
  $client = cleChamp($o, 'client'); $auth = cleChamp($o, 'auth');
  defiVerifier($moi, $client, 'webauthn.get');
  $pem = q('SELECT pem FROM cles WHERE id = ?', [b64u(cleChamp($o, 'id'))])->fetchColumn();
  // Bon site, personne présente et reconnue (visage, empreinte ou code du téléphone), signature juste
  if (!is_string($pem) || strlen($auth) < 37 || !hash_equals(hash('sha256', cleHote(), true), substr($auth, 0, 32)) || (ord($auth[32]) & 5) !== 5
    || openssl_verify($auth . hash('sha256', $client, true), cleChamp($o, 'signature'), $pem, OPENSSL_ALGO_SHA256) !== 1) throw new Refus(400, 'Face ID n\'a pas été reconnu. Utilisez le mot de passe');
}
