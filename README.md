# Kickabout

[Polska wersja](docs/pl/README.md)

A top-down arcade football game, 11 against 11, for Android and the browser. It comes with a website, player accounts, online clubs and online matches.

[Play in the browser](https://kickabout.oisis.pl/play/) or [download the Android app](https://github.com/oisis/kickabout/releases/latest) (Android 7.0 or newer).

<p>
<a href="docs/screenshots/android-1-menu.png"><img src="docs/screenshots/thumbs/android-1-menu.png" alt="Main menu on a phone"></a>
<a href="docs/screenshots/android-2-match.png"><img src="docs/screenshots/thumbs/android-2-match.png" alt="A match on a phone"></a>
<a href="docs/screenshots/android-3-club.png"><img src="docs/screenshots/thumbs/android-3-club.png" alt="Online club"></a>
<a href="docs/screenshots/android-4-market.png"><img src="docs/screenshots/thumbs/android-4-market.png" alt="Transfer market"></a>
<a href="docs/screenshots/android-5-club-match.png"><img src="docs/screenshots/thumbs/android-5-club-match.png" alt="Club match"></a>
<a href="docs/screenshots/www-3-game-club.png"><img src="docs/screenshots/thumbs/www-3-game-club.png" alt="Online club in the browser"></a>
<a href="docs/screenshots/www-4-game-kits.png"><img src="docs/screenshots/thumbs/www-4-game-kits.png" alt="Buying kits in the browser"></a>
</p>
<p>
<a href="docs/screenshots/android-6-landscape.png"><img src="docs/screenshots/thumbs/android-6-landscape.png" alt="A match in landscape"></a>
<a href="docs/screenshots/www-1-home.png"><img src="docs/screenshots/thumbs/www-1-home.png" alt="Website home page"></a>
<a href="docs/screenshots/www-2-account.png"><img src="docs/screenshots/thumbs/www-2-account.png" alt="Account page"></a>
</p>

## What is in the game

- Friendly matches against the computer, a friend on the same device or an opponent online
- Offside, fouls and cards, substitutions, extra time and penalty shoot-outs
- Leagues, cups and tournaments, ready-made or your own, and a 20-season career
- An online club with a transfer market, prize money and sponsors
- 384 fictional clubs in 8 countries and 40 national teams
- Team and tactics editors, goal replays and a fan zone for watching live matches
- Touch, keyboard and gamepad controls, in portrait and landscape
- Seven languages: Polish, English, French, German, Italian, Spanish and Dutch

## Quick start

You need Node.js 26. This runs the game alone, without accounts or online play:

```sh
npm install
npm run dev      # http://localhost:5173
npm test
```

For the website, the game and the API together you need Docker:

```sh
mkdir -p apk     # the web image copies this directory, even when it is empty
docker compose up --build
```

The website is then at http://localhost:8080 and the game at http://localhost:8080/play/.

## Documentation

| Document | Contents |
|---|---|
| [Game guide](docs/game.md) | controls, match rules, modes, teams, career |
| [Online play](docs/online.md) | rooms, fan zone, voice chat |
| [Online club](docs/club.md) | coins, prices, transfers, prize money |
| [Accounts and administration](docs/accounts.md) | sign-in setup, environment variables, admin panel |
| [Architecture](docs/architecture.md) | services, source files, how online matches stay in step |
| [Development](docs/development.md) | building, tests, Android app, releases, CI |
| [Deployment](docs/deployment.md) | Docker Compose, Helm, local K3s |
| [Metrics](docs/metrics.md) | Prometheus metrics and example queries |

Sound credits are in [public/audio/CREDITS.md](public/audio/CREDITS.md).

## License

MIT, see [LICENSE](LICENSE).
