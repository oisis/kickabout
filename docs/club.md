# Online club

[Polska wersja](pl/club.md)

An online club needs an [account](accounts.md). Only the server changes balances and squads. The rules and prices are in `src/economy.ts`.

To use your club in the Android app, choose "Connect the app" on the account page and enter the code in the game under "My club (online)". The browser game uses your website session.

## Starting

Every account starts with 3000 coins. A new club has 16 random players rated about 2 to 3, weaker than most fourth-division sides, and you choose its colours when you found it. A squad has 14 to 22 players.

You can also buy a club: any of the 384 built-in ones or one that belongs to another player. The price is 150% of the squad's value plus 5000 coins. An account can have one club.

A new home, away or goalkeeper kit costs 400 coins.

## Transfers

A player's price doubles with every 1.1 skill points. Players aged 23 or younger cost more, and players over 29 cost less.

| Rating | Price of a player aged 24 to 29 |
|---|---|
| 3 | 400 |
| 5 | 1400 |
| 7 | 4940 |
| 9 | 17,420 |

Deals with a computer club happen at once:

- buying a player costs 125% of the price
- selling a player to the market pays 60%
- in a swap you pay 110% of the difference in value, or receive 80% of it

Deals with another player's club, including buying the whole club, are offers that the owner accepts or rejects.

## Sponsors

You can send coins to another player's club, 100 or more at a time. The sponsor's name appears before the match and on the boards around the pitch.

## Prize money

| Result | Coins |
|---|---|
| Win | 200 |
| Draw | 70 |
| Defeat | 20 |

- The amount doubles with every 2 points of your team's rating, and is higher against a stronger opponent.
- Each goal adds 10 coins, for up to 6 goals.
- Matches against the computer pay half.
- Each day 10 matches against the computer and 20 online matches are paid.

The server checks every paid result. It replays matches against the computer from the recorded inputs and simulates online club matches itself.

A club whose owner is away for 30 days returns to the computer.
