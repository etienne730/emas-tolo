<?php
// Application de la famille : repas, agenda, tickets et garanties. PHP 8.1 ou plus récent, base SQLite.
declare(strict_types=1);
ini_set('display_errors', '0');
date_default_timezone_set('Europe/Zurich');
class Refus extends Exception { function __construct(public int $statut, string $m) { parent::__construct($m); } }

function repondre(mixed $o, int $code = 200): void {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  header('X-Content-Type-Options: nosniff');
  echo json_encode($o, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
}

// Données : à côté du site si possible (hors d'atteinte d'internet), sinon dans data/ protégé par .htaccess
function dossierDonnees(): string {
  if ($d = getenv('DATA_DIR')) { is_dir("$d/fichiers") || mkdir("$d/fichiers", 0700, true); return $d; }
  $dedans = __DIR__ . '/data'; $dehors = dirname(__DIR__) . '/famille-donnees';
  if (!is_file("$dedans/famille.db") && (is_dir("$dehors/fichiers") || @mkdir("$dehors/fichiers", 0700, true)) && is_writable($dehors)) return $dehors;
  if (!is_dir("$dedans/fichiers") && !@mkdir("$dedans/fichiers", 0700, true)) throw new Refus(500, 'Le serveur ne peut pas créer le dossier des données');
  if (!is_file("$dedans/.htaccess")) file_put_contents("$dedans/.htaccess", "Require all denied\n");
  return $dedans;
}
function q(string $sql, array $v = []): PDOStatement { global $db; $s = $db->prepare($sql); $s->execute($v); return $s; }
function param(string $c): ?string { $v = q('SELECT valeur FROM params WHERE cle = ?', [$c])->fetchColumn(); return $v === false ? null : $v; }
function regler(string $c, string $v): void { q('INSERT INTO params VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur', [$c, $v]); }
function texte(mixed $v, int $max): string { return is_scalar($v) ? mb_substr(trim(mb_scrub((string)$v)), 0, $max) : ''; }
function corps(): array { $o = json_decode((string)file_get_contents('php://input'), true); if (!is_array($o)) throw new Refus(400, 'Demande illisible'); return $o; }
function dateOk(mixed $d): string {
  if (!is_string($d) || !preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D', $d, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) throw new Refus(400, 'Date incorrecte');
  return $d;
}
function transaction(callable $f): mixed {
  global $db; $db->exec('BEGIN IMMEDIATE');
  try { $r = $f(); $db->exec('COMMIT'); return $r; } catch (Throwable $e) { $db->exec('ROLLBACK'); throw $e; }
}

const CATEGORIES = ['Nourriture', 'Électroménager', 'Électronique', 'Maison', 'Vêtements', 'Outils et jardin', 'Voiture et vélo', 'Enfants', 'Santé', 'Autre'];
const TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];
const DUREE = 365 * 86400;
function cheminFichier(array $f): string { global $data; return "$data/fichiers/{$f['id']}." . TYPES[$f['type']]; }
function finGarantie(string $date, int $mois): ?string {
  if (!$mois) return null;
  [$a, $m, $j] = array_map('intval', explode('-', $date)); $t = $a * 12 + $m - 1 + $mois; $an = intdiv($t, 12); $mo = $t % 12 + 1;
  return sprintf('%04d-%02d-%02d', $an, $mo, min($j, (int)date('t', mktime(12, 0, 0, $mo, 1, $an))));
}
function verifier(mixed $mdp): bool { return is_string($mdp) && password_verify(substr($mdp, 0, 200), param('mdp') ?? (is_file(__DIR__ . '/depart.php') ? require __DIR__ . '/depart.php' : '')); }
function lireTicket(int $id): array {
  $t = q('SELECT * FROM tickets WHERE id = ?', [$id])->fetch();
  if (!$t) throw new Refus(404, 'Ce ticket n\'existe plus');
  return $t + ['fichiers' => q('SELECT id, type FROM fichiers WHERE ticket_id = ? ORDER BY id', [$id])->fetchAll()];
}
function enregistrer(array $o, ?int $id, string $prenom): array {
  $objet = texte($o['objet'] ?? '', 120); $mois = filter_var($o['garantie_mois'] ?? 0, FILTER_VALIDATE_INT);
  if ($objet === '') throw new Refus(400, 'Indiquez ce que vous avez acheté');
  $date = dateOk($o['date'] ?? null);
  if ($mois === false || $mois < 0 || $mois > 600) throw new Refus(400, 'Durée de garantie incorrecte');
  $m = $o['montant'] ?? null; $montant = $m === null || $m === '' ? null : filter_var($m, FILTER_VALIDATE_FLOAT);
  if ($montant !== null && ($montant === false || $montant < 0 || $montant >= 1e7)) throw new Refus(400, 'Montant incorrect');
  $ids = array_map('intval', array_filter((array)($o['fichiers'] ?? []), 'is_scalar'));
  $cat = in_array($o['categorie'] ?? '', CATEGORIES, true) ? $o['categorie'] : 'Autre';
  $v = [$objet, texte($o['magasin'] ?? '', 80), $date, $montant, $mois, finGarantie($date, $mois), $cat, texte($o['note'] ?? '', 1000)];
  $retires = [];
  $id = transaction(function () use ($v, $id, $ids, $prenom, &$retires) {
    global $db;
    if ($id) {
      if (!q('UPDATE tickets SET objet=?, magasin=?, date=?, montant=?, garantie_mois=?, fin=?, categorie=?, note=?, version=version+1 WHERE id=?', [...$v, $id])->rowCount()) throw new Refus(404, 'Ce ticket n\'existe plus');
      $retires = array_filter(q('SELECT * FROM fichiers WHERE ticket_id = ?', [$id])->fetchAll(), fn($f) => !in_array($f['id'], $ids, true));
      foreach ($retires as $f) q('DELETE FROM fichiers WHERE id = ?', [$f['id']]);
    } else { q('INSERT INTO tickets (objet,magasin,date,montant,garantie_mois,fin,categorie,note,auteur) VALUES (?,?,?,?,?,?,?,?,?)', [...$v, $prenom]); $id = (int)$db->lastInsertId(); }
    foreach ($ids as $f) q('UPDATE fichiers SET ticket_id = ? WHERE id = ? AND ticket_id IS NULL', [$id, $f]);
    return $id;
  });
  foreach ($retires as $f) @unlink(cheminFichier($f));
  regler('liste_a_copier', '1'); aCopier();
  return lireTicket($id);
}
function etatReglages(): array {
  $c = kdCfg();
  return ['kdrive_id' => $c['id'], 'kdrive_user' => $c['user'], 'kdrive_dossier' => $c['dossier'], 'kdrive_mdp_enregistre' => $c['pass'] !== '', 'actif' => kdActif(),
    'erreur' => param('kdrive_erreur') ?? '', 'en_attente' => q('SELECT COUNT(*) FROM tickets WHERE copie < version')->fetchColumn()];
}
function menage(): void {
  foreach (q('SELECT * FROM fichiers WHERE ticket_id IS NULL AND cree < ?', [time() - 7 * 86400])->fetchAll() as $f) { @unlink(cheminFichier($f)); q('DELETE FROM fichiers WHERE id = ?', [$f['id']]); }
  q('DELETE FROM sessions WHERE expire < ?', [time()]); q('DELETE FROM invitations WHERE expire < ?', [time()]);
}
function cookie(string $jeton, int $fin): void {
  $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
  setcookie('famille', $jeton, ['expires' => $fin, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => $https]);
}

function api(): mixed {
  global $db, $data;
  $chemin = is_string($_GET['r'] ?? null) ? $_GET['r'] : '';
  // Tout passe par GET ou POST : certains hébergements bloquent PUT et DELETE
  $m = $_SERVER['REQUEST_METHOD'] === 'GET' ? 'GET' : ($_SERVER['HTTP_X_METHODE'] ?? '');
  if ($m !== 'GET' && ($_SERVER['REQUEST_METHOD'] !== 'POST' || !in_array($m, ['POST', 'PUT', 'DELETE'], true))) throw new Refus(403, 'Demande refusée');
  $c = "$m $chemin";
  if ($c === 'POST entrer') {
    $o = corps(); $prenom = texte($o['prenom'] ?? '', 30);
    q('DELETE FROM essais WHERE quand < ?', [time() - 900]);
    // Code d'invitation (QR code) ou mot de passe de la famille
    $code = preg_replace('/[^a-z0-9]/', '', strtolower(texte($o['mdp'] ?? '', 200)));
    $inv = strlen($code) === 10 ? q('SELECT * FROM invitations WHERE code = ? AND expire > ?', [hash('sha256', $code), time()])->fetch() : false;
    if ($inv && $prenom === '') $prenom = $inv['prenom'];
    // Un bon lien passe toujours. Les erreurs sont comptées par connexion internet, pour ne pas bloquer toute la famille.
    $qui = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
    if (!$inv && (q('SELECT COUNT(*) FROM essais WHERE qui = ?', [$qui])->fetchColumn() >= 15 || q('SELECT COUNT(*) FROM essais')->fetchColumn() >= 100))
      throw new Refus(429, 'Trop d\'essais. Demandez un nouveau lien, ou réessayez dans 15 minutes');
    if (!$inv && !empty($o['invitation'])) { q('INSERT INTO essais VALUES (?, ?)', [time(), $qui]); throw new Refus(401, 'Ce lien n\'est plus valable. Demandez-en un nouveau'); }
    if ($prenom === '') throw new Refus(400, 'Indiquez votre prénom');
    if (!$inv && !verifier($o['mdp'] ?? null) && !verifier(texte($o['mdp'] ?? '', 200))) { q('INSERT INTO essais VALUES (?, ?)', [time(), $qui]); throw new Refus(401, 'Mot de passe incorrect'); }
    $jeton = bin2hex(random_bytes(32));
    q('INSERT INTO sessions VALUES (?, ?, ?)', [hash('sha256', $jeton), $prenom, time() + DUREE]);
    cookie($jeton, time() + DUREE); menage();
    return ['prenom' => $prenom, 'categories' => CATEGORIES, 'ia' => (param('ia_cle') ?? '') !== ''];
  }
  // Appelé chaque jour par le planificateur d'Infomaniak, avec une clé secrète
  if (preg_match('/^GET rappel\/([a-f0-9]{32})$/D', $c, $r)) {
    if (!hash_equals(param('rappel_cle') ?? '', $r[1])) throw new Refus(403, 'Clé incorrecte');
    return rappelDuJour();
  }
  $j = $_COOKIE['famille'] ?? '';
  $moi = is_string($j) && $j !== '' ? q('SELECT * FROM sessions WHERE jeton = ? AND expire > ?', [hash('sha256', $j), time()])->fetch() : false;
  if (!$moi) throw new Refus(401, 'Connexion nécessaire');

  if ($c === 'GET moi') return ['prenom' => $moi['prenom'], 'categories' => CATEGORIES, 'ia' => (param('ia_cle') ?? '') !== ''];
  if ($c === 'POST inviter') {
    $prenom = texte(corps()['prenom'] ?? '', 30); if ($prenom === '') throw new Refus(400, 'Choisissez un prénom');
    $code = ''; for ($i = 0; $i < 10; $i++) $code .= 'abcdefghjkmnpqrstuvwxyz23456789'[random_int(0, 30)];
    q('INSERT INTO invitations VALUES (?, ?, ?)', [hash('sha256', $code), $prenom, time() + 86400]);
    return ['code' => $code, 'prenom' => $prenom];
  }
  if ($c === 'POST sortir') { q('DELETE FROM sessions WHERE jeton = ?', [$moi['jeton']]); cookie('', 1); return (object)[]; }
  if ($c === 'GET tickets') {
    $v = []; foreach (q('SELECT ticket_id, MIN(id) AS id, type FROM fichiers WHERE ticket_id IS NOT NULL GROUP BY ticket_id')->fetchAll() as $f) $v[$f['ticket_id']] = $f;
    aCopier(false);
    return array_map(fn($t) => $t + ['vignette' => $v[$t['id']] ?? null], q('SELECT * FROM tickets ORDER BY date DESC, id DESC')->fetchAll());
  }
  if ($c === 'POST tickets') return enregistrer(corps(), null, $moi['prenom']);
  if (preg_match('/^(GET|PUT|DELETE) tickets\/(\d{1,15})$/D', $c, $r)) {
    $id = (int)$r[2];
    if ($r[1] === 'GET') return lireTicket($id);
    if ($r[1] === 'PUT') return enregistrer(corps(), $id, $moi['prenom']);
    $l = q('SELECT * FROM fichiers WHERE ticket_id = ?', [$id])->fetchAll();
    q('DELETE FROM tickets WHERE id = ?', [$id]);
    foreach ($l as $f) @unlink(cheminFichier($f));
    regler('liste_a_copier', '1'); aCopier();
    return (object)[];
  }
  if ($c === 'POST fichiers') {
    $b = (string)file_get_contents('php://input');
    if (strlen($b) > 20 * 1048576 || ($b === '' && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0)) throw new Refus(413, 'Fichier trop lourd (20 Mo au maximum)');
    $type = str_starts_with($b, "\xff\xd8\xff") ? 'image/jpeg' : (str_starts_with($b, "\x89PNG\r\n\x1a\n") ? 'image/png' : (str_starts_with($b, '%PDF-') ? 'application/pdf' : null));
    if (!$type) throw new Refus(415, 'Seules les photos (JPEG, PNG) et les PDF sont acceptés');
    q('INSERT INTO fichiers (type, cree) VALUES (?, ?)', [$type, time()]);
    $f = ['id' => (int)$db->lastInsertId(), 'type' => $type];
    if (@file_put_contents(cheminFichier($f), $b) !== strlen($b)) { @unlink(cheminFichier($f)); q('DELETE FROM fichiers WHERE id = ?', [$f['id']]); throw new Refus(507, 'Plus de place sur le serveur'); }
    return $f;
  }
  if (preg_match('/^GET fichiers\/(\d{1,15})$/D', $c, $r)) {
    $f = q('SELECT * FROM fichiers WHERE id = ?', [(int)$r[1]])->fetch();
    if (!$f || !is_file(cheminFichier($f))) throw new Refus(404, 'Fichier introuvable');
    header('Content-Type: ' . $f['type']); header('Content-Length: ' . filesize(cheminFichier($f)));
    header('Cache-Control: private, max-age=31536000, immutable'); header('X-Content-Type-Options: nosniff');
    readfile(cheminFichier($f));
    return null;
  }
  if ($c === 'GET reglages') { aCopier(false); return etatReglages(); }
  if ($c === 'PUT reglages') {
    $o = corps();
    regler('kdrive_id', preg_replace('/\D/', '', texte($o['kdrive_id'] ?? '', 20))); regler('kdrive_user', texte($o['kdrive_user'] ?? '', 120)); regler('kdrive_dossier', texte($o['kdrive_dossier'] ?? '', 200));
    if (texte($o['kdrive_pass'] ?? '', 200) !== '') regler('kdrive_pass', texte($o['kdrive_pass'], 200));
    try { $dossier = kdTester(); } catch (Exception $e) { regler('kdrive_erreur', $e->getMessage()); throw new Refus(400, $e->getMessage()); }
    regler('kdrive_erreur', ''); regler('liste_a_copier', '1'); aCopier();
    return etatReglages() + ['dossier' => $dossier];
  }
  if ($c === 'PUT mdp') {
    $o = corps(); $n = $o['nouveau'] ?? '';
    if (!verifier($o['ancien'] ?? null)) throw new Refus(400, 'Le mot de passe actuel est incorrect');
    if (!is_string($n) || mb_strlen($n) < 10 || strlen($n) > 70) throw new Refus(400, 'Choisissez entre 10 et 70 caractères');
    regler('mdp', password_hash($n, PASSWORD_DEFAULT));
    q('DELETE FROM sessions WHERE jeton <> ?', [$moi['jeton']]); q('DELETE FROM invitations');
    return (object)[];
  }
  foreach (['apiRepas', 'apiAgenda', 'apiPush', 'apiMaj', 'apiBudget', 'apiIa', 'apiCourses', 'apiRayons', 'apiPaniers'] as $f) if (($o = $f($c, $moi)) !== false) return $o;
  throw new Refus(404, 'Page introuvable');
}

$copieDemandee = false;
function aCopier(bool $maintenant = true): void { global $copieDemandee; if ($maintenant || time() - (int)param('kdrive_essai') > 600) $copieDemandee = true; }
try {
  foreach (['pdo_sqlite', 'curl', 'mbstring'] as $x) if (!extension_loaded($x)) throw new Refus(500, "Extension PHP manquante chez l'hébergeur : $x");
  foreach (['kdrive', 'repas', 'agenda', 'push', 'cle', 'maj', 'budget', 'ia', 'courses', 'rayons', 'paniers'] as $x) require __DIR__ . "/$x.php";
  $data = dossierDonnees();
  $db = new PDO("sqlite:$data/famille.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_TIMEOUT => 10]);
  $db->exec('PRAGMA foreign_keys = ON');
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 1) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 1) return;
    $db->exec("CREATE TABLE params (cle TEXT PRIMARY KEY, valeur TEXT);
      CREATE TABLE sessions (jeton TEXT PRIMARY KEY, prenom TEXT NOT NULL, expire INTEGER NOT NULL);
      CREATE TABLE invitations (code TEXT PRIMARY KEY, prenom TEXT NOT NULL, expire INTEGER NOT NULL);
      CREATE TABLE essais (quand INTEGER NOT NULL);
      CREATE TABLE tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, objet TEXT NOT NULL, magasin TEXT NOT NULL DEFAULT '', date TEXT NOT NULL,
        montant REAL, garantie_mois INTEGER NOT NULL DEFAULT 0, fin TEXT, categorie TEXT NOT NULL DEFAULT 'Autre', note TEXT NOT NULL DEFAULT '', auteur TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1, copie INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE fichiers (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE, type TEXT NOT NULL, cree INTEGER NOT NULL, distant TEXT);
      CREATE TABLE personnes (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL);
      CREATE TABLE presences (date TEXT, service TEXT, personne_id INTEGER REFERENCES personnes(id) ON DELETE CASCADE, PRIMARY KEY (date, service, personne_id));
      CREATE TABLE plats (date TEXT, service TEXT, plat TEXT NOT NULL, PRIMARY KEY (date, service));
      CREATE TABLE idees (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, categorie TEXT NOT NULL);
      CREATE TABLE envies (idee_id INTEGER REFERENCES idees(id) ON DELETE CASCADE, prenom TEXT, PRIMARY KEY (idee_id, prenom));
      CREATE TABLE agendas (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, adresse TEXT NOT NULL, contenu TEXT, quand INTEGER NOT NULL DEFAULT 0);");
    foreach (IDEES as $cat => $l) foreach ($l as $n) q('INSERT INTO idees (nom, categorie) VALUES (?, ?)', [$n, $cat]);
    $db->exec('PRAGMA user_version = 1');
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 2) transaction(function () use ($db) {
    $db->exec('CREATE TABLE IF NOT EXISTS abonnements (adresse TEXT PRIMARY KEY, cle TEXT NOT NULL, secret TEXT NOT NULL, jeton TEXT NOT NULL REFERENCES sessions(jeton) ON DELETE CASCADE, choix TEXT NOT NULL)');
    $db->exec('PRAGMA user_version = 2');
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 3) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 3) return;
    $db->exec("ALTER TABLE agendas ADD COLUMN essai INTEGER NOT NULL DEFAULT 0; ALTER TABLE agendas ADD COLUMN erreur TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 3");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 4) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 4) return;
    $db->exec("DELETE FROM essais; ALTER TABLE essais ADD COLUMN qui TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 4");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 5) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 5) return;
    $db->exec("UPDATE abonnements SET choix = CASE WHEN choix = '' THEN 'table' ELSE 'table,' || choix END; PRAGMA user_version = 5");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 6) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 6) return;
    $db->exec("ALTER TABLE presences ADD COLUMN etat TEXT NOT NULL DEFAULT 'oui';
      CREATE TABLE cles (id TEXT PRIMARY KEY, pem TEXT NOT NULL, quand INTEGER NOT NULL);
      CREATE TABLE defis (jeton TEXT PRIMARY KEY REFERENCES sessions(jeton) ON DELETE CASCADE, defi TEXT NOT NULL, quand INTEGER NOT NULL); PRAGMA user_version = 6");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 7) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 7) return;
    $db->exec("CREATE TABLE courses (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, pour TEXT NOT NULL DEFAULT '', fait INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE recettes (cle TEXT PRIMARY KEY, plat TEXT NOT NULL, personnes INTEGER NOT NULL, minutes INTEGER NOT NULL, ingredients TEXT NOT NULL, etapes TEXT NOT NULL, auteur TEXT NOT NULL); PRAGMA user_version = 7");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 8) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 8) return;
    $db->exec("ALTER TABLE courses ADD COLUMN parts TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 8");
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 9) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 9) return;
    $db->exec("CREATE TABLE articles (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE, fichier_id INTEGER REFERENCES fichiers(id) ON DELETE CASCADE, cle TEXT NOT NULL, nom TEXT NOT NULL, montant REAL NOT NULL);
      CREATE INDEX articles_ticket ON articles(ticket_id); CREATE INDEX articles_fichier ON articles(fichier_id); CREATE INDEX articles_cle ON articles(cle);
      CREATE TABLE rayons (cle TEXT PRIMARY KEY, rayon TEXT NOT NULL); ALTER TABLE fichiers ADD COLUMN lu INTEGER NOT NULL DEFAULT 0; PRAGMA user_version = 9");
  });
  // Version 22 : une panne de réseau pouvait marquer une photo comme lue sans son détail
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 10) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 10) return;
    $db->exec('UPDATE fichiers SET lu = 0 WHERE ticket_id IS NOT NULL AND ticket_id NOT IN (SELECT COALESCE(a.ticket_id, f.ticket_id) FROM articles a LEFT JOIN fichiers f ON f.id = a.fichier_id WHERE COALESCE(a.ticket_id, f.ticket_id) IS NOT NULL); PRAGMA user_version = 10');
  });
  if ((int)$db->query('PRAGMA user_version')->fetchColumn() < 11) transaction(function () use ($db) {
    if ((int)$db->query('PRAGMA user_version')->fetchColumn() >= 11) return;
    $db->exec('CREATE TABLE paniers (personne_id INTEGER PRIMARY KEY REFERENCES personnes(id) ON DELETE CASCADE, fait INTEGER NOT NULL DEFAULT 0); PRAGMA user_version = 11');
  });
  $o = api();
  if ($o !== null) repondre($o);
} catch (Refus $e) { repondre(['erreur' => $e->getMessage()], $e->statut); }
catch (Throwable $e) { error_log('Famille : ' . $e); repondre(['erreur' => 'Erreur du serveur'], 500); }

// Notifications et copie sur kDrive se font après la réponse, pour ne pas faire attendre
$copie = $copieDemandee && isset($db) && kdActif();
if ($copie || !empty($aPousser)) {
  ignore_user_abort(true); @set_time_limit(300);
  if (function_exists('fastcgi_finish_request')) fastcgi_finish_request(); else { while (ob_get_level()) ob_end_flush(); flush(); }
  try { if (!empty($aPousser)) pousserTout(); if ($copie) kdCopier(); } catch (Throwable $e) { error_log('Famille : ' . $e); }
}
