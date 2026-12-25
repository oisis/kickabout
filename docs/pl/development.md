# Rozwój projektu

[English version](../development.md)

Potrzebujesz Node.js 26. Aplikacja na Androida wymaga też Android SDK i JDK 21, a całość ze stroną i API także Dockera.

| Polecenie | Co robi |
|---|---|
| `npm run dev` | sama gra pod http://localhost:5173, dostępna też z innych urządzeń w sieci |
| `npm test` | wszystkie testy: symulacja, rozgrywki, kariera, tłumaczenia, serwer, konta, kluby, service worker |
| `npm run typecheck` | sprawdza typy gry, serwera, testów i skryptów |
| `npm run build` | buduje grę do `dist/` |
| `DEV_LOGIN=1 scripts/start-server.sh` | API na porcie 8787 bez Dockera, z logowaniem samą nazwą |
| `docker compose up --build` | strona, gra i API pod http://localhost:8080 |

Obraz strony kopiuje katalog `apk/`, więc przed budowaniem obrazu utwórz go (`mkdir -p apk`) albo zbuduj aplikację na Androida.

## Tłumaczenia

Teksty w kodzie są po polsku. Sześć pozostałych języków jest w `src/lang.ts`, a `test/i18n.test.ts` nie przechodzi, gdy brakuje tłumaczenia.

## Aplikacja na Androida

```sh
ANDROID_HOME=~/Android/Sdk npm run apk   # tworzy apk/kickabout.apk
```

Identyfikator aplikacji to `com.kickabout.game`. Starsza `pl.kopanka.game` to osobna aplikacja i trzeba ją odinstalować ręcznie.

Gdy budujesz aplikację dla własnego serwera, ustaw:

| Zmienna | Przykład |
|---|---|
| `VITE_SERVER` | `wss://kickabout.example.com/ws` |
| `VITE_SITE` | `https://kickabout.example.com/` |
| `VITE_API` | `https://api.example.com`, tylko gdy API ma własną subdomenę |

### Podpis

Wersje release są podpisane kluczem `android/release.jks`. Hasło jest w `android/keystore.properties`. Obu plików nie ma w gicie. Zrób kopię zapasową klucza: Android odrzuca aktualizację podpisaną innym.

Bez klucza powstaje APK w wersji debug.

## Testy na emulatorach

Oba skrypty sterują dwoma emulatorami Androida z zainstalowanym APK debug.

`scripts/e2e-human.ts` przechodzi całą sesję przez interfejs: opcje, edytory, mecz towarzyski, ligę, pokój online, szybką grę i najlepsze momenty. `PHASES` wybiera zakres: `basic` to gra, a `club` to klub online, który wymaga kodów ze strony (`CODE_A`, `CODE_B`).

```sh
PHASES=basic SERVER=10.0.2.2:8787 node scripts/e2e-human.ts
```

`scripts/e2e-android.ts` rozgrywa kilka meczów online i sprawdza, czy oba urządzenia pozostają zgodne.

## Wersje i wydania

Wersja pochodzi z `package.json`, zgodnie z wersjonowaniem semantycznym. Biorą ją stamtąd aplikacja na Androida, chart Helm, API i menu gry. `versionCode` w Androidzie to major × 10000 + minor × 100 + patch.

```sh
npm version minor        # albo patch / major: zmienia package.json i Chart.yaml, robi commit i tag
git push --follow-tags
```

Przycisk pobierania na stronie prowadzi do najnowszego wydania na GitHubie, więc nowi gracze na Androidzie dostają je od razu po publikacji. Gdy wydanie zmienia `SIM_VERSION`, zaraz po nim wdróż serwer. Aplikacja i serwer z różnymi wersjami symulacji nie zagrają ze sobą.

## CI

`.github/workflows/release.yml` działa przy każdym pull requeście, przy pushu na `main` i przy tagach wersji:

| Zdarzenie | Wynik |
|---|---|
| pull request | sprawdzenie typów, testy, próbny start obrazu API, budowa APK |
| push na `main` | to samo oraz obrazy z tagiem wersji i `latest` (amd64 i arm64) |
| tag `v1.2.3` | obrazy `1.2.3`, `1.2` i `1` oraz wydanie na GitHubie z `kickabout.apk` |

Tag musi zgadzać się z wersją w `package.json`. Podnieś wersję przed pushem na `main`, bo inaczej nadpiszesz obrazy bieżącej wersji.

Ustawienia repozytorium:

| Nazwa | Rodzaj | Znaczenie |
|---|---|---|
| `PUBLIC_URL` | zmienna | serwer, z którym łączy się aplikacja |
| `ANDROID_KEYSTORE_BASE64` | sekret | wynik `base64 -w0 android/release.jks` |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | sekrety | wartości z `android/keystore.properties` |

Bez sekretów podpisu build kończy się błędem. Wyjątkiem są pull requesty, które dostają APK debug.

APK z wydań do 2.5.2 włącznie były podpisane tymczasowymi kluczami. Gracze muszą je raz odinstalować, zanim zainstalują nowszą wersję, a to usuwa zapisy gry z urządzenia. Klub online zostaje na serwerze.
