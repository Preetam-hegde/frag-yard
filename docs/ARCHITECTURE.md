# Architecture

```
client/ (browser, Canvas 2D)                 server/ (Node, no packages)
  input -> Connection ------ WebSocket ----->  room -> MatchEngine (shared)
  render <- state + events <---------------    state patches, events
        |
        └─ offline: LocalConnection runs the same MatchEngine in the browser, with bots
shared/   constants, weapons, types, protocol, maps, movement, MatchEngine, wire format
```

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Rendering | Canvas 2D | needs no packages, pixelfx draws to canvas, our drawing needs are small |
| Server | `server/src/main.ts`, our own WebSocket | serves the game and the `/online` socket with nothing to install |
| Language | TypeScript with erasable syntax only | Node 24 runs it directly; the server strips types for the browser |
| Effects | pixelfx | baked sheets for repeated effects, the live library for effects with numbers or text |
| Look | one palette, `shared/src/theme.ts` | menus, HUD, maps and effects match |
| Dependencies | none | npm fails behind the corporate proxy (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) |
| Profiles | browser storage | no account setup needed to play |

"Erasable syntax only": no `enum`, `namespace`, parameter properties or decorators. Import local
files with the `.ts` extension. Use `import type` for types.

Never disable certificate checking and never switch registries or proxies to get npm working.

## Netcode

- The client sends one `InputFrame` per tick (60/s).
- The server simulates at 60 Hz and sends state at 30 Hz.
- Own player: predict with `stepMovement`; on each server state, reset to it and replay inputs newer
  than `lastSeq`. Smooth small corrections; snap large ones.
- Other players and projectiles are drawn about 100 ms in the past, interpolating between states.
- Hitscan: the server rewinds other players to what the shooter saw, at most `maxRewindMs`.

## Rooms

Each room has a four-letter code (`ROOM_CODE`). Join by code or link (`?room=ABCD`). A short network
drop keeps the seat for 20 seconds of match time and shows a Reconnect button. Leaving frees the seat
and passes hosting on.
