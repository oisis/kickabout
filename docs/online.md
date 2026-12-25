# Online play

[Polska wersja](pl/online.md)

In the browser the server address is filled in for you. The Android app connects to `kickabout.oisis.pl` unless it was [built for another server](development.md#android-app). On a local network you can enter `<IP>:8787` of a computer that runs `scripts/start-server.sh`.

There are three ways to start a match:

- Quick match pairs you with any waiting player.
- Create a room gives you a code for a friend.
- Join takes the code of a friend's room.

The room's creator sets the pitch and the rules. In a quick match it is the player who waited first. If the players chose different match lengths, the server draws one of the two. Controls have a fixed delay of 100 ms so that both devices stay in step.

## Game version

Both players and the server need the same version of the match simulation. Version 3.0.0 changes it, so older apps have to be updated: the server refuses them with a request to update the game. This applies to online matches, the fan zone and prize matches of an [online club](club.md). In the browser, reload the page to get the new version. Matches against the computer do not need an update.

## Fan zone

`/kibic.html` on the website lists the online matches being played, with the teams, score, minute, type of match and number of viewers. Clicking a match opens it in the game (`/play/?watch=<id>`). Viewers can switch between matches and share a link to one.

A quick match is listed unless either player opts out. A private room is listed only if its creator allows it. Viewers never see account names, IP addresses or voice chat.

The server simulates every online match from the players' inputs. A viewer gets the current state of the match (about 9 KB) and then the inputs in batches every 100 ms, and simulates the rest locally. This costs about 1 KB/s per viewer.

Players receive every frame before viewers do. A viewer more than 256 KB behind is disconnected. The limits are 50 viewers per match and 500 per server. In a test with viewers the pace of the match on the phones did not change (600 and 602 frames in 10 s).

## Voice chat

Voice chat works only in a private room, and only when both players turn it on.

- The sound goes over WebRTC straight between the devices. The game server only passes on the connection setup.
- The microphone button next to pause mutes you, and the dot on it shows the state of the connection. The pause menu can mute your opponent. Crowd noise is quieter during a call.
- Without permission to use the microphone you can still hear your opponent.
- In the browser the microphone needs HTTPS or `localhost`.

Some networks do not allow a direct connection. For those you can run a TURN relay, see [Deployment](deployment.md#voice-chat-relay).
