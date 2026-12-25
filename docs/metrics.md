# Metrics

[Polska wersja](pl/metrics.md)

The API serves Prometheus metrics at `GET /metrics` on port 8787. The website does not pass this path on. If the API has a public subdomain, set a token (`METRICS_TOKEN`, or `metrics.token` in Helm). Prometheus then has to send it as `Authorization: Bearer <token>`.

In Helm the API service has the `prometheus.io/scrape`, `port` and `path` annotations (`metrics.annotations`). For the Prometheus Operator or kube-prometheus-stack:

```yaml
metrics:
  serviceMonitor:
    enabled: true
    labels: { release: kube-prometheus-stack }   # what your Prometheus selects
```

## List of metrics

| Metric | Meaning |
|---|---|
| `kickabout_online{activity="playing\|waiting\|watching"}` | people playing, waiting and watching now |
| `kickabout_live_matches` | online matches being played |
| `kickabout_users`, `kickabout_users_banned`, `kickabout_users_invited` | accounts: all, blocked, and added by an administrator but not signed in yet |
| `kickabout_users_active{period="1d\|7d\|30d"}` | accounts active on the website, in the app or with a club |
| `kickabout_users_registered{period=...}` | new accounts |
| `kickabout_identities{provider}`, `kickabout_sessions` | sign-in methods by provider, valid sessions |
| `kickabout_clubs_owned{origin="founded\|bought"}`, `kickabout_clubs_active{period=...}` | players' clubs |
| `kickabout_coins`, `kickabout_ledger_coins{kind}`, `kickabout_ledger_entries{kind}` | coins in wallets, and coins moved by kind (prizes, transfers, kits, sponsors) |
| `kickabout_offers{status}`, `kickabout_sponsor_coins`, `kickabout_cpu_matches{state}` | offers between players, coins from sponsors, paid matches against the computer |
| `kickabout_matches_started_total{kind}`, `kickabout_matches_finished_total{kind,result}` | online matches by kind, and whether they ended normally or because a player left |
| `kickabout_goals_total`, `kickabout_voice_calls_total`, `kickabout_connections_total`, `kickabout_watch_requests_total{result}` | goals, matches with voice chat, WebSocket connections, requests to watch a match |
| `kickabout_info{version}`, `process_*`, `nodejs_heap_used_bytes` | version, start time, CPU and memory |

Metrics from the database are computed on every scrape. The `*_total` counters are kept in memory and start from zero after a restart, which `rate()` and `increase()` handle.

## Example queries

| Query | Result |
|---|---|
| `sum(kickabout_online)` | people online |
| `sum by (kind) (increase(kickabout_matches_started_total[1d]))` | matches per day by kind |
| `kickabout_users_active{period="7d"}` | accounts active in the last week |

Share of matches that a player left:

```promql
sum(increase(kickabout_matches_finished_total{result="player-left"}[1d])) / sum(increase(kickabout_matches_finished_total[1d]))
```
