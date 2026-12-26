# Game guide

[Polska wersja](pl/game.md)

## Controls

| | Move | Pass | Shoot |
|---|---|---|---|
| Touch | stick on the left | PASS: white button with an arrow | SHOOT: yellow button with a goal |
| Keyboard, player 1 | arrow keys | Space or Enter | M, right Ctrl or right Shift |
| Keyboard, player 2 | W, A, S, D | F | G, left Ctrl or left Shift |
| Gamepad | stick or D-pad | A | B or X |

The longer you hold SHOOT, the harder and higher the shot. Without the ball, both buttons make a sliding tackle. The button in the top right corner, Escape, P or Start pauses the match. When one person plays, both sets of keys work.

A ring and a triangle mark the player you control. With the ball at your feet, a dashed ring marks the team-mate a pass would go to.

At a kick-off, free kick, corner or throw-in the stick aims and an arrow shows the direction. PASS plays the ball short, SHOOT kicks or throws it further. If you do nothing for 5 seconds, the ball is passed for you. A penalty is always a shot, and is taken for you after 10 seconds. The keeper takes goal kicks by himself.

For 0.4 s after a kick the stick still affects the ball: sideways bends it, back lifts it and forward keeps it low.

The game works in portrait and landscape.

## Matches

- A match lasts 5, 10, 15 or 20 minutes. Teams change ends at half-time.
- In friendlies and online, extra time and a penalty shoot-out are optional.
- Player skills are passing, shooting, heading, tackling, control, speed and goalkeeping.
- There are 9 formations, and you can draw your own tactics.
- Goals are saved as highlights that you can replay. In the browser you can also export them to a file and import them. Highlights recorded in a version with different match rules stay on the list but cannot be played.

Team-mates you do not control move by themselves: they keep the shape of your tactic, follow the play and stay onside. A computer team plays by the same rules and with the same controls as you, and makes its own substitutions.

In both teams the defensive line follows the ball up and down the pitch, and near the goal defenders mark one attacker each, on the goal side. One player goes for the ball and a second covers him; when a team has the ball, the others look for room to receive a pass.

## Match rules

### Restarts

- At a kick-off, throw-in, free kick or corner the taker plays the ball once. He cannot touch it again until another player has, so nobody runs off with the ball from the centre spot.
- Opponents stand at least 9.15 m away at a kick-off or free kick (at a free kick they may also stand on their own goal line), 9.15 m from the corner arc at a corner and 2 m away at a throw-in. At a goal kick, and at a free kick from the defenders' own penalty area, they wait outside the area.
- The clock stands still until the ball is kicked.
- A goal cannot be scored straight from a throw-in or an indirect free kick.
- The ball is out, or in the goal, only when all of it has crossed the line.

### Offside and back-passes

- A player who was in an offside position when a team-mate played the ball, and then plays it himself, is offside. The other team gets an indirect free kick. A line on the pitch shows where offside began.
- There is no offside in your own half, or straight from a throw-in, a corner or a goal kick.
- When a team-mate kicks the ball to him or throws it in, the keeper has to play it with his feet, and opponents may tackle him. He may pick up a header.

### Fouls and cards

- It is a foul to slide into a player who does not have the ball, or into a keeper who is holding it. A badly timed tackle on the player with the ball is also a foul. In the penalty area it gives a penalty.
- Play stops for a foul at once, with one exception: if the ball is already on its way into the goal, the referee waits. A goal counts, otherwise the foul is given.
- Stopping a clear chance is a red card outside the penalty area and a yellow card inside it, where there is also a penalty. Other fouls sometimes bring a yellow card and very rarely a red one. A second yellow card is a red card.
- A sent-off player is not replaced. A team with fewer than 7 players loses the match 0:3, or by the current score if that is worse.

### Substitutions

<img src="screenshots/android-7-substitutions.png" alt="Substitutions on the pitch view" width="240">

- Each team has 5 substitutions in 3 stoppages. Changes at half-time do not use up a stoppage. Extra time adds one substitution and one stoppage.
- Pause the match, open "Subs and tactics", tap a player on the pitch, then a substitute, and confirm.
- Changes are made only when play has stopped. If you ask for one during play, it waits for the next stoppage, and until then you can take it back.
- There are no substitutions before or during a penalty shoot-out, and a player who has gone off cannot return.

### Penalties and the shoot-out

- Until a penalty is kicked, only the taker and the keeper may be in the area. Half-time and full time wait until the penalty has been completed.
- In a shoot-out both teams have the same number of takers. A team with more players leaves out its weakest shooters, but never the keeper.
- The best shooters go first. Everybody, keepers included, kicks once before anyone kicks again. After five kicks each it is sudden death.

### Cup ties

- A cup tie that is still level always ends in a shoot-out. In your own competitions you can switch off the extra time before it.
- In a two-legged tie the goals of both matches count. The away goals rule is off unless you turn it on.

### Left out

- Handball, the dropped ball, video review and advantage, except for the shot described above.
- Offside for a player who does not touch the ball.
- Suspensions for cards: everyone can play in the next match.
- Head-to-head results in group tables. Teams level on points are separated by goal difference, then by goals scored.

## Ball and pitch

The seven surfaces (frozen, muddy, wet, soft, normal, dry and hard) change how far the ball rolls, how it bounces, and how fast players run and turn. The surface can also be random or depend on the season.

A fast ball is hard to stop dead: the better a player's control, the closer it stays. While dribbling he pushes it ahead of him, further when he runs fast. Players need a moment to reach full speed and cannot run through each other. The ball bounces off the posts and the crossbar.

## Modes

- Friendly: against the computer, two players on one device, or computer against computer.
- Competitions: a league, a cup (one or two legs, away goals optional) or a tournament (groups, then knockout), ready-made or your own.
- Career: 20 seasons, described below.
- [Online play](online.md) against a random opponent or a friend.
- [Online club](club.md): your own team on the server. It needs an account.

You set the computer level (easy, normal or hard) under Options. In open play the easy computer starts and turns more slowly and shoots with less power and no curl; the hard one plays its passes forward and so attacks faster. The level applies to matches you play against the computer: friendlies, competitions and your career as a player-manager. Prize matches, online play, a career as a manager and computer against computer are always at normal.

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

In a match you hear kicks, slides, the keeper's catch, the ball in the net and the referee's whistle. The crowd gets louder as the ball nears a goal, cheers a goal, groans at a save and now and then claps in rhythm while play is in midfield. The crowd is silent in the menus, and all sound stops while the game is in the background. There is no commentator. Sound and menu music have separate switches under Options.

The recordings are CC0 and listed in [public/audio/CREDITS.md](../public/audio/CREDITS.md). The game synthesises the ball hitting the post or the bar. If the file for a kick, the whistle, the crowd or the menu music is missing, it synthesises that sound too; the slide, the net, the catch and the clapping stay silent.
