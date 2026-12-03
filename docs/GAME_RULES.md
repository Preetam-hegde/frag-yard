# Game rules and logic

All numbers live in `shared/src/constants.ts` and `shared/src/weapons.ts`. Use those, never copies.
The engine runs at 60 ticks per second and is the only authority.

## Tick order

Each `MatchEngine.step()` does this, in order:

1. Count down timers (phase, match, reload, cooldowns, protection, respawn, pickups).
2. Respawn dead players whose timer ended.
3. For each living player: apply the latest input, `stepMovement`, then weapons.
4. Move projectiles, resolve bounces and explosions.
5. Collect pickups.
6. Check the win condition.
7. Return this tick's events.

If no new input arrived for a player, repeat the last one. After 250 ms without input, treat all
buttons as released and keep the aim. Edge actions (swap, take, grenade, reload, semi-auto) trigger on
the change from released to pressed.

## Controls (client)

| Action | Key |
|---|---|
| Run | A / D or arrows |
| Jump; hold in the air for jetpack | W, Up or Space |
| Drop through a thin platform | S or Down |
| Aim, fire | Mouse, left button |
| Grenade | G or right button |
| Reload | R |
| Blade (melee) | F or middle button |
| Swap gun | Q or mouse wheel |
| Take the gun underfoot (hands full) | E |
| Scoreboard | Tab (hold) |
| Chat | Enter |

## Movement

Implemented and tested in `shared/src/sim/movement.ts`. Do not write a second version. It covers
running, momentum, jump with buffer, ledge grace and variable height, one-tile step up, ceiling
corner nudge, jetpack with fuel regeneration and an empty-tank lockout, EMP, thin platforms,
jump pads, tractor beams, teleporters and the map edges.

## Aiming and shooting

- Shoulder: feet position plus (`shoulderX` × facing, `shoulderY`). Facing is +1 when `cos(aim) >= 0`.
- Muzzle: shoulder plus `gun.muzzle` along the aim angle.
- If a wall lies between shoulder and muzzle, the shot ends there. No shooting through walls.
- Hitscan: for each pellet, angle = aim plus a seeded random offset within ±spread/2. Walk the ray
  against solid tiles and living enemy bodies; the nearest wins. One-way platforms do not stop bullets.
- Headshot: hit point within `HEADSHOT.height` of the body's top multiplies damage.
- Magazine empty: reload starts automatically. Reload moves rounds from reserve to magazine.
  Swapping cancels a reload.
- A gun with an empty magazine and empty reserve is removed; the other gun becomes active. If it was
  the only gun, the rifle comes back.
- All guns fire while the button is held, limited by `fireMs`.

## Rockets and grenades

- Both spawn at the muzzle (grenades at the shoulder).
- Rocket: flies straight; explodes on a solid tile or an enemy body. A direct hit adds `damage`.
- Grenade: falls with `GRENADE.gravity`, bounces off solid tiles keeping `bounce` of its speed,
  explodes when the fuse ends. It lands on one-way platforms from above.
- Explosion damage falls off linearly from the centre to zero at the radius, measured to the
  centre of the body. A solid tile between centre and body blocks it. Own damage × `SELF_DAMAGE`.
- Knockback pushes away from the centre, scaled the same way.

## More weapons

| Gun | Behaviour |
|---|---|
| laser | `pierce`: the ray passes through every enemy body and stops at walls |
| flamer | very short range, wide cone; each hit sets `burnMs`; burn damage is `BURN.damagePerSecond`, credited to whoever lit it, never headshots |
| disc | projectile that reflects off solid tiles `DISC.bounces` times or lives `DISC.lifeMs`; destroyed on a body hit; after its first bounce it can hit its owner |

## Blade

Everyone always carries it (`InputFrame.melee`, on press). A swing hits every enemy within
`MELEE.range` of the shoulder inside the arc around the aim, unless a wall is between. It knocks
them back, and destroys enemy discs and grenades it touches. `swingMs` drives the animation
(draw the `blade` arm sweeping the arc). Swinging ends spawn protection and does not cancel a reload.

## Power-ups (`POWER`)

