# Gra online

[English version](../online.md)

W przeglądarce adres serwera jest wpisany automatycznie. Aplikacja na Androida łączy się z `kickabout.oisis.pl`, chyba że [zbudowano ją dla innego serwera](development.md#aplikacja-na-androida). W sieci lokalnej możesz wpisać `<IP>:8787` komputera, na którym działa `scripts/start-server.sh`.

Mecz zaczniesz na trzy sposoby:

- Szybka gra łączy Cię z dowolnym czekającym graczem.
- Założenie pokoju daje kod dla znajomego.
- Dołączenie wymaga kodu pokoju znajomego.

Murawę i zasady ustala założyciel pokoju, a w szybkiej grze gracz, który czekał pierwszy. Gdy gracze wybrali różne długości meczu, serwer losuje jedną z nich. Sterowanie ma stałe opóźnienie 100 ms, dzięki któremu oba urządzenia grają równo.

## Wersja gry

Obaj gracze i serwer muszą mieć tę samą wersję symulacji meczu. Wersja 3.0.0 ją zmienia, więc starsze aplikacje trzeba zaktualizować: serwer odmawia im i prosi o aktualizację gry. Dotyczy to meczów online, strefy kibica i meczów o nagrodę w [klubie online](club.md). W przeglądarce odśwież stronę, aby dostać nową wersję. Mecze z komputerem nie wymagają aktualizacji.

## Strefa kibica

`/kibic.html` na stronie pokazuje trwające mecze online: drużyny, wynik, minutę, rodzaj meczu i liczbę oglądających. Kliknięcie meczu otwiera go w grze (`/play/?watch=<id>`). Mecze można przełączać, a link do meczu wysłać innym.

Szybka gra jest na liście, chyba że któryś z graczy to wyłączy. Prywatny pokój pojawia się tylko za zgodą założyciela. Kibice nie widzą nazw kont ani adresów IP i nie słyszą czatu głosowego.

Serwer symuluje każdy mecz online z wejść graczy. Kibic dostaje bieżący stan meczu (ok. 9 KB), a potem wejścia w paczkach co 100 ms, i resztę liczy u siebie. Kosztuje to ok. 1 KB/s na kibica.

Gracze dostają każdą klatkę przed kibicami. Kibic z zaległościami powyżej 256 KB jest rozłączany. Limity to 50 kibiców na mecz i 500 na serwer. W teście z kibicami tempo meczu na telefonach się nie zmieniło (600 i 602 klatki w 10 s).

## Czat głosowy

Czat działa tylko w prywatnym pokoju i tylko wtedy, gdy włączą go obaj gracze.

- Dźwięk płynie przez WebRTC bezpośrednio między urządzeniami. Serwer gry przekazuje tylko dane potrzebne do połączenia.
- Przycisk mikrofonu obok pauzy wycisza Ciebie, a kropka przy nim pokazuje stan połączenia. Przeciwnika wyciszysz w menu pauzy. W czasie rozmowy trybuny są cichsze.
- Bez zgody na użycie mikrofonu nadal słyszysz przeciwnika.
- W przeglądarce mikrofon wymaga HTTPS albo `localhost`.

Niektóre sieci nie pozwalają na bezpośrednie połączenie. Dla nich możesz uruchomić przekaźnik TURN, zob. [Wdrożenie](deployment.md#przekaźnik-czatu-głosowego).
