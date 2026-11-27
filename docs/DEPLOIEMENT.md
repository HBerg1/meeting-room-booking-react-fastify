# DEPLOIEMENT – mettre meeting-room-booking-react-fastify en production

> **Hors périmètre actuel.** L'application n'est utilisée qu'en local (décision du 26/11/2026) : ce guide est conservé pour le jour où elle serait mise en ligne, mais **aucune action n'est requise** pour l'usage local (voir le README pour le lancement).

> **Statut** : ce guide décrit la préparation du déploiement. **Rien n'a été déployé sur un vrai serveur.** Ce qui a été vérifié (build compilé, `NODE_ENV=production`) est marqué ✔. La section « Vérifications effectuées » en fin de document dit précisément ce qui l'a été, comment, et ce qui reste à valider sur un serveur de test.

## Topologie attendue

```
Navigateur ──HTTPS──▶ Proxy inverse (Caddy / nginx)
                         ├─ /api/*  ──▶ API Node (127.0.0.1:3000) ──▶ PostgreSQL
                         └─ le reste ──▶ fichiers statiques web/dist (index.html en repli)
```

Le web et l'API doivent partager **la même origine** (même domaine) : le cookie de session est `SameSite=Lax` et le client appelle `/api` en chemin relatif. Il n'y a pas de CORS.

## Variables d'environnement de l'API

| Variable                       | Production            | Rôle                                                                                                   |
| ------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                     | `production`          | Cookie de session `Secure` ; refuse le seed (il efface les données)                                    |
| `DATABASE_URL`                 | obligatoire           | Connexion PostgreSQL (utilisateur applicatif, pas superutilisateur)                                    |
| `JWT_SECRET`                   | obligatoire           | Aléatoire, ≥ 32 caractères (`openssl rand -base64 48`). Refusé s'il est absent, court ou d'exemple     |
| `API_PORT` / `API_HOST`        | `3000` / `127.0.0.1`  | Écoute locale uniquement : seul le proxy est exposé                                                    |
| `TRUST_PROXY`                  | `1` derrière un proxy | Sinon toutes les requêtes semblent venir de l'adresse du proxy et la limite par IP les bloque ensemble |
| `LOGIN_RATE_LIMIT_MAX`         | `10`                  | Tentatives de connexion par minute et par adresse IP                                                   |
| `LOGIN_ACCOUNT_RATE_LIMIT_MAX` | `10`                  | Tentatives par quart d'heure et par compte, toutes adresses confondues                                 |

`TRUST_PROXY` : `false` (défaut, `X-Forwarded-For` ignoré), `true`, un nombre de proxys de confiance, ou une liste d'adresses/CIDR séparées par des virgules. ✔ Sans `TRUST_PROXY`, un client ne peut pas usurper une adresse avec un en-tête ; avec `TRUST_PROXY`, la limite s'applique à l'adresse transmise par le proxy (tests automatisés).

## Procédure

```bash
npm ci
npm run build                                   # api/dist et web/dist
export DATABASE_URL=postgres://… JWT_SECRET=…   # ou EnvironmentFile (voir plus bas)
node api/dist/scripts/create-db.js              # crée la base si besoin (droit CREATE DATABASE)
node api/dist/scripts/migrate.js                # applique les migrations
printf '%s' "$MOT_DE_PASSE" | node api/dist/scripts/create-user.js \
  --email admin@exemple.fr --name "Prénom Nom" --role admin   # premier administrateur
NODE_ENV=production TRUST_PROXY=1 node api/dist/server.js
```