| Pickup | Effect |
|---|---|
| shield | `shieldHp` absorbs damage first until it is used up or `shieldMs` ends |
| overdrive | your damage is multiplied for `overdriveMs` |
| scanner | for `scannerMs` you see every living enemy, with arrows for those off screen |
| emp | your next 2 grenades are EMP: no damage; everyone in the radius, you included, loses jetpack for `disableMs` and loses any shield |

One of each can be active; picking the same one again restarts it. Death clears them all.

## Map features

| Feature | Rule | Handled by |
|---|---|---|
| jump pad `^` | launches upward | `stepMovement` |
| tractor beam `L` | lifts and refuels; hold Down to ignore it | `stepMovement` |
| teleporter `T` | moves you to the mirror pad; step off before it works again | `stepMovement`; engine emits `teleport` |
| laser gate `X` | on and off by `lasersOn(tick)`; `LASER.damagePerSecond` while touching | engine |

## Open edges

Maps have no outer walls. Falling `BOUNDS.fallDepth` below the map kills. Past a side or the top,
a 3 s countdown runs (`outMs`); show a warning. `outOfBounds()` tells the engine when to kill
(causes `fall`, `bounds`). If the victim was damaged within `BOUNDS.creditMs`, the attacker gets
the kill; otherwise it counts as a suicide.

## Health, death, respawn

- 100 HP, no regeneration.
- Death: `alive = false`, respawn after `MATCH.respawnMs` with full HP, fuel and grenades, rifle only.
- Spawn protection lasts `spawnProtectMs` and ends when the player fires or throws.
- Spawn choice: among allowed spawns, pick the one farthest from the nearest living enemy.
  Break ties with the seeded random source.

## Pickups

| Marker | Effect | Back after |
|---|---|---|
| health | +50 HP; not taken at full HP | 15 s |
| grenades | refill to 3; not taken when full | 20 s |
| any gun except rifle | same gun: refill. Else fills the empty slot, else replaces the gun in hand | 20 s |
| shield, overdrive, scanner, emp | see Power-ups | 30 s |

## Modes

| | Deathmatch (`dm`) | Team Deathmatch (`tdm`) |
|---|---|---|
| Teams | none | red and blue, auto-balanced on join |
| Spawns | all spawn markers | own team's `R` or `B` markers; `S` if none free |
| Score | kill +1, suicide -1 | kill adds to the team; suicide -1 |
| Friendly fire | n/a | off (own blast still hurts yourself) |
| Ends | 20 kills or 8 min | 40 team kills or 10 min |
| Tie at time | `draw` | `draw` |

In `tdm` the suit colour is forced to red or blue. Other cosmetics stay.

Keep each mode in its own file behind one interface (`onDeath`, `canDamage`, `spawnsFor`,
`winner`), so Capture the Flag or Gun Game can be added later without touching combat.

## Room flow

`lobby` → `countdown` (3 s) → `playing` → `ended` (10 s scoreboard) → `lobby`.

- First player is host. If the host leaves, the next joined player becomes host.
- Only the host may set mode, map and start. Start needs 2 players (1 when `solo`) and every
  non-host ready.
- Max 8 players. Joining during `playing` is allowed and spawns after the respawn delay.
- A dropped player keeps their place for 20 s.
- In `lobby` and `ended`, players cannot shoot or take damage.

## Progress (client only in v1)

XP = 100 per kill, 50 per match played, 300 per win. Level = 1 + floor(sqrt(XP / 250)).
Avatar items: about half are free. The standout ones are unlocked by achievements
(`client/src/store/unlocks.ts`: regular, up close, demolition, fifty frags, rampage, champion,
legend, and the four below). Checked on this device only until there is a server.

Achievements, shown once each: first blood, triple kill (3 within 8 s), headhunter (3 headshots
in a match), untouchable (win without dying).

## Input safety

The server rejects anything that is not exactly an `InputFrame`: booleans must be booleans,
`aim` a finite number, `seq` increasing. At most 2 inputs per tick per player are queued.
Names are trimmed to 2–16 printable characters. Cosmetics pass through `sanitizeCosmetics`.
Chat is cut to 120 characters, at most 3 messages per 2 s, and is always rendered as text.
