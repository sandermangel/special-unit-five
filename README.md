# Special Unit Five

A turn-based squad-tactics game in the spirit of *Commandos*, with a WWII-occult twist:
you run **Section V of the SOE** (Special Operations Executive) against the SS and the
**Ahnenerbe** — the Nazi occult bureau — one operation at a time.

**Plan → Execute → Watch → Revise.** Each round you give every operative their orders
(move, attack, overwatch, abilities), then hit **EXECUTE** and watch both sides act
simultaneously. If the plan comes apart, rewind the round or restart the mission and
try a different approach.

## Running it

No build step, no dependencies. Either:

- open `index.html` directly in a browser, or
- serve the folder statically: `python3 -m http.server 8000` → http://localhost:8000

Works on desktop and touch devices (tested landscape; a folding phone unfolded works
nicely). Chrome/Firefox/Safari, any recent version.

## How to play

1. Pick an operation and read the briefing.
2. **Plan** — tap an operative (or keys `1–4`, `Tab` to cycle):
   - tap a highlighted tile to set a move path,
   - tap an enemy to attack them (from the *end* of your planned move — the % is shown),
   - or use the order buttons: **Overwatch**, **Sabotage/Seize** an objective,
     the Sapper's **Satchel** charge, the Occultist's **Grey Veil**.
3. **EXECUTE** (or `Enter`) — the round plays out for everyone at once.
4. Round failed? **⟲ Rewind** takes you back to the planning phase with your orders
   intact so you can tweak the plan. **↺** restarts the mission.

Drag to pan, scroll/pinch to zoom.

### Things worth knowing

- **Vision cones** (yellow) show what patrolling enemies can see. Stay out of them.
  Orange means suspicious (they heard something), red means combat.
- **Noise matters.** Ghost's Sten is silenced; Longeye's rifle wakes the whole map.
- **Cover** — hugging crates and sandbags makes you (and them) 30% harder to hit.
- **Overwatch** trades movement for reaction fire on anything that moves through
  your sights.
- The Sapper's **satchel charge** flattens cover, wrecks objectives, and does not
  distinguish friend from foe.
- The **Shade** cannot be hurt by bullets. Dr. Grey's warded Webley is another matter.
- The Occultist's **Grey Veil** (once per mission) makes every enemy forget the hunt —
  a panic button when the alarm has gone up.

## The squad

| Operative | Class | Loadout |
|---|---|---|
| Sgt. Alec "Ghost" Rhys | Commando | Silenced Sten — quiet, fast, 2 overwatch shots |
| Cpl. Maryam "Longeye" Khan | Sniper | Scoped Lee-Enfield — long reach, loud, weak up close |
| Cpl. Tom "Banger" Doyle | Sapper | Sawn-off + 2 satchel charges |
| Dr. Evelyn Grey | Occultist | Warded Webley (ignores cover, harms the ethereal) + the Grey Veil |

## Operations

1. **SILENT RELAY** — destroy an SS cipher radio in a Normandy farmhouse and extract.
2. **BLACK SUN** — kill the Hierophant before his rite completes. 8 rounds. Timed.
3. **VAULT OF ECHOES** — steal a Spear of Longinus fragment from a bunker vault
   guarded by something bullets won't stop.

Missions unlock in order (progress is stored in `localStorage`).

## Code layout

Plain JavaScript, `<script>`-tag globals under the `SU5` namespace, canvas rendering.

| File | What it does |
|---|---|
| `js/data.js` | Tile legend, weapons, classes, enemies, and the three mission maps |
| `js/game.js` | Game state, movement flood-fill, hit chances, noise/detection, snapshot/rewind |
| `js/ai.js` | Enemy order planning (patrol / investigate / combat) |
| `js/sim.js` | The WeGo round executor: movement ticks, overwatch, attacks, blasts, objectives |
| `js/render.js` | Isometric canvas renderer — all art is procedural, no image assets |
| `js/ui.js` | Planning input, order buttons, panels, playback pump |
| `js/main.js` | Boot, menus, briefings, win/lose screens, game loop |
| `js/path.js` | Dijkstra/A* flood, line of sight, cover checks |
| `js/sfx.js` | Procedural WebAudio sound effects |

Adding a mission = adding one entry to `SU5.data.MISSIONS` (ASCII map + spawns +
objectives). The tile legend is documented at the top of `data.js`.
