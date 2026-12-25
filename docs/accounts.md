# Accounts and administration

[Polska wersja](pl/accounts.md)

Players sign in with Google or GitHub (OAuth 2.0). On `/account.html` they can change their name, link and unlink sign-in methods, see their devices, sign other devices out and delete the account.

A session is a random token in an `HttpOnly; SameSite=Lax` cookie, valid for 30 days. The database stores only its SHA-256 hash.

## API settings

The API reads these environment variables:

| Variable | Meaning |
|---|---|
| `PUBLIC_URL` | public address of the website, for example `https://kickabout.example.com`; used for the OAuth callback URLs, and HTTPS makes the cookies `Secure` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth client of the Web type from the [Google Cloud Console](https://console.cloud.google.com/apis/credentials) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | OAuth app from the [GitHub developer settings](https://github.com/settings/developers) |
| `API_URL`, `COOKIE_DOMAIN` | for an API on its own subdomain: its address (`https://api.example.com`) and the cookie domain it shares with the website (`example.com`) |
| `ADMIN_EMAILS` | administrators' e-mail addresses, separated by commas |
| `DEV_LOGIN=1` | sign-in with a name only, for testing; never use it in production |
| `DB_PATH` | SQLite file (`/data/kickabout.db` in the image) |
| `PORT` | port of the API, 8787 by default |
| `METRICS_TOKEN` | token required by `/metrics`, see [Metrics](metrics.md) |
| `STUN_URLS`, `TURN_URLS`, `TURN_SECRET` | servers for voice chat, see [Deployment](deployment.md#voice-chat-relay) |

Register these callback URLs with the providers:

| API address | Callback URL |
|---|---|
| behind the website (default) | `<PUBLIC_URL>/api/auth/google/callback`, `<PUBLIC_URL>/api/auth/github/callback` |
| own subdomain | `<API_URL>/auth/google/callback`, `<API_URL>/auth/github/callback` |

The website hides a provider that has no credentials.

## Admin panel

People whose e-mail address is in `ADMIN_EMAILS` (`api.adminEmails` in Helm) see an Admin link in the website's header. It opens `/admin.html`, which shows:

- who is online (playing, waiting or watching) and the number of matches, accounts, clubs and blocked accounts
- a searchable list of accounts with e-mail addresses, sign-in methods, club, coins, and the dates of creation and last sign-in
- all e-mail addresses, with a button that copies them

An administrator can:

- add a user by name and e-mail address; the first person to sign in with that address takes over the account
- block and unblock an account; blocking signs it out of the website and the app at once, and the person cannot sign in through another provider with the same address
- delete an account, which returns its club to the computer

Administrators cannot block or delete their own account.

The "N online" counter in the website's header comes from the public `GET /api/online`.
