# Kickabout

[English version](../../README.md)

Zręcznościowa piłka nożna z widokiem z góry, 11 na 11, na Androida i w przeglądarce. Do gry należy strona www, konta graczy, kluby online i mecze online.

[Zagraj w przeglądarce](https://kickabout.oisis.pl/play/) albo [pobierz aplikację na Androida](https://github.com/oisis/kickabout/releases/latest) (Android 7.0 lub nowszy).

<p>
<a href="../screenshots/android-1-menu.png"><img src="../screenshots/thumbs/android-1-menu.png" alt="Menu główne na telefonie"></a>
<a href="../screenshots/android-2-match.png"><img src="../screenshots/thumbs/android-2-match.png" alt="Mecz na telefonie"></a>
<a href="../screenshots/android-3-club.png"><img src="../screenshots/thumbs/android-3-club.png" alt="Klub online"></a>
<a href="../screenshots/android-4-market.png"><img src="../screenshots/thumbs/android-4-market.png" alt="Rynek transferowy"></a>
<a href="../screenshots/android-5-club-match.png"><img src="../screenshots/thumbs/android-5-club-match.png" alt="Mecz klubowy"></a>
<a href="../screenshots/www-3-game-club.png"><img src="../screenshots/thumbs/www-3-game-club.png" alt="Klub online w przeglądarce"></a>
<a href="../screenshots/www-4-game-kits.png"><img src="../screenshots/thumbs/www-4-game-kits.png" alt="Zakup strojów w przeglądarce"></a>
</p>
<p>
<a href="../screenshots/android-6-landscape.png"><img src="../screenshots/thumbs/android-6-landscape.png" alt="Mecz w poziomie"></a>
<a href="../screenshots/www-1-home.png"><img src="../screenshots/thumbs/www-1-home.png" alt="Strona główna"></a>
<a href="../screenshots/www-2-account.png"><img src="../screenshots/thumbs/www-2-account.png" alt="Strona konta"></a>
</p>

## Co jest w grze

- Mecze towarzyskie z komputerem, ze znajomym na jednym urządzeniu i z rywalem online
- Spalone, faule i kartki, zmiany, dogrywka i rzuty karne
- Ligi, puchary i turnieje, gotowe albo własne, oraz kariera na 20 sezonów
- Klub online z rynkiem transferowym, nagrodami i sponsorami
- 384 fikcyjne kluby z 8 krajów i 40 reprezentacji
- Edytory drużyn i taktyki, powtórki goli i strefa kibica z meczami na żywo
- Sterowanie dotykiem, klawiaturą i padem, w pionie i w poziomie
- Siedem języków: polski, angielski, francuski, niemiecki, włoski, hiszpański i niderlandzki

## Szybki start

Potrzebujesz Node.js 26. Tak uruchomisz samą grę, bez kont i gry online:

```sh
npm install
npm run dev      # http://localhost:5173
npm test
```

Strona, gra i API razem wymagają Dockera:

```sh
mkdir -p apk     # obraz strony kopiuje ten katalog, nawet pusty
docker compose up --build
```

Strona działa wtedy pod adresem http://localhost:8080, a gra pod http://localhost:8080/play/.

## Dokumentacja

| Dokument | Zawartość |
|---|---|
| [Przewodnik po grze](game.md) | sterowanie, zasady meczu, tryby, drużyny, kariera |
| [Gra online](online.md) | pokoje, strefa kibica, czat głosowy |
| [Klub online](club.md) | monety, ceny, transfery, nagrody |
| [Konta i administracja](accounts.md) | konfiguracja logowania, zmienne środowiskowe, panel administratora |
| [Architektura](architecture.md) | usługi, pliki źródłowe, zgodność meczów online |
| [Rozwój projektu](development.md) | budowanie, testy, aplikacja na Androida, wydania, CI |
| [Wdrożenie](deployment.md) | Docker Compose, Helm, lokalny K3s |
| [Metryki](metrics.md) | metryki Prometheusa i przykładowe zapytania |

Autorzy dźwięków są wymienieni w [public/audio/CREDITS.md](../../public/audio/CREDITS.md).

## Licencja

MIT, zob. [LICENSE](../../LICENSE).
