# Architektura

[English version](../architecture.md)

Kickabout to dwie usługi, każda z własnym obrazem Dockera:

| Usługa | Źródła | Obraz | Co robi |
|---|---|---|---|
| API | `server/` | `ghcr.io/oisis/kickabout-api` | konta i kluby (`/api/...`, SQLite w `/data`), mecze online (WebSocket) |
| Strona | `web/` i gra z `src/` | `ghcr.io/oisis/kickabout-web` | nginx ze stroną główną, stronami konta i grą pod `/play/`; przekazuje `/api/` i `/ws` do API (`API_UPSTREAM`) |

## Symulacja

Cała logika meczu jest w `src/sim.ts`. Stan zawiera wyłącznie liczby całkowite, krok trwa 1/60 s, a generator losowy ma ziarno. `step(state, [wejście0, wejście1])` to jedyna funkcja zmieniająca stan, więc te same wejścia dają ten sam mecz na każdym urządzeniu.

Opierają się na tym trzy rzeczy:

- Online przez sieć idą tylko wejścia graczy. Co 2 s porównywane są sumy kontrolne stanu z obu urządzeń, a przy różnicy serwer kończy mecz.
- Serwer symuluje mecze online z tych samych wejść, dla strefy kibica i nagród.
- Najlepsze momenty i płatne mecze z komputerem są zapisane jako wejścia i odtwarzane.

Zmiana symulacji musi więc zachować determinizm, a gdy zmienia przebieg meczu, wymaga nowego `SIM_VERSION`. Od wersji 3.0.0 to numer 5. Serwer odmawia klientom z innym numerem, a najlepszych momentów nagranych z innym numerem nie da się odtworzyć.

## Pliki źródłowe

| Pliki | Zawartość |
|---|---|
| `src/sim.ts` | symulacja meczu |
| `src/ai.ts` | gracz komputerowy; zwraca takie samo słowo wejścia jak człowiek, razem ze zmianami |
| `src/match.ts` | prowadzi mecz lokalnie albo online, nagrywa wejścia, odtwarza dźwięki |
| `src/render.ts` | rysuje mecz na canvas: boisko, trybuny, zawodników, wynik i przyciski dotykowe; czyta stan i nigdy go nie zmienia |
| `src/art.ts` | ikony SVG, logo i koszulki używane w menu |
| `public/fonts/` | font Saira, zapisany lokalnie, żeby działał bez połączenia |
| `src/input.ts` | dotyk, klawiatura i pad |
| `src/competition.ts`, `src/career.ts` | zasady rozgrywek i kariery |
| `src/economy.ts` | ceny i nagrody klubów, wspólne z serwerem |
| `src/screens.ts`, `src/compScreens.ts`, `src/careerScreens.ts`, `src/clubScreens.ts`, `src/editors.ts` | menu w HTML |
| `src/net.ts`, `src/api.ts`, `src/voice.ts` | mecze online, konta, czat głosowy |
| `src/lang.ts` | tłumaczenia |
| `server/server.ts` | wejście HTTP i WebSocket, kojarzenie graczy, mecze online |
| `server/live.ts` | strefa kibica |
| `server/accounts.ts`, `server/admin.ts` | konta, panel administratora |
| `server/clubs.ts` | kluby, transfery, nagrody |
| `server/metrics.ts`, `server/voice.ts` | metryki, zestawianie czatu głosowego |

## Zapisy gry

Rozgrywki, kariery i ustawienia to JSON w `localStorage` przeglądarki pod kluczami `kickabout.*`. Rozgrywki i najlepsze momenty można w przeglądarce wyeksportować do pliku. Zapisy spod dawnej nazwy gry (`kopanka.*`) są przenoszone.

## Offline

Service worker (`public/sw.js`) zapisuje grę przeglądarkową z fontami przy pierwszej wizycie, więc mecze z komputerem działają bez połączenia. Dźwięki zapisuje przy pierwszym odtworzeniu. Odpowiedzi API nigdy nie zapisuje.
