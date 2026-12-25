# Metryki

[English version](../metrics.md)

API udostępnia metryki Prometheusa pod `GET /metrics` na porcie 8787. Strona nie przekazuje tej ścieżki. Gdy API ma publiczną subdomenę, ustaw token (`METRICS_TOKEN`, w Helmie `metrics.token`). Prometheus musi go wtedy wysyłać jako `Authorization: Bearer <token>`.

W Helmie usługa API ma adnotacje `prometheus.io/scrape`, `port` i `path` (`metrics.annotations`). Dla Prometheus Operatora albo kube-prometheus-stack:

```yaml
metrics:
  serviceMonitor:
    enabled: true
    labels: { release: kube-prometheus-stack }   # selektor Twojego Prometheusa
```

## Lista metryk

| Metryka | Znaczenie |
|---|---|
| `kickabout_online{activity="playing\|waiting\|watching"}` | osoby grające, czekające i kibicujące teraz |
| `kickabout_live_matches` | trwające mecze online |
| `kickabout_users`, `kickabout_users_banned`, `kickabout_users_invited` | konta: wszystkie, zablokowane oraz dodane przez administratora, bez logowania |
| `kickabout_users_active{period="1d\|7d\|30d"}` | konta aktywne na stronie, w aplikacji albo w klubie |
| `kickabout_users_registered{period=...}` | nowe konta |
| `kickabout_identities{provider}`, `kickabout_sessions` | metody logowania według dostawcy, ważne sesje |
| `kickabout_clubs_owned{origin="founded\|bought"}`, `kickabout_clubs_active{period=...}` | kluby graczy |
| `kickabout_coins`, `kickabout_ledger_coins{kind}`, `kickabout_ledger_entries{kind}` | monety w portfelach i przepływy według rodzaju (nagrody, transfery, stroje, sponsorzy) |
| `kickabout_offers{status}`, `kickabout_sponsor_coins`, `kickabout_cpu_matches{state}` | oferty między graczami, monety od sponsorów, płatne mecze z komputerem |
| `kickabout_matches_started_total{kind}`, `kickabout_matches_finished_total{kind,result}` | mecze online według rodzaju i tego, czy skończyły się normalnie, czy przez wyjście gracza |
| `kickabout_goals_total`, `kickabout_voice_calls_total`, `kickabout_connections_total`, `kickabout_watch_requests_total{result}` | gole, mecze z czatem głosowym, połączenia WebSocket, prośby o oglądanie meczu |
| `kickabout_info{version}`, `process_*`, `nodejs_heap_used_bytes` | wersja, czas startu, CPU i pamięć |

Metryki z bazy są liczone przy każdym pobraniu. Liczniki `*_total` są w pamięci i po restarcie zaczynają od zera, co `rate()` i `increase()` obsługują.

## Przykładowe zapytania

| Zapytanie | Wynik |
|---|---|
| `sum(kickabout_online)` | osoby online |
| `sum by (kind) (increase(kickabout_matches_started_total[1d]))` | mecze dziennie według rodzaju |
| `kickabout_users_active{period="7d"}` | konta aktywne w ostatnim tygodniu |

Odsetek meczów, z których wyszedł gracz:

```promql
sum(increase(kickabout_matches_finished_total{result="player-left"}[1d])) / sum(increase(kickabout_matches_finished_total[1d]))
```
