# Game guide

[Polska wersja](pl/game.md)

## Controls

| | Move | Pass | Shoot |
|---|---|---|---|
| Touch | stick on the left | PASS button | SHOOT button |
| Keyboard, player 1 | arrow keys | Space or Enter | M, right Ctrl or right Shift |
| Keyboard, player 2 | W, A, S, D | F | G, left Ctrl or left Shift |
| Gamepad | stick or D-pad | A | B or X |

The longer you hold SHOOT, the harder the shot. Without the ball, both buttons make a sliding tackle. Escape, P or Start pauses the match. When one person plays, both sets of keys work.

For 0.4 s after a kick the stick still affects the ball: sideways bends it, back lifts it and forward keeps it low.

The game works in portrait and landscape.

## Matches

- A match lasts 5, 10, 15 or 20 minutes. Teams change ends at half-time. Extra time and a penalty shoot-out are optional.
- Player skills are passing, shooting, heading, tackling, control, speed and goalkeeping.
- There are 9 formations, and you can draw your own tactics.
- Each team has 5 substitutions in 3 stoppages. Changes at half-time do not use up a stoppage. Extra time adds one substitution and one stoppage.
- There are fouls, cards, free kicks and penalties.
- The seven pitch surfaces (frozen, muddy, wet, soft, normal, dry and hard) change how the ball rolls and bounces and how fast players run and turn. The surface can also be random or depend on the season.
- Goals are saved as highlights that you can replay. In the browser you can also export them to a file and import them.

## Modes

- Friendly: against the computer, two players on one device, or computer against computer.
- Competitions: a league, a cup (one or two legs, away goals optional) or a tournament (groups, then knockout), ready-made or your own.
- Career: 20 seasons, described below.
- [Online play](online.md) against a random opponent or a friend.
- [Online club](club.md): your own team on the server. It needs an account.

## Teams

- Eight countries (England, Spain, Germany, Italy, France, the Netherlands, Portugal and Poland) have 4 divisions of 12 clubs each, 384 clubs in all.
- Club names join a real city with an invented name, for example "London Navigators" or "Kraków Burza".
- There are 40 national teams, 24 from Europe and 16 from the rest of the world.
- All players are fictional. Their names are drawn from common first names and surnames of each country (`src/names.ts`).
- In the team editor you can change names, kits, players and skills.

## Ready-made competitions

- Each country has divisions I to IV and a national cup for its 48 clubs.
- Clubs can play the Continental Cup (groups, then two-legged ties) and the Continental Shield (two-legged knockout); each final is a single match.
- National teams have the European Nations Tournament with 16 teams and the World Nations Tournament with 32.

The names are descriptive and are not UEFA or FIFA brands.

## Career

You start in any division of one of the eight countries, either as a player-manager who controls the team in matches or as a manager who picks the team and watches. Two clubs move up and two move down between neighbouring divisions each season. The career also has a national cup, finances, a transfer market, job offers and ageing players.

## Languages and sound

The game follows the system language and falls back to English. You can change it under Options. The translations are in `src/lang.ts`.

Kicks, the whistle, crowd noise and the menu music are CC0 recordings listed in [public/audio/CREDITS.md](../public/audio/CREDITS.md). If a file is missing, the game synthesises the sound.
