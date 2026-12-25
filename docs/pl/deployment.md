# Wdrożenie

[English version](../deployment.md)

## Docker Compose

```sh
mkdir -p apk
docker compose up --build
```

Strona działa pod http://localhost:8080. Dane OAuth wpisz do `.env` (zob. [Ustawienia API](accounts.md#ustawienia-api)). Logowanie samą nazwą (`DEV_LOGIN=1`) jest tu domyślnie włączone, więc na publicznym serwerze ustaw `DEV_LOGIN=0`.

## Kubernetes

Chart Helm jest w `deploy/helm/kickabout`:

```sh
helm upgrade --install kickabout deploy/helm/kickabout -n kickabout --create-namespace \
  --set publicUrl=https://kickabout.example.com --set ingress.host=kickabout.example.com \
  --set api.oauth.githubClientId=... --set api.oauth.githubClientSecret=...
```

- API działa w jednej replice, bo SQLite leży na wolumenie ReadWriteOnce, a czekający gracze i mecze są w pamięci. Aktualizacja API przerywa trwające mecze.
- Wolumen zostaje po `helm uninstall`.
- `api.oauth.existingSecret` pobiera dane OAuth z Twojego Secretu.
- `imagePullSecrets` jest potrzebne tylko wtedy, gdy pakiety GHCR są prywatne.

Wszystkie opcje opisuje `deploy/helm/kickabout/values.yaml`.

## Adres API

Domyślnie API działa za stroną, pod `/api` i `/ws`. Aby przenieść je na subdomenę, ustaw w Helmie `apiUrl=https://api.example.com`, `ingress.apiHost=api.example.com` i `cookieDomain=example.com`.

Strona czyta adres z `config.js`, który kontener tworzy przy starcie z `PUBLIC_API_URL`. Aplikacja na Androida dostaje adres [przy budowaniu](development.md#aplikacja-na-androida).

## Przekaźnik czatu głosowego

Czat głosowy używa serwera STUN Google, chyba że ustawisz `STUN_URLS` (w Helmie `voice.stun`). Urządzenia, które nie mogą połączyć się bezpośrednio, potrzebują przekaźnika TURN. Chart może uruchomić coturn:

| Wartość | Znaczenie |
|---|---|
| `turn.enabled` | włącza przekaźnik |
| `turn.externalIp` | publiczny adres IP węzła |
| `turn.secret` | sekret wspólny z API; gracze dostają dane dostępowe ważne godzinę |
| `turn.urls` | adresy przekazywane graczom |

Coturn używa sieci węzła. Otwórz w zaporze port UDP 3478 i porty UDP od 49160 do 49200. Dla własnego przekaźnika ustaw w API `TURN_URLS` i `TURN_SECRET`.

## Lokalny K3s

`deploy/k3s-registry.yaml` uruchamia rejestr obrazów na `127.0.0.1:30500`. W `deploy/k3s-local.yaml` są wartości charta; zmień w nim adres IP na adres swojego komputera.

```sh
kubectl apply -f deploy/k3s-registry.yaml
docker build -f docker/api.Dockerfile -t 127.0.0.1:30500/kickabout-api:dev . && docker push 127.0.0.1:30500/kickabout-api:dev
docker build -f docker/web.Dockerfile -t 127.0.0.1:30500/kickabout-web:dev . && docker push 127.0.0.1:30500/kickabout-web:dev
helm upgrade --install kickabout deploy/helm/kickabout -n kickabout --create-namespace -f deploy/k3s-local.yaml
```

Strona działa wtedy pod `https://kickabout.localhost`, z domyślnym certyfikatem Traefika, a dla telefonów w sieci lokalnej na porcie 30080 komputera.
