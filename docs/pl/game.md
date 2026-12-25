# Przewodnik po grze

[English version](../game.md)

## Sterowanie

| | Ruch | Podanie | Strzał |
|---|---|---|---|
| Dotyk | drążek po lewej | przycisk PODANIE | przycisk STRZAŁ |
| Klawiatura, gracz 1 | strzałki | spacja lub Enter | M, prawy Ctrl lub prawy Shift |
| Klawiatura, gracz 2 | W, A, S, D | F | G, lewy Ctrl lub lewy Shift |
| Pad | drążek lub krzyżak | A | B lub X |

Im dłużej trzymasz STRZAŁ, tym mocniejszy strzał. Bez piłki oba przyciski robią wślizg. Escape, P albo Start włącza pauzę. Gdy gra jedna osoba, działają oba zestawy klawiszy.

Przez 0,4 s po kopnięciu drążek nadal wpływa na piłkę: w bok ją podkręca, do tyłu podnosi, a do przodu obniża.

Gra działa w pionie i w poziomie.

## Mecz

- Mecz trwa 5, 10, 15 albo 20 minut. Po przerwie drużyny zmieniają strony. Dogrywka i seria rzutów karnych są opcjonalne.
- Umiejętności zawodników to podania, strzały, główki, odbiór, kontrola, szybkość i gra w bramce.
- Jest 9 formacji, a własne taktyki możesz narysować.
- Każda drużyna ma 5 zmian w 3 przerwach w grze. Zmiany w przerwie między połowami nie zużywają takiej przerwy. Dogrywka daje jedną zmianę i jedną przerwę więcej.
- Są faule, kartki, rzuty wolne i karne.
- Siedem rodzajów murawy (zamarznięta, błotnista, mokra, miękka, normalna, sucha i twarda) wpływa na toczenie i odbicia piłki oraz na bieg i zwrotność zawodników. Murawa może też być losowa albo zależeć od pory roku.
- Gole zapisują się jako najlepsze momenty, które można odtwarzać. W przeglądarce można je też wyeksportować do pliku i zaimportować.

## Tryby

- Mecz towarzyski: z komputerem, dwóch graczy na jednym urządzeniu albo komputer kontra komputer.
- Rozgrywki: liga, puchar (jeden mecz albo dwumecz, bramki na wyjeździe do wyboru) lub turniej (grupy, potem puchar), gotowe albo własne.
- Kariera: 20 sezonów, opis niżej.
- [Gra online](online.md) z przypadkowym rywalem albo ze znajomym.
- [Klub online](club.md): własna drużyna na serwerze. Wymaga konta.

## Drużyny

- Osiem krajów (Anglia, Hiszpania, Niemcy, Włochy, Francja, Holandia, Portugalia i Polska) ma po 4 ligi z 12 klubami, łącznie 384 kluby.
- Nazwa klubu to prawdziwe miasto i wymyślona nazwa, np. „London Navigators” albo „Kraków Burza”.
- Jest 40 reprezentacji: 24 z Europy i 16 z reszty świata.
- Wszyscy zawodnicy są fikcyjni. Ich imiona i nazwiska są losowane z list popularnych w danym kraju (`src/names.ts`).
- W edytorze drużyn zmienisz nazwy, stroje, zawodników i umiejętności.

## Gotowe rozgrywki

- Każdy kraj ma ligi od I do IV i puchar kraju dla swoich 48 klubów.
- Kluby mogą grać w Pucharze Kontynentu (grupy, potem dwumecze) i Tarczy Kontynentu (dwumecze); finał to jeden mecz.
- Reprezentacje mają Turniej Narodów Europy dla 16 drużyn i Turniej Narodów Świata dla 32.

Nazwy są opisowe i nie są markami UEFA ani FIFA.

## Kariera

Zaczynasz w dowolnej lidze jednego z ośmiu krajów: jako grający trener, który steruje drużyną w meczach, albo jako trener, który ustala skład i ogląda. Co sezon między sąsiednimi ligami dwa kluby awansują i dwa spadają. W karierze są też puchar kraju, finanse, rynek transferowy, oferty pracy i starzenie się zawodników.

## Język i dźwięk

Gra używa języka systemu, a gdy go nie obsługuje, angielskiego. Język zmienisz w Opcjach. Tłumaczenia są w `src/lang.ts`.

Kopnięcia, gwizdek, trybuny i muzyka w menu to nagrania na licencji CC0, wymienione w [public/audio/CREDITS.md](../../public/audio/CREDITS.md). Gdy brakuje pliku, gra syntezuje dźwięk.