✔ Vérifié de bout en bout : migrations, création du compte (mot de passe lu sur l'entrée standard, haché en argon2id, jamais passé en argument), refus d'un mot de passe < 12 caractères (code 2) ou d'un email déjà pris (code 1), démarrage en production, connexion qui pose un cookie `HttpOnly; Secure; SameSite=Lax`.

Les comptes se gèrent avec `create-user` : il n'y a pas d'inscription en ligne (voir `docs/SPEC.md`). Le seed et les tests E2E ne doivent **jamais** viser la base de production : le seed refuse `NODE_ENV=production` ✔, et l'E2E travaille sur une base `<nom>_e2e` distincte.

## Proxy inverse (exemples vérifiés en local, voir la fin du document)

**Caddy** (HTTPS automatique) :

```caddyfile
booking.exemple.fr {
	encode gzip
	handle /api/* {
		reverse_proxy 127.0.0.1:3000
	}
	handle {
		root * /srv/meeting-room-booking/web/dist
		try_files {path} /index.html
		file_server
	}
	header Strict-Transport-Security "max-age=31536000"
}
```

**nginx** (le certificat TLS est à fournir, par exemple avec certbot) :

```nginx
server {
    listen 443 ssl;
    server_name booking.exemple.fr;
    add_header Strict-Transport-Security "max-age=31536000" always;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Host $host;
    }
    location / {
        root /srv/meeting-room-booking/web/dist;
        try_files $uri /index.html;
    }
}
```

Avec `TRUST_PROXY=1`, Fastify ne fait confiance qu'au dernier saut : un `X-Forwarded-For` fourni par le client est ignoré au profit de l'adresse réelle ajoutée par le proxy.

## Service systemd (syntaxe vérifiée, service non démarré)

```ini
[Unit]
Description=meeting-room-booking-react-fastify API
After=network.target postgresql.service

[Service]
User=booking
WorkingDirectory=/srv/meeting-room-booking
# Fichier en chmod 600, propriétaire root ; contient NODE_ENV, DATABASE_URL, JWT_SECRET, TRUST_PROXY.
# (systemd n'accepte pas de commentaire en fin de ligne : il serait lu comme faisant partie du chemin.)
EnvironmentFile=/etc/meeting-room-booking/env
ExecStart=/usr/bin/node api/dist/server.js
Restart=on-failure
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

## Liste de contrôle avant mise en ligne

- [ ] HTTPS actif de bout en bout. **Sans HTTPS, le cookie `Secure` n'est jamais renvoyé** : la connexion semble réussir mais la session est perdue à la requête suivante.
- [ ] `JWT_SECRET` unique à cet environnement. Le changer déconnecte tout le monde (les sessions ne sont pas révocables individuellement avant leur expiration de 8 h).
- [ ] Utilisateur PostgreSQL applicatif limité à sa base, sauvegardes régulières testées (`pg_dump`).
- [ ] L'API n'écoute que `127.0.0.1` ; seul le proxy est exposé.
- [ ] `npm audit --omit=dev` sans alerte (fait en CI). Les alertes d'outils de développement sont suivies dans `ISSUES.md` (I-14).
- [ ] Les compteurs de limitation de débit sont **en mémoire** : une seule instance de l'API, et ils repartent à zéro au redémarrage (I-22). Pour plusieurs instances, ajouter un stockage partagé (Redis).

## Hors périmètre (non fait)

Dockerfile / image, déploiement automatisé (CD), supervision et alertes, sauvegardes automatisées, journalisation centralisée.

## Vérifications effectuées (26/11/2026)

**Méthode** : l'API compilée (`node api/dist/server.js`, `NODE_ENV=production`, `TRUST_PROXY=1`) sur une base jetable avec un compte créé par `create-user`, derrière nginx puis Caddy lancés en conteneurs Docker (`nginx:alpine`, `caddy:alpine`, réseau `host`) avec le **texte exact** des exemples ci-dessus (seuls le port, le nom de domaine `localhost` et un certificat auto-signé ont changé). Tests faits avec `curl` et avec un vrai Chromium (Playwright).

| Vérification                                                                                                                                           | nginx | Caddy     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- | --------- |
| Page d'accueil, lien profond (`/rooms/1`), ressource statique avec le bon type                                                                         | ✔     | ✔         |
| `/api/*` transmis à l'API ; une route d'API inconnue renvoie le JSON 404, pas `index.html`                                                             | ✔     | ✔         |
| En-tête HSTS sur les pages et sur l'API                                                                                                                | ✔     | ✔         |
| Connexion en HTTPS : cookie `HttpOnly; Secure; SameSite=Lax`, session rejouée en HTTPS                                                                 | ✔     | ✔         |
| Même cookie rejoué en HTTP, sans TLS : **non renvoyé** (401), donc HTTPS est indispensable                                                             | ✔     | ✔         |
| Usurpation de `X-Forwarded-For` : la limite par IP s'applique à l'adresse réelle (9 réponses 401 puis 429)                                             | ✔     | ✔         |
| Parcours complet dans Chromium : connexion, rechargement (session conservée), page d'administration en lien profond, création d'une salle, déconnexion | ✔     | non testé |

- `TRUST_PROXY` avec deux clients réels distincts derrière nginx (127.0.0.1 et 127.0.0.2) : avec `TRUST_PROXY=1`, le client B n'est pas bloqué quand A l'est ; sans la variable, B est bloqué aussi (il partage l'adresse du proxy). ✔
- Caddy : `caddy validate` accepte le fichier ; `caddy fmt` a demandé des tabulations (corrigé dans l'exemple).
- systemd : `systemd-analyze verify` accepte l'unité (et signale bien une clé inconnue sur un fichier de contrôle). Cet outil **ne détecte pas** un commentaire en fin de ligne dans `EnvironmentFile=` : l'erreur a été corrigée d'après la documentation de systemd, sans reproduction.

**Reste non vérifié** (nécessite un serveur de test) : certificat réel (Let's Encrypt, DNS public), démarrage effectif de l'unité systemd (utilisateur `booking`, droits sur `/srv/meeting-room-booking` et `/etc/meeting-room-booking/env`), pare-feu, comportement derrière un fournisseur ou un répartiteur de charge, parcours Chromium derrière Caddy, sauvegardes.
