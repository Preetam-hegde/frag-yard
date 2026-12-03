---
name: Frag Yard
description: One arcade cabinet you hold in your hands.
colors:
  machine-charcoal: "#25252e"
  act-orange: "#ff6a1f"
  orange-wall: "#9a3303"
  lamp-amber: "#ffc43d"
  card-white: "#f4f2ee"
  bezel-black: "#0c0c10"
  screen-slate: "#33333f"
  edge-grey: "#5a5a6b"
  muted-grey: "#bdbdcb"
  fuel-cyan: "#2fd6e8"
  health-green: "#9ccf4a"
  team-red: "#ff7461"
  team-blue: "#6cb8ff"
typography:
  display:
    fontFamily: "Racing Sans One, Barlow Condensed, system-ui, sans-serif"
    fontSize: "clamp(3rem, min(9vw, 15vh), 6rem)"
    fontWeight: 400
    lineHeight: 1
  headline:
    fontFamily: "Racing Sans One, Barlow Condensed, system-ui, sans-serif"
    fontSize: "2.1em"
    fontWeight: 400
    lineHeight: 1
  body:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontSize: "clamp(14px, min(1.7vw, 2.8vh), 23px)"
    fontWeight: 600
    lineHeight: 1.3
  label:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontWeight: 800
rounded:
  control: "8px"
  card: "10px"
  screen: "14px"
  crt: "18px"
  button: "50%"
components:
  button-act:
    backgroundColor: "{colors.act-orange}"
    textColor: "{colors.bezel-black}"
    rounded: "{rounded.control}"
  button-slab:
    backgroundColor: "{colors.bezel-black}"
    textColor: "{colors.lamp-amber}"
    rounded: "{rounded.control}"
    height: "42px"
  button-lit:
    backgroundColor: "{colors.lamp-amber}"
    textColor: "{colors.bezel-black}"
    rounded: "{rounded.control}"
  button-round:
    backgroundColor: "{colors.act-orange}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.button}"
    size: "44px"
  card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.bezel-black}"
    rounded: "{rounded.card}"
  screen:
    backgroundColor: "{colors.bezel-black}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.screen}"
---

# Design System: Frag Yard

## Overview

**Creative North Star: "The whole game is one arcade machine."**

Menus are parts of a cabinet: a title sign, a screen window, a control panel and printed cards. In a match the machine gets out of the way and only thin lamps sit at the edges.

**Key characteristics:** saturated and loud in menus, quiet in the fight; every control state shows in its material; landscape phones first.

## Colors

Two warm colours with fixed jobs on charcoal, black and white.

- **Machine charcoal** is the cabinet: the page ground.
- **Act orange** is what you press to act: Battle, Start, Join, Resume, back and pause buttons, the shoot stick.
- **Lamp amber** is what is lit: the lower speed stripe, chosen item, ready lamp, scores headings, room code slot.
- **Card white** is printed instruction card and primary text on dark. **Bezel black** is screens and outlines.
- Fuel cyan, health green and the team colours appear only in play and in rosters.

Values live in `shared/src/theme.ts`; `main.ts` publishes them as CSS variables.

**The Fixed Jobs Rule.** Orange acts, amber lights up, charcoal is the machine. Do not swap them for decoration.

## Typography

**Display:** Racing Sans One, for the wordmark, screen titles, big buttons and seat numbers.
**Body:** Barlow Condensed 600 and 800, for everything read: labels, numbers, lists, HUD, name tags.

Both are self-hosted in `assets/fonts` (SIL OFL). Numbers use tabular figures.

## Layout

Menu screens fill the viewport: marquee on top, a two-column deck below. Home adds diagonal side art at the left. Upright narrow screens stack into one column and scroll. Short landscape screens (520px and under) tighten spacing. Screens 900x640 and up keep pictures in their own aspect ratio.

In a match, desktop shows the arena in a black bezel at whole-number scale; touch fills the screen. HUD: health and fuel top left, clock and score top centre, kill feed top right, ammo bottom right (on touch it moves onto the weapon button). Sticks own the bottom corners, with action buttons beside and above them.

