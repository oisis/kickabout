# Konta i administracja

[English version](../accounts.md)

Gracze logują się przez Google albo GitHub (OAuth 2.0). Na `/account.html` mogą zmienić nazwę, połączyć i odłączyć metody logowania, zobaczyć swoje urządzenia, wylogować pozostałe i usunąć konto.

Sesja to losowy token w ciasteczku `HttpOnly; SameSite=Lax`, ważny 30 dni. W bazie jest tylko jego skrót SHA-256.

## Ustawienia API

API czyta te zmienne środowiskowe:

| Zmienna | Znaczenie |
|---|---|
| `PUBLIC_URL` | publiczny adres strony, np. `https://kickabout.example.com`; z niego powstają adresy zwrotne OAuth, a przy HTTPS ciasteczka są `Secure` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | klient OAuth typu Web z [Google Cloud Console](https://console.cloud.google.com/apis/credentials) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | aplikacja OAuth z [ustawień deweloperskich GitHuba](https://github.com/settings/developers) |
| `API_URL`, `COOKIE_DOMAIN` | gdy API ma własną subdomenę: jego adres (`https://api.example.com`) i domena ciasteczek wspólna ze stroną (`example.com`) |
| `ADMIN_EMAILS` | adresy e-mail administratorów, po przecinku |
| `DEV_LOGIN=1` | logowanie samą nazwą, do testów; nigdy nie włączaj na produkcji |
| `DB_PATH` | plik SQLite (w obrazie `/data/kickabout.db`) |
| `PORT` | port API, domyślnie 8787 |
| `METRICS_TOKEN` | token wymagany przez `/metrics`, zob. [Metryki](metrics.md) |
| `STUN_URLS`, `TURN_URLS`, `TURN_SECRET` | serwery czatu głosowego, zob. [Wdrożenie](deployment.md#przekaźnik-czatu-głosowego) |

U dostawców zarejestruj te adresy zwrotne:

| Adres API | Adres zwrotny |
|---|---|
| za stroną (domyślnie) | `<PUBLIC_URL>/api/auth/google/callback`, `<PUBLIC_URL>/api/auth/github/callback` |
| własna subdomena | `<API_URL>/auth/google/callback`, `<API_URL>/auth/github/callback` |

Dostawcy bez danych logowania strona nie pokazuje.

## Panel administratora

Osoby z adresem e-mail w `ADMIN_EMAILS` (w Helmie `api.adminEmails`) widzą w nagłówku strony odnośnik Admin. Otwiera on `/admin.html`, gdzie są:

- osoby online (grające, czekające i kibicujące) oraz liczba meczów, kont, klubów i blokad
- lista kont z wyszukiwarką: adresy e-mail, metody logowania, klub, monety, data założenia i ostatniego logowania
- wszystkie adresy e-mail z przyciskiem, który je kopiuje

Administrator może:

- dodać użytkownika z nazwą i adresem e-mail; konto przejmuje pierwsza osoba, która zaloguje się tym adresem
- zablokować i odblokować konto; blokada od razu wylogowuje ze strony i aplikacji i nie pozwala zalogować się innym dostawcą z tym samym adresem
- usunąć konto, a jego klub wraca wtedy do komputera

Administrator nie może zablokować ani usunąć własnego konta.

Licznik „N online” w nagłówku strony pochodzi z publicznego `GET /api/online`.
