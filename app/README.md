# WTFire?! — IWSDK rebuild

Mixed-reality stress relief for Meta Quest. A campfire appears in your room;
grab the floating objects, throw them in, and find out what each one does.

| Object        | Surprise                                  | Stress −  |
| ------------- | ----------------------------------------- | --------- |
| Puzzle cube   | Fireworks that burst into tumbling little puzzle-coloured cubes | 15 |
| Squid plushie | Ink blackout over your eyes               | 15        |
| Work laptop   | Cascade of fatal-error dialogs            | 30        |
| Penguin       | Jingle Bells + snowfall around you        | 20        |
| Cactus guy    | Dance party: rainbow fire, music, confetti | 20       |
| Hourglass     | Slow motion: every effect crawls for 5 s while sand trickles | 10 |
| Alarm clock   | Bedtime: "ZZZ" clouds drift up all around you, a lullaby plays, the fire dozes | 10 |
| Ice cubes     | Steam hiss, fire drops to embers, then roars back | 10 |
| Battery       | Electric-blue fire shoots thick Z-shaped lightning bolts at the floating objects | 10 |
| Inbox         | Envelopes become paper birds that flap away | 15 |
| Phone         | Notification cards swarm you; touch them to pop (−2 each) | 10 |
| Fire extinguisher | Foam, fire goes out, sad trombone, then "WTFire?!" | 10 |
| Pinecone      | A pine tree grows beside the fire and stays (up to 6) | 15 |
| Pillow        | A puff of feathers, then feathers drift down all around you | 10 |
| Soda can      | "Pssshh" and a fizzy column of bubbles; cola-brown flames | 10 |
| Bubble wrap   | Bubbles float up out of the fire and pop one by one | 10 |
| Popcorn       | Kernels pop out of the fire in every direction | 10 |
| Hot pepper    | Crimson flames held huge for 5 s, roaring jets of flame shooting up, sizzling | 15 |
| Seashell      | Ocean waves, turquoise fire, effects at half speed (calming) | 20 |
| Pile of bills | Showers of spinning gold coins with coin chimes | 15 |
| Magnet        | Every floating object tugs toward the fire, then springs back | 10 |
| Umbrella      | A rain shower around you; the fire shrinks, then roars back | 10 |
| Energy-sword hilt | A humming beam of light shoots 2.6 m up out of the fire | 15 |
| Energy crystal | Purple flames, rainbow sparkles, a shimmering ring | 15 |
| Asteroid chunk | Leaves a fire streak when thrown; asteroid-sized flaming meteors streak down into the fire | 15 |
| Galaxy orb    | A spiral galaxy swirls above the fire | 15 |
| Plasma torpedo | A rising whistle, then a huge blue blast and a floor shockwave | 20 |

Stress starts at 100. At 0 the fire turns calm blue.

**Layout:** all 27 objects float in four rows (knee, waist, chest, head height) on your left and right,
within 100° of forward. Nothing sits within ±35° of straight ahead, so the throwing lane to the fire stays
clear. Burned objects reappear in their own spot after 2.5 s.

**Uninvited visitor:** a boss or professor walks in from the side 4 s after you enter the headset,
stops 1.4 m away and rants at you (angry gibberish, no words) for 14 s, adding 3 stress per second. After that they come back
whenever your stress drops below 20 (with a 10 s break between visits). Timings and the comfort
distance are constants at the top of `src/boss.ts`.

## Run

```sh
npm install
npm run dev        # managed dev server + IWER emulator
```

On a Quest: open the `https://<your-ip>:8081` network URL that `npx @iwsdk/cli dev status`
prints, accept the local certificate, and enter XR.

## Where things live

- `src/models.ts` — the five procedural throwables and the reaction table (`CATALOG`). Add a row to add an object.
- `src/game.ts` — `WTFireSystem`: spawning, burn detection, reactions, stress, respawn, furniture colliders.
- `src/fx.ts` — fire, particle bursts, ink blackout, error popups, stress meter.
- `src/boss.ts` — the boss/professor visitor: model, when they visit, walk, yelling.
- `src/sfx.ts` — all sounds, synthesised with WebAudio (no audio files).
- `iwsdk.config.json` — AR mode, grabbing, physics, scene understanding.

Controls:

- **Squeeze** (or pinch with hand tracking) when an object is in reach to grab it. Swing and let go to throw.
- **Trigger** while aiming the controller ray at a far object pulls it to your hand; it hovers there
  until you squeeze to grab it. Let go of the trigger early and it drops.

Throws use real physics (Havok) with the release speed taken from your last 0.1 s of hand motion
(capped at 9 m/s). Objects float at their spot until touched and spring back if bumped. They land on
the real floor (snapped to the detected floor plane) and on low furniture, and drift home if left on the floor.
