<?php
// kDrive (Infomaniak) par WebDAV. Le mot de passe reste sur le serveur.
declare(strict_types=1);
function nomSur(string $s): string { return trim(mb_substr(ltrim(preg_replace(['~[/\\\\:*?"<>|\x00-\x1f]+~', '~\s+~u'], ['-', ' '], $s), '.'), 0, 120)); }
function kdCfg(): array {
  return ['id' => param('kdrive_id') ?? '', 'user' => param('kdrive_user') ?? '', 'pass' => param('kdrive_pass') ?? '',
    'dossier' => implode('/', array_filter(array_map('nomSur', explode('/', param('kdrive_dossier') ?: 'Private/Tickets famille')), 'strlen'))];
}
function kdActif(): bool { $c = kdCfg(); return $c['id'] !== '' && $c['user'] !== '' && $c['pass'] !== ''; }
function kdRequete(string $methode, string $chemin, array $entetes = [], ?string $corps = null): array {
  $c = kdCfg(); $base = getenv('KDRIVE_URL') ?: "https://{$c['id']}.connect.kdrive.infomaniak.com";   // KDRIVE_URL : essais seulement
  $h = curl_init($base . '/' . implode('/', array_map('rawurlencode', array_filter(explode('/', $chemin), 'strlen'))));
  curl_setopt_array($h, [CURLOPT_CUSTOMREQUEST => $methode, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_TIMEOUT => 120,
    CURLOPT_HTTPAUTH => CURLAUTH_BASIC, CURLOPT_USERNAME => $c['user'], CURLOPT_PASSWORD => $c['pass'], CURLOPT_USERAGENT => 'Famille/2.0 (WebDAV)', CURLOPT_HTTPHEADER => [...$entetes, 'Expect:']]);
  if ($corps !== null) curl_setopt($h, CURLOPT_POSTFIELDS, $corps);
  $r = curl_exec($h);
  if ($r === false) throw new Exception('kDrive ne répond pas : ' . curl_error($h));
  return [curl_getinfo($h, CURLINFO_RESPONSE_CODE), $r];
}
function kdErreur(int $s, string $quoi): Exception {
  return new Exception($s === 401 ? 'kDrive refuse l\'e-mail ou le mot de passe d\'application' : ($s === 403 ? "kDrive refuse l'accès ($quoi)" : "kDrive : erreur $s ($quoi)"));
}
function kdLister(string $chemin, string $profondeur): array {
  return kdRequete('PROPFIND', $chemin, ["Depth: $profondeur", 'Content-Type: application/xml; charset=utf-8'], '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>');
}
function kdDossiers(string $chemin): void {
  static $faits = []; $p = '';
  foreach (explode('/', $chemin) as $x) {
    $p .= "/$x"; if (isset($faits[$p])) continue;
    [$s] = kdRequete('MKCOL', $p);
    if (!in_array($s, [201, 405, 301, 302], true) && !in_array(kdLister($p, '0')[0], [200, 207], true)) throw kdErreur($s, 'création du dossier ' . substr($p, 1));
    $faits[$p] = true;
  }
}
function kdEnvoyer(string $sous, string $nom, string $corps, string $type): string {
  $dos = kdCfg()['dossier'] . ($sous === '' ? '' : '/' . nomSur($sous)); kdDossiers($dos);
  $chemin = $dos . '/' . nomSur($nom);
  [$s] = kdRequete('PUT', $chemin, ["Content-Type: $type"], $corps);
  if (!in_array($s, [200, 201, 204], true)) throw kdErreur($s, "envoi de $nom");
  return $chemin;
}
function kdTester(): string {
  if (!kdActif()) throw new Exception('Remplissez l\'ID kDrive, l\'e-mail et le mot de passe d\'application');
  [$s, $xml] = kdLister('/', '1');
  if ($s !== 200 && $s !== 207) throw kdErreur($s, 'connexion');
  $racine = [];
  preg_match_all('~<(?:\w+:)?response\b.*?</(?:\w+:)?response>~s', $xml, $l);
  foreach ($l[0] as $r) if (preg_match('~<(?:\w+:)?collection\b~', $r) && preg_match('~<(?:\w+:)?href>([^<]*)<~', $r, $m)) {
    $n = basename(rawurldecode(preg_replace('~^https?://[^/]+~', '', $m[1]))); if ($n !== '') $racine[] = $n;
  }
  $d = kdCfg()['dossier']; $premier = explode('/', $d)[0];
  if ($racine && !in_array($premier, $racine, true)) throw new Exception("Connexion réussie, mais le dossier « $premier » n'existe pas. Dossiers trouvés : " . implode(', ', array_map(fn($n) => "« $n »", $racine)));
  kdDossiers($d);
  return $d;
}
function listeCsv(): string {
  $jour = fn($d) => $d ? implode('.', array_reverse(explode('-', $d))) : '';
  $c = fn($v) => '"' . str_replace('"', '""', (preg_match('/^[=+\-@]/', (string)$v) ? "'" : '') . $v) . '"';
  $l = [['Achat', 'Objet', 'Magasin', 'CHF', 'Fin de garantie', 'Catégorie', 'Ajouté par', 'Note']];
  foreach (q('SELECT * FROM tickets ORDER BY date DESC, id DESC')->fetchAll() as $t)
    $l[] = [$jour($t['date']), $t['objet'], $t['magasin'], $t['montant'] === null ? '' : number_format($t['montant'], 2, '.', ''), $jour($t['fin']), $t['categorie'], $t['auteur'], $t['note']];
  return "\u{feff}" . implode("\r\n", array_map(fn($x) => implode(';', array_map($c, $x)), $l));
}
// Copie ce qui manque ; ce qui échoue est repris à une visite suivante
function kdCopier(): void {
  global $data;
  $verrou = fopen("$data/copie.verrou", 'c');
  if (!$verrou || !flock($verrou, LOCK_EX)) return;
  try {
    regler('kdrive_essai', (string)time());
    foreach (q('SELECT * FROM tickets WHERE copie < version')->fetchAll() as $t) {
      foreach (q('SELECT * FROM fichiers WHERE ticket_id = ? ORDER BY id', [$t['id']])->fetchAll() as $f) {
        $nom = nomSur(implode('_', array_filter([$t['date'], mb_substr($t['magasin'], 0, 30), mb_substr($t['objet'], 0, 45), $t['fin'] ? 'garantie ' . $t['fin'] : '', (string)$f['id']], 'strlen')) . '.' . TYPES[$f['type']]);
        $an = substr($t['date'], 0, 4);
        if ($f['distant'] === kdCfg()['dossier'] . "/$an/$nom" || !is_file(cheminFichier($f))) continue;
        $distant = kdEnvoyer($an, $nom, file_get_contents(cheminFichier($f)), $f['type']);
        q('UPDATE fichiers SET distant = ? WHERE id = ?', [$distant, $f['id']]);
        if ($f['distant'] && $f['distant'] !== $distant) kdRequete('DELETE', $f['distant']);
      }
      q('UPDATE tickets SET copie = ? WHERE id = ?', [$t['version'], $t['id']]);
    }
    if (param('liste_a_copier') === '1') {
      regler('liste_a_copier', '0');
      try { kdEnvoyer('', 'Liste des tickets.csv', listeCsv(), 'text/csv'); } catch (Exception $e) { regler('liste_a_copier', '1'); throw $e; }
    }
    regler('kdrive_erreur', '');
  } catch (Exception $e) { regler('kdrive_erreur', $e->getMessage()); }
  finally { flock($verrou, LOCK_UN); }
}