## Elevation & Depth

Surfaces sit on the cabinet with soft, offset, near-black shadows. Buttons show a shaded side wall (inset shadow) and drop 3 to 5px when pressed. Lit states brighten from inside with an inset highlight. The sign casts one shadow onto the deck.

## Shapes

Round for things you hit (back, pause, thumb buttons). Rounded rectangles for slabs (8px), cards (10px), screens (14px) and the CRT window (18px), each with a thick black outline. Dashed outlines mean an empty or locked place.

## Components

- **Battle slab** (`.battle`): the one big action, a full-width orange slab with an amber and black hazard lip and `BATTLE` in the wordmark's pixel blocks.
- **Act button** (`.go`, `.round`): orange with a shaded wall; Racing Sans on the large ones.
- **Slab** (`.slab`): black with amber lettering; the secondary action. On black screens it uses screen slate.
- **Lamp** (`.lamp[aria-pressed=true]`, selected tab or item): amber when on. Disabled is a dead lamp, a dim grey.
- **Sign** (`.marquee`): black with an orange rule; carries the screen title and one line of status. Home has no bar: see Wordmark.
- **Wordmark** (`.wordmark`): `FRAG YARD` as hand-set pixel blocks in inline SVG with a black outline and drop, three tones per word (white to grey, amber through orange to rust). It matches the pilot art; never redraw it in a font. A tilted amber "by p2" splash pulses on its lower right corner (still under reduced motion); the version sits bottom left on home.
- **Name tag** (canvas, `playerLabel`): other pilots get an outlined floating name over a thin health line, no plate; your own pilot gets only an orange arrow.
- **CRT window** (`.crt`): black bezel with a diagonal gloss; holds the pilot or the arena map.
- **Select strip** (`.strip`): white arena name between two arrows over a charcoal mode button.
- **Card** (`.card`): white with black outline; instructions, forms, pause, connection lost.
- **Screen** (`.screen`): black with a grey rim; scores, results, open rooms, in-match chat.
- **Pilot items**: every helmet, suit, visor and hat is its own shape, drawn in flat tones with one ink outline; head items preview close up.
- **Field guide** (`#guide-grid`): black cards for guns, pickups and arena parts; numbers are read from the game tables.
- **Item window** (`.item`): dim until chosen; chosen lights amber; locked is an empty dashed window with the award that opens it.
- **Player seat** (`#roster li`): numbered 1P to 8P; a free seat is dashed.

- **Arenas**: each has a live pixelfx sky (aurora, fireflies, shooting stars, god rays, falling leaves), a parallax skyline and ground drawn to match: snow-capped rock and ice ledges, turf and plank ledges, sandstone and old masonry, timber and tin, steel decks and grating. The sky stays darker than pilots and loot.
- **Map items**: health and power-ups are pixelfx pickup loops; guns and grenades float ringed in their colour over their own glow, with a gold light beam under the sniper and rocket. Names show only up close.
- **Wildlife**: a few half-size pixelfx critters per arena, in fixed places, as scenery.

Motion: on home the wordmark powers on once, and a change of screen uncovers through the pixelfx pixel dissolve; neither under reduced motion.

## Sound

Cartoon, never gritty: all effects and both tunes are synthesised in `client/src/game/{synth,sounds,music}.ts`. Gags use a synthesised cartoon voice, springs, birds and rude noises, some with several takes; `/client/soundboard.html` plays them all. Sounds that repeat constantly stay short and soft; the jokes go on rare events (your death, your kill, pads, pickups). The menu loop is a smug lounge bossa with a whistler; the match loop is a quick chase with a kazoo.

## Do's and Don'ts

### Do:
- **Do** keep the middle of the arena clear; new readouts go to an edge.
- **Do** show state in the material: lit, pressed or dead.
- **Do** keep touch targets at 36px or more.

### Don't:
- **Don't** put panels or boxes behind HUD readouts that can read with a text shadow.
- **Don't** add a fourth loud accent to menus.
- **Don't** insert player names or chat as HTML.
