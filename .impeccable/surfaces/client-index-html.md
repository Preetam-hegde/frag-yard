---
version: 1
slug: "client-index-html"
primary_target: "client/index.html"
related_targets: []
---

# Frag Yard game client

Mode: experience. Primary target client/index.html: home, avatar editor, rooms, lobby, HUD, touch controls, overlays.
Primary scene: friends on phones held sideways (844x390, 667x375); desktop browsers too.
User complaints with the old look: "feels like a website", "HUD covers the fight". Home leads with a mix of all: pilot, Battle, rooms, map and mode. Only the name is kept.

## Direction contract

THESIS: The whole game is one arcade machine you hold in your hands.

OWN-WORLD: Arcade cabinet. Cabinet blue #2433b8 is the machine, red #ff4b32 acts, yellow #ffd21f lights up, white #f4f6ff is printed instruction card, near-black #0d0b18 is bezel and screen. Racing Sans One for marquee and big buttons, Barlow Condensed 600/800 for labels and numbers, both self-hosted in assets/fonts. Backlit marquee with bulbs, diagonal side art, concave arcade buttons, select strips, empty lit windows for locked items. State lives in material: lit, pressed, dead lamp.

STORY: Power on, see your pilot on the screen, hit Battle or let Player 2 join, fight with nothing but thin lamps at the edges, read the high score table, play again.

FIRST VIEWPORT: Lit FRAG YARD marquee across the top; side art at the left edge; the pilot standing in a black-bezelled screen window; at the right a map and mode select strip, a black Avatar button, a dashed yellow Player 2 slot and one huge round red Battle button.

FORM: Candidate 7 of 7 on my ordered list (mission patches, fight-night bills, sticker album, painted salvage yard, kite festival, airline safety cards, arcade cabinet), assigned by roll, chosen by the user. seed:a51b23d2e6299bf9. Chosen sketch: .impeccable/mocks/decision/assigned.html. Build path: code-led.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Revision 2026-12-03 (user)

Palette changed to charcoal #25252e (machine), orange #ff6a1f (acts), amber #ffc43d (lit). The yellow bulb marquee was replaced by a black sign with two-colour lettering and speed stripes. This overrides the colours and marquee in the contract above.

Later the same day (user): the home sign and speed stripes were replaced by a pixel wordmark with no bar behind it.
