# Deployment

[Polska wersja](pl/deployment.md)

## Docker Compose

```sh
mkdir -p apk
docker compose up --build
```

The website is at http://localhost:8080. Put the OAuth credentials in `.env` (see [API settings](accounts.md#api-settings)). Sign-in by name (`DEV_LOGIN=1`) is on by default here, so set `DEV_LOGIN=0` on a public server.

## Kubernetes

The Helm chart is in `deploy/helm/kickabout`:

```sh
helm upgrade --install kickabout deploy/helm/kickabout -n kickabout --create-namespace \
  --set publicUrl=https://kickabout.example.com --set ingress.host=kickabout.example.com \
  --set api.oauth.githubClientId=... --set api.oauth.githubClientSecret=...
```

- The API runs as a single replica, because SQLite is on a ReadWriteOnce volume and waiting players and matches are kept in memory. An update of the API ends the matches being played.
- The volume stays after `helm uninstall`.
- `api.oauth.existingSecret` takes the OAuth credentials from a Secret of your own.
- `imagePullSecrets` is needed only if the GHCR packages are private.

All options are described in `deploy/helm/kickabout/values.yaml`.

## API address

By default the API is behind the website, at `/api` and `/ws`. To put it on a subdomain, set `apiUrl=https://api.example.com`, `ingress.apiHost=api.example.com` and `cookieDomain=example.com` in Helm.

The website reads the address from `config.js`, which the container writes at startup from `PUBLIC_API_URL`. The Android app gets its address [when it is built](development.md#android-app).

## Voice chat relay

Voice chat uses Google's STUN server unless you set `STUN_URLS` (`voice.stun` in Helm). Devices that cannot connect directly need a TURN relay. The chart can run coturn:

| Value | Meaning |
|---|---|
| `turn.enabled` | turns the relay on |
| `turn.externalIp` | public IP address of the node |
| `turn.secret` | secret shared with the API; players get credentials valid for one hour |
| `turn.urls` | addresses given to players |

Coturn uses the node's network. Open UDP port 3478 and UDP ports 49160 to 49200 in the firewall. For a relay of your own, set `TURN_URLS` and `TURN_SECRET` on the API.

## Local K3s

`deploy/k3s-registry.yaml` runs an image registry on `127.0.0.1:30500`. `deploy/k3s-local.yaml` holds the chart values; replace the IP address in it with that of your computer.

```sh
kubectl apply -f deploy/k3s-registry.yaml
docker build -f docker/api.Dockerfile -t 127.0.0.1:30500/kickabout-api:dev . && docker push 127.0.0.1:30500/kickabout-api:dev
docker build -f docker/web.Dockerfile -t 127.0.0.1:30500/kickabout-web:dev . && docker push 127.0.0.1:30500/kickabout-web:dev
helm upgrade --install kickabout deploy/helm/kickabout -n kickabout --create-namespace -f deploy/k3s-local.yaml
```

The website is then at `https://kickabout.localhost`, with Traefik's default certificate, and for phones on the local network at port 30080 of the computer.
