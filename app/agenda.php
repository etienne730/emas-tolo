<?php
// Agendas iCloud (lien du calendrier public) et Google (adresse secrète au format iCal), en lecture.
// L'adresse reste sur le serveur ; le téléphone reçoit seulement les rendez-vous, allégés, et les met en forme.
declare(strict_types=1);
function alleger(string $t): string {
  $t = preg_replace('/^(?:DESCRIPTION|ATTENDEE|ORGANIZER|X-ALT-DESC|ATTACH|CONFERENCE|X-GOOGLE-CONFERENCE|X-APPLE-[A-Z-]+)[;:].*(?:\n[ \t].*)*\n?/m', '', str_replace("\r\n", "\n", $t));
  $limite = date('Ymd', time() - 400 * 86400);
  return preg_replace_callback('/^BEGIN:VEVENT\n.*?^END:VEVENT\n?/ms', fn($m) => preg_match('/^(RRULE|RDATE|RECURRENCE-ID)/m', $m[0]) || !preg_match('/^DTSTART[^:]*:(\d{8})/m', $m[0], $d) || $d[1] >= $limite ? $m[0] : '', $t);
}
function sourceAgenda(string $u): ?string {
  if (preg_match('~^https://calendar\.google\.com/calendar/ical/[^\s?#]+/basic\.ics$~D', $u)) return 'google';
  if (preg_match('~^https://p\d{1,4}-[a-z]{1,20}\.icloud\.com(:443)?/(published|ca/subscribe)/\d/[A-Za-z0-9_-]+$~D', $u)) return 'icloud';
  return null;
}
function chargerAgenda(string $adresse, int $renvois = 2): string {
  $u = ($e = getenv('AGENDA_URL')) ? $e . parse_url($adresse, PHP_URL_PATH) : $adresse;   // AGENDA_URL : essais seulement
  $h = curl_init($u);
  curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 25, CURLOPT_ENCODING => '', CURLOPT_USERAGENT => 'Famille/2.0']);
  $t = curl_exec($h); $s = curl_getinfo($h, CURLINFO_RESPONSE_CODE); $suite = (string)curl_getinfo($h, CURLINFO_REDIRECT_URL);
  $chez = sourceAgenda($adresse) === 'icloud' ? 'iCloud' : 'Google';
  // iCloud peut renvoyer vers un autre de ses serveurs ; on ne suit que chez lui
  if ($s >= 300 && $s < 400 && $renvois > 0 && $chez === 'iCloud' && sourceAgenda($suite) === 'icloud') return chargerAgenda($suite, $renvois - 1);
  if ($t === false) throw new Exception("$chez ne répond pas");
  if ($s !== 200) throw new Exception($s === 404 || $s === 403 || $s === 410 ? "$chez refuse ce lien (code $s). Vérifiez que l'agenda est toujours partagé" : "$chez répond avec l'erreur $s");
  if (!str_starts_with($t, 'BEGIN:VCALENDAR')) throw new Exception('Cette adresse ne donne pas un agenda');
  return alleger($t);
}
function agendasPublics(): array { return q('SELECT id, nom FROM agendas ORDER BY id')->fetchAll(); }
function apiAgenda(string $c, array $moi): mixed {
  if ($c === 'GET agendas') return agendasPublics();
  if ($c === 'GET evenements') {
    $out = [];
    foreach (q('SELECT * FROM agendas ORDER BY id')->fetchAll() as $a) {
      // Un essai toutes les 15 minutes au plus, même après un refus, pour ne pas se faire bloquer
      if (time() - max($a['quand'], $a['essai']) > 900) {
        q('UPDATE agendas SET essai = ? WHERE id = ?', [time(), $a['id']]);
        try {
          $a['contenu'] = chargerAgenda($a['adresse']); $a['quand'] = time(); $a['erreur'] = '';
          q('UPDATE agendas SET contenu = ?, quand = ?, erreur = ? WHERE id = ?', [$a['contenu'], $a['quand'], '', $a['id']]);
        } catch (Exception $e) { $a['erreur'] = $e->getMessage(); q('UPDATE agendas SET erreur = ? WHERE id = ?', [$a['erreur'], $a['id']]); error_log('Famille : agenda : ' . $a['erreur']); }
      }
      $out[] = ['nom' => $a['nom'], 'source' => sourceAgenda($a['adresse']), 'contenu' => $a['contenu'] ?? '', 'quand' => $a['quand'], 'erreur' => $a['erreur']];
    }
    return $out;
  }
  if ($c === 'POST agendas') {
    $o = corps(); $nom = texte($o['nom'] ?? '', 40); $adresse = preg_replace('~^webcals?://~i', 'https://', texte($o['adresse'] ?? '', 600));
    if ($nom === '') throw new Refus(400, 'Donnez un nom à cet agenda');
    if (!sourceAgenda($adresse)) throw new Refus(400, 'Ce lien n\'est pas reconnu. Collez le lien du calendrier public iCloud (il commence par webcal://) ou l\'adresse secrète iCal de Google');
    if (q('SELECT COUNT(*) FROM agendas')->fetchColumn() >= 12) throw new Refus(400, '12 agendas au maximum');
    try { $t = chargerAgenda($adresse); } catch (Exception $e) { throw new Refus(400, $e->getMessage()); }
    q('INSERT INTO agendas (nom, adresse, contenu, quand) VALUES (?, ?, ?, ?)', [$nom, $adresse, $t, time()]);
    return agendasPublics();
  }
  if (preg_match('/^DELETE agendas\/(\d{1,15})$/D', $c, $r)) { q('DELETE FROM agendas WHERE id = ?', [(int)$r[1]]); return agendasPublics(); }
  return false;
}
