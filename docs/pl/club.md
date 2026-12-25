# Klub online

[English version](../club.md)

Klub online wymaga [konta](accounts.md). Salda i składy zmienia wyłącznie serwer. Zasady i ceny są w `src/economy.ts`.

Aby używać klubu w aplikacji na Androida, wybierz „Połącz aplikację” na stronie konta i wpisz kod w grze, w „Mój klub (online)”. Gra w przeglądarce używa sesji strony.

## Początek

Każde konto dostaje na start 3000 monet. Nowy klub ma 16 losowych zawodników z oceną ok. 2–3, słabszych niż w większości klubów IV ligi, a barwy wybierasz przy zakładaniu. Skład liczy od 14 do 22 zawodników.

Klub możesz też kupić: dowolny z 384 wbudowanych albo należący do innego gracza. Cena to 150% wartości składu plus 5000 monet. Konto może mieć jeden klub.

Nowy strój domowy, wyjazdowy albo bramkarski kosztuje 400 monet.

## Transfery

Cena zawodnika podwaja się co 1,1 punktu umiejętności. Zawodnicy do 23 lat są drożsi, a po ukończeniu 30 lat tańsi.

| Ocena | Cena zawodnika w wieku 24–29 lat |
|---|---|
| 3 | 400 |
| 5 | 1400 |
| 7 | 4940 |
| 9 | 17 420 |

Transakcje z klubem komputera dzieją się od razu:

- kupno zawodnika kosztuje 125% ceny
- sprzedaż na rynek daje 60% ceny
- przy wymianie dopłacasz 110% różnicy wartości albo dostajesz 80% różnicy

Transakcje z klubem innego gracza, także kupno całego klubu, to oferty, które właściciel przyjmuje albo odrzuca.

## Sponsorzy

Do klubu innego gracza możesz przelać monety, co najmniej 100 naraz. Nazwa sponsora pojawia się przed meczem i na bandach wokół boiska.

## Nagrody za mecze

| Wynik | Monety |
|---|---|
| Wygrana | 200 |
| Remis | 70 |
| Przegrana | 20 |

- Kwota podwaja się co 2 punkty oceny Twojej drużyny i jest wyższa przeciw silniejszemu rywalowi.
- Każdy gol dodaje 10 monet, najwyżej za 6 goli.
- Mecze z komputerem płacą połowę.
- Dziennie płatnych jest 10 meczów z komputerem i 20 online.

Serwer sprawdza każdy płatny wynik. Mecze z komputerem odtwarza z zapisu wejść gracza, a klubowe mecze online symuluje sam.

Klub, którego właściciel nie zagląda przez 30 dni, wraca do komputera.
