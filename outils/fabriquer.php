<?php
// Fabrique maj.json (lu par le bouton « Mettre à jour ») et installer.php (première installation, non publié).
// Usage : php outils/fabriquer.php "Nouveautés, en une ou deux phrases"   Augmenter d'abord VERSION dans app/maj.php.
$racine = dirname(__DIR__); $d = "$racine/app"; $f = [];
foreach (scandir($d) as $n) if (is_file("$d/$n")) $f[$n] = base64_encode(gzdeflate(file_get_contents("$d/$n"), 9));
preg_match('/^const VERSION = (\d+);/m', file_get_contents("$d/maj.php"), $v);
$public = $f; unset($public['depart.php']);   // empreinte de mot de passe : jamais publiée
file_put_contents("$racine/maj.json", json_encode(['version' => (int)$v[1], 'nouveautes' => $argv[1] ?? '', 'fichiers' => $public], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n");
$p="<?php\n// Installe ou met a jour l'application Famille, puis se supprime. Les donnees ne sont jamais touchees.\nheader('Content-Type: text/html; charset=utf-8');\n\$f = ".var_export($f,true).";\n".<<<'X'
$err = [];
foreach (['pdo_sqlite', 'curl', 'mbstring'] as $x) if (!extension_loaded($x)) $err[] = "Extension PHP manquante : $x";
if (PHP_VERSION_ID < 80200) $err[] = 'PHP 8.2 ou plus récent est nécessaire (ici ' . PHP_VERSION . ')';
if (!$err) foreach ($f as $n => $c) {
  $b = gzinflate(base64_decode($c));
  if ($n === '.htaccess' || $n === '.user.ini') {   // on garde les réglages de l'hébergeur et on remplace seulement notre bloc
    $m = $n === '.htaccess' ? '#' : ';'; $debut = "$m DEBUT FAMILLE"; $fin = "$m FIN FAMILLE";
    $avant = is_file(__DIR__ . "/$n") ? file_get_contents(__DIR__ . "/$n") : '';
    if ($avant === false) { $err[] = "Impossible de lire $n"; continue; }
    $avant = rtrim(preg_replace('/^' . preg_quote($debut, '/') . '$.*?^' . preg_quote($fin, '/') . '$\n?/ms', '', $avant));
    $b = ($avant === '' ? '' : "$avant\n\n") . "$debut\n" . rtrim($b) . "\n$fin\n";
  }
  if (@file_put_contents(__DIR__ . "/.$n.neuf", $b) !== strlen($b) || !@rename(__DIR__ . "/.$n.neuf", __DIR__ . "/$n")) $err[] = "Impossible d'écrire $n";
}
if (!$err) { foreach (['index.php', 'index.htm'] as $n) if (is_file(__DIR__ . "/$n")) @rename(__DIR__ . "/$n", __DIR__ . "/ancien-$n.txt"); file_put_contents(__DIR__ . '/.maj-libre', ''); @unlink(__FILE__); }
echo '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Installation</title><body style="font:19px/1.5 system-ui;max-width:34em;margin:2em auto;padding:0 1em">';
echo $err ? '<h1>Installation arrêtée</h1><p>' . implode('<br>', array_map('htmlspecialchars', $err)) . '</p>' : '<h1>Ema’s Tolo est installée</h1><p><a href="./">Ouvrir l\'application</a></p>';
X;
file_put_contents("$racine/installer.php",$p);
