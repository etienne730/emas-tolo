# Ema's Tolo

Application de la famille : repas, agenda, tickets de caisse et notifications. PHP 8.2 ou plus récent, SQLite, sans dépendance à installer.

Ce dépôt est public : n'y mettre aucune donnée, aucun mot de passe, aucun nom de la famille.

## Publier une nouvelle version

1. Modifier les fichiers dans `app/`.
2. Augmenter `VERSION` dans `app/maj.php`.
3. Lancer `php outils/fabriquer.php "Ce qui change"` : cela réécrit `maj.json`.
4. Essayer, puis envoyer sur la branche `main`. Le bouton « Mettre à jour » (Réglages) proposera la version.

`maj.json` est ce que les sites installent : ne jamais l'envoyer sans l'avoir essayé. Il vérifie les fichiers avant d'écrire et remet l'ancienne version si l'écriture échoue.

`installer.php` sert à la première installation, ou à remettre à zéro le mot de passe des mises à jour. Il n'est pas publié, car il peut contenir `app/depart.php`, l'empreinte du mot de passe de départ.

Les données (base et photos) sont dans `famille-donnees/`, à côté du dossier du site. Les changements de base passent par `PRAGMA user_version` dans `app/api.php`.
