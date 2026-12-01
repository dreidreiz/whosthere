# whosthere? — HZG SA-MP player checker

## Requirements
- Node.js installed on Windows
- Network access to HZG's SA-MP query port (UDP 7777)

## Run
1. Extract this folder.
2. Open Command Prompt in this folder.
3. Run `npm install` (there are no third-party npm dependencies).
4. Run `npm start`.
5. Open http://localhost:3000 in your browser.

The included `.env` is configured for `samp.hzgaming.net:7777`.

## How it works
The backend sends the standard read-only SA-MP `i` (server information) and `d` (detailed player list) UDP queries. It compares the requested nickname with names in the returned list, ignoring letter case.

## Limitations
- The server must respond to SA-MP queries and expose its detailed player list.
- SA-MP detailed player-list responses may be limited (commonly to 100 entries) or disabled by server settings/anti-flood controls. If a nickname is not in the returned list, this checker cannot prove the player is offline.
- This tool only reads public query data. It does not log in, use RCON, or access private/admin information.
- The website is local on your PC until you deploy it to a server.
