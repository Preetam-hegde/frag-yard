# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Friends playing together, mainly on phones held in landscape. Desktop with keyboard and mouse is
also supported. They join a private match with a 4-letter room code.

## Product Purpose

A browser game in the vein of Mini Militia: a 2D side-view jetpack shooter for quick matches, with
nothing to install. Success is a group of friends getting into the same match from their phones and
being able to move, aim and fight comfortably with on-screen controls.

## Positioning

Runs from a link in the browser, on phone and desktop, with open-edged floating maps, mix-and-match
avatars and standout cosmetics that can only be earned by achievements.

## Operating Context

- Short matches (deathmatch, team deathmatch), 2 to 8 players, plus offline play against bots.
- Phone: landscape, two thumbs on the glass, small screen, touch only.
- Desktop: keyboard and mouse.

## Capabilities and Constraints

- On phones every action has an on-screen control: move, jetpack, aim and fire, switch gun, reload,
  grenade, blade, pause.
- A player holds at most 2 guns, any two. Everyone starts with the rifle; a picked-up gun fills the
  empty slot, otherwise it replaces the gun in hand.
- About half of the avatar items are available from the start. The standout ones are unlocked only
  through achievements.
- No real-money purchases. Coins, crates, a store and a friends list are not planned for the first
  version (inferred: they were offered and not chosen).
- Online rooms run on the game server in `server/`, which needs no packages.
- Profiles and unlocks are stored in the browser for now, so they are per device.

## Brand Commitments

- Name: Frag Yard.
- The user supplied Mini Militia screenshots as the reference for how play on a phone should work
  (thumb sticks, on-screen weapon buttons, a home screen led by the player's avatar and one big
  battle button, an avatar editor with category tabs and a grid of items). Its name, art and logo
  are not ours and must not be copied.

## Evidence on Hand

- Playable build with bots and online rooms: `node server/src/main.ts`.
- Character art, maps and effects: `assets/`, credits in `docs/ASSETS.md`.
- No players, reviews or metrics exist yet.

## Product Principles

- A phone player is never at a missing control or a covered view: thumbs and HUD stay out of the fight.
- Join by link or code with nothing to install and no account.
- Cool items show skill; they are earned, never bought.
- Every rule works the same on phone and desktop.
