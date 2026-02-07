# SQUIRREL SKIRMISH

A Worms Armageddon-Style Artillery Tactics Game

Development Plan & Technical Architecture

Emergent Instruments

February 2026 | v1.0

|                     |                              |
|---------------------|------------------------------|
| **Document Type**   | Development Plan             |
| **Status**          | Draft                        |
| **Author**          | Sean / Emergent Instruments  |
| **Target Platform** | Modern Web Browsers          |
| **Engine**          | PixiJS + Matter.js + Next.js |

---

## Table of Contents

*(Update TOC links as sections are finalized)*

---


# 1. Executive Summary

Squirrel Skirmish is a 2D, browser-based, turn-based artillery tactics game directly inspired by Worms Armageddon. Players command teams of cartoon squirrels across destructible terrain, using a deep arsenal of acorn-themed weapons with distinct physics, blast radii, and tactical applications. The game prioritizes precise aiming controls, physics-accurate projectile behavior, and a dynamic damage model that accounts for explosive yield, blast distance, terrain shielding, and positional context.

The core gameplay loop preserves everything that made Worms Armageddon compelling: turn timers that force quick decisions, wind-affected projectiles that reward skill, terrain destruction that reshapes strategy mid-match, and utility tools (ropes, jetpacks, teleportation) that open creative movement options. What changes is the theme: squirrels gathering and weaponizing acorns across forests, parks, and treetop arenas.

**Target audience:** Browser gamers, fans of the Worms franchise, casual and competitive multiplayer communities. **Primary platform:** Desktop and tablet browsers via WebGL. **Monetization model:** Free-to-play with cosmetic purchases (skins, hats, victory dances) and optional battle passes.

# 2. Architecture & Tech Stack

## 2.1 Why Next.js as the Application Shell (But Not the Game Engine)

Next.js is an excellent choice for the application layer surrounding the game, but should not be used as the game engine itself. The reasoning is straightforward: Next.js excels at server-side rendering, API routes, authentication flows, and page-based navigation. A real-time 2D game with per-frame physics simulation, particle systems, and destructible terrain bitmaps needs a purpose-built rendering pipeline that operates entirely within a canvas element.

The recommended architecture uses Next.js as the outer shell handling lobby UI, matchmaking, user profiles, leaderboards, settings, and the marketing/landing pages. The actual game renders inside a PixiJS WebGL canvas mounted as a React component within a Next.js page. This gives you the best of both worlds: SSR and routing for non-game pages, and 60fps WebGL rendering for gameplay.

## 2.2 Recommended Stack

| **Layer**           | **Technology**                   | **Rationale**                                                                              |
|---------------------|----------------------------------|--------------------------------------------------------------------------------------------|
| App Shell & Routing | Next.js 14+ (App Router)         | SSR for lobby/marketing, API routes for game services, built-in auth patterns              |
| Game Renderer       | PixiJS 8.x                       | Fastest 2D WebGL renderer, sprite batching, particle systems, custom shaders for terrain   |
| Physics Engine      | Matter.js                        | Rigid body physics, collision detection, gravity, wind force vectors, terrain interaction  |
| Terrain System      | Custom (Canvas 2D bitmap)        | Pixel-level destructible terrain using offscreen canvas with alpha-channel collision masks |
| State Management    | Zustand + Game State Machine     | Lightweight reactive state for UI; deterministic state machine for game logic              |
| Multiplayer         | Socket.io / PartyKit             | Real-time turn sync, lobby management, spectator mode, reconnection handling               |
| Audio               | Howler.js                        | Spatial audio, weapon SFX layering, ambient environmental sounds, music                    |
| Animation           | Spine / DragonBones (via PixiJS) | Skeletal animation for squirrel characters (walk, aim, throw, react, death)                |
| Backend Services    | Next.js API Routes + Supabase    | Auth, player profiles, match history, leaderboards, cosmetics inventory                    |
| Database            | Supabase (PostgreSQL)            | Player data, match records, seasonal rankings, cosmetics ownership                         |
| Deployment          | Vercel + Fly.io                  | Vercel for Next.js app; Fly.io for persistent WebSocket game servers at edge               |

## 2.3 Architecture Diagram (Logical)

The system divides into three major tiers. The client tier runs entirely in-browser and contains the PixiJS rendering pipeline, the local physics simulation, input handling, and UI overlay components rendered via React. The edge/real-time tier handles WebSocket connections for multiplayer synchronization, turn arbitration, and anti-cheat validation. The persistence tier manages player accounts, match history, and cosmetic inventories through Supabase with Next.js API routes as the gateway.

| **Tier**            | **Components**                                                                      | **Communication**                                 |
|---------------------|-------------------------------------------------------------------------------------|---------------------------------------------------|
| Client (Browser)    | PixiJS Canvas, React UI Overlay, Local Physics Sim, Input Manager, Audio Engine     | WebSocket to Game Server, REST/GraphQL to API     |
| Real-Time (Edge)    | Game Server (Fly.io), Turn Arbiter, State Validator, Lobby Manager, Spectator Relay | WebSocket to Clients, Internal RPC to Persistence |
| Persistence (Cloud) | Next.js API Routes, Supabase (Auth + DB), Asset CDN (Vercel/Cloudflare)             | REST from Game Server, Direct DB queries          |

# 3. Core Game Systems

## 3.1 Turn Structure & Game Flow

Each match follows the Worms Armageddon turn model. Players take turns controlling one squirrel at a time. A turn consists of a movement phase (optional) and an action phase (weapon use, tool use, or skip). Turn time is configurable (15s, 30s, 45s, or unlimited for casual). A retreat timer of 3–5 seconds follows weapon use, giving the player a brief window to reposition before the turn ends.

The game flow state machine manages the following states: Lobby/Team Setup, Map Generation, Turn Start (camera pan to active squirrel), Player Input Phase, Action Resolution (projectile flight, explosions, chain reactions), Damage Calculation, End-of-Turn Effects (poison, fire, drowning checks), Turn Transition, and Round End/Victory. Between-turn transitions include camera pans, damage number popups, and brief reaction animations from affected squirrels.

## 3.2 Terrain System (Destructible)

Terrain is the most technically demanding system and the foundation of all tactical gameplay. Like Worms Armageddon, the terrain is a 2D bitmap that can be destroyed pixel-by-pixel through explosions. The implementation uses a dual-layer approach:

**Visual Layer:** A high-resolution sprite/texture rendered via PixiJS that represents what the player sees (grass, dirt, rock, tree bark, etc.). This layer uses pre-authored tile sets and procedural blending for visual variety.

**Collision Mask:** An offscreen Canvas 2D bitmap where each pixel is either solid (alpha > 0) or empty (alpha = 0). All physics collision detection and line-of-sight calculations reference this mask. When an explosion occurs, a circular region of pixels is cleared from both the visual layer and the collision mask.

**Edge Detection:** After terrain destruction, the engine runs a marching-squares algorithm on the collision mask to generate smooth edge contours. These edges are rendered as outlines on the visual layer and converted to Matter.js static bodies for physics interaction.

Terrain types include standard soil (fully destructible), reinforced rock (takes multiple hits), ice (destructible and slippery physics), and water (non-destructible, acts as kill zone at map bottom). Maps can be procedurally generated using layered Perlin noise or hand-authored as image assets.

## 3.3 Physics & Projectile System

The physics system is central to the Worms-style experience. Every projectile is a physics body affected by gravity and wind. The wind vector is displayed via a UI indicator and changes randomly between turns (or stays fixed in certain game modes). Projectile trajectories are calculated using standard Newtonian mechanics: velocity vectors decomposed into x/y components, with gravitational acceleration applied per-frame and wind as a constant horizontal force.

Different projectile types exhibit different physics behaviors:

| **Projectile Class** | **Physics Behavior**                                       | **Examples**                               |
|----------------------|------------------------------------------------------------|--------------------------------------------|
| Ballistic            | Parabolic arc, wind-affected, single impact detonation     | Acorn Bazooka, Acorn Grenade, Cluster Bomb |
| Guided               | Player-steered post-launch with arrow keys, wind-resistant | Homing Pigeon, RC Drone Acorn              |
| Beam/Hitscan         | Instant raycast, no travel time, no wind effect            | Sniper Branch, Laser Pointer               |
| Lobbed               | Short-range arc, bounces off terrain, timed fuse           | Acorn Grenade, Molotov Sap, Proximity Mine |
| Drilling             | Penetrates terrain before detonating at depth              | Bunker Buster, Mole Bomb                   |
| Airstrike            | Drops from sky in pattern, wind shifts impact zone         | Acorn Rain, Napalm Strike, Carrier Pigeon  |
| Melee                | Close-range, instant, no projectile, knockback-focused     | Baseball Bat, Tail Slap, Prod              |

## 3.4 Aiming & Input Controls

Precise aiming is non-negotiable for a Worms-style game. The aiming system must feel intuitive and allow fine-grained control over both direction and power. The control scheme mirrors the original with modern enhancements:

**Direction:** A visible crosshair/aiming reticle rotates around the active squirrel in a full 360-degree arc. The player adjusts angle using Up/Down arrow keys (keyboard) or a virtual joystick (touch). Angle is displayed numerically and can be fine-tuned in 1-degree increments by holding Shift. Mouse aiming is also supported as an optional mode where the crosshair follows cursor position relative to the squirrel.

**Power:** A power bar charges while the fire button is held. The bar fills linearly over ~2.5 seconds, and the projectile velocity scales from minimum to maximum accordingly. A visual indicator shows the approximate trajectory arc (dotted line) that updates in real-time as power builds, factoring in current wind. Releasing the fire button launches at the current power level.

**Weapon-Specific Inputs:** Some weapons override the standard aim-and-fire model. Grenades allow setting a bounce count (1–5) and fuse timer (1–5 seconds) before throwing. Air strikes let the player choose a horizontal position and direction. Guided missiles switch to direct flight control post-launch. Melee weapons trigger on keypress with automatic targeting of the nearest enemy in range.

# 4. Dynamic Damage Model

The damage model is the core differentiator between a shallow clone and a proper tactical game. Squirrel Skirmish implements a multi-factor damage calculation that accounts for explosive yield, distance from blast center, terrain shielding, elevation, and positional knockback. Every hit should feel consequential and explainable.

## 4.1 Base Damage Formula

Each weapon has a defined base damage value and a blast radius. Damage dealt to a squirrel is calculated as:

**effectiveDamage = baseDamage × distanceFalloff × shieldingFactor × elevationModifier × directHitBonus**

| **Factor**        | **Description**                                                                                                                                                        | **Range** |
|-------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------|
| baseDamage        | Weapon-specific maximum damage at point blank                                                                                                                          | 5–100 HP  |
| distanceFalloff   | Linear or inverse-square decay from blast epicenter to target. At blast edge = ~10% damage.                                                                            | 0.0–1.0   |
| shieldingFactor   | Percentage of blast path blocked by terrain. Full terrain cover between blast and target = 0.0 (no damage). Partial cover reduces proportionally via raycast sampling. | 0.0–1.0   |
| elevationModifier | Targets below the blast take slightly more damage (gravity assists debris). Targets above take slightly less.                                                          | 0.85–1.15 |
| directHitBonus    | Multiplier when projectile makes direct contact with target hitbox before detonation.                                                                                  | 1.0–1.5   |

## 4.2 Knockback & Positional Consequence

Explosions apply a knockback vector to all squirrels within the blast radius. The knockback direction points away from the blast center, and magnitude scales with proximity and weapon power. This is where positioning becomes critical: a squirrel near a cliff edge can be knocked into water (instant kill) or into another hazard. Knockback distance is calculated as:

**knockbackMagnitude = weaponKnockback × (1 - normalizedDistance) × massModifier**

After knockback, a squirrel takes fall damage if it drops more than a threshold height (e.g., 50 pixels). Fall damage scales linearly: roughly 5 HP per 50 pixels of vertical fall beyond the threshold, capped at 30 HP. If a squirrel lands in water, it drowns instantly regardless of remaining HP.

## 4.3 Environmental & Status Effects

| **Effect**  | **Trigger**                | **Behavior**                                                                |
|-------------|----------------------------|-----------------------------------------------------------------------------|
| Poison      | Skunk Bomb, Toxic Acorn    | 3 HP/turn for 3 turns, green tint on character                              |
| Fire        | Molotov Sap, Napalm Strike | 5 HP/turn for 2 turns, spreads to adjacent terrain, triggers panic movement |
| Freeze      | Ice Acorn, Blizzard Strike | Skip next turn, reduced knockback resistance                                |
| Oil Slick   | Oil Drum explosion         | Terrain becomes frictionless, squirrels slide uncontrollably                |
| Drowning    | Knocked/fell into water    | Instant death, dramatic animation                                           |
| Fall Damage | Vertical drop > threshold | 5 HP per 50px beyond threshold, max 30 HP                                   |

## 4.4 Health Display & Feedback

Each squirrel has a health bar floating above its sprite, color-coded from green (full) through yellow and red (critical). Damage numbers pop up as floating text at the point of impact, with different colors for direct hits (red), splash damage (orange), environmental damage (purple), and healing (green). A detailed damage breakdown is available in the post-turn summary showing exactly which factors contributed to each hit.

# 5. Weapon Arsenal

The weapon set is designed for maximum tactical variety. Each weapon should feel distinct in its use case, skill ceiling, and situational value. Weapons are categorized by role and unlocked/available based on game mode or loadout configuration.

## 5.1 Primary Weapons (Direct Damage)

| **Weapon**     | **Type**   | **Base Dmg** | **Blast Radius** | **Special Properties**                                      |
|----------------|------------|--------------|------------------|-------------------------------------------------------------|
| Acorn Bazooka  | Ballistic  | 50           | Medium (45px)    | Wind-affected, reliable all-rounder                         |
| Homing Acorn   | Guided     | 50           | Medium (45px)    | Lock-on to target before firing, reduced wind effect        |
| Acorn Grenade  | Lobbed     | 50           | Medium (50px)    | Configurable fuse (1–5s), bounces off terrain               |
| Cluster Acorn  | Ballistic  | 30+          | Small×5          | Splits into 5 bomblets on impact, wide area denial          |
| Sniper Branch  | Hitscan    | 45           | None             | Zoom mode, instant hit, no splash, high skill ceiling       |
| Tail Slap      | Melee      | 30           | None             | High knockback, no terrain damage, zero ammo cost           |
| Baseball Bat   | Melee      | 30           | None             | Extreme knockback, directional control, home-run potential  |
| Prod           | Melee      | 1            | None             | Minimal damage, maximum precision knockback, cliff finisher |
| Shotgun Shells | Hitscan×2  | 25×2         | None             | Two consecutive shots, short range spread                   |
| Minigun        | Rapid Fire | 5/tick       | None             | Sustained fire for 3 seconds, controllable stream           |

## 5.2 Explosive & Area Weapons

| **Weapon**           | **Type**  | **Base Dmg** | **Blast Radius** | **Special Properties**                                             |
|----------------------|-----------|--------------|------------------|--------------------------------------------------------------------|
| Dynamite             | Placed    | 75           | Large (75px)     | Drop at feet, massive terrain destruction, 5s fuse                 |
| Acorn Mine           | Placed    | 50           | Medium (50px)    | Proximity triggered, persists across turns, hidden after placement |
| Sheep Squirrel       | Mobile    | 75           | Large (70px)     | Walks forward, player triggers detonation, jumps on command        |
| Super Sheep Squirrel | Flying    | 75           | Large (70px)     | Full flight control, Superman theme, high skill ceiling            |
| Bunker Buster        | Drilling  | 40           | Small (30px)     | Drills through terrain, detonates at depth, bypass cover           |
| Banana Bomb          | Ballistic | 75+          | Large (60px)     | Splits into bouncing bananas, chaotic area coverage                |
| Holy Acorn Grenade   | Ballistic | 100          | Huge (100px)     | Choir sound effect, enormous blast, 1× per match                   |
| Concrete Donkey      | Airdrop   | 15/bounce    | Medium           | Drops from sky, bounces through terrain, catastrophic              |

## 5.3 Utility & Movement Tools

| **Tool**          | **Category** | **Description**                                                                                                 |
|-------------------|--------------|-----------------------------------------------------------------------------------------------------------------|
| Ninja Rope        | Movement     | Grappling hook that attaches to terrain. Swing physics, extend/retract, launch from rope. Essential skill tool. |
| Jet Pack          | Movement     | Controlled flight for 5 seconds of fuel. Precise positioning, can fire weapon while airborne (some weapons).    |
| Parachute         | Movement     | Auto-deploys on fall. Slows descent, allows horizontal drift. Passive or manually activated.                    |
| Teleport          | Movement     | Instant relocation to any visible point on map. No damage capability. Strategic repositioning.                  |
| Blowtorch         | Terrain      | Horizontal tunnel through terrain. Walk forward while melting a path. Limited range (~150px).                   |
| Pneumatic Drill   | Terrain      | Vertical tunnel downward through terrain. Creates escape routes or drops into caves.                            |
| Girder Kit        | Terrain      | Place a bridge/platform on the map. Adjustable angle and length. Blocks projectiles.                            |
| Acorn Skip Strike | Airstrike    | Five acorns drop from the sky in a line. Wind shifts impact zone. Choose position and direction.                |
| Napalm Strike     | Airstrike    | Drops fire across a wide area. Terrain burns away over 2 turns. Area denial.                                    |
| Surrender Flag    | Special      | Skip turn without penalty. Sometimes the best move is no move.                                                  |

## 5.4 Weapon Differentiation Design Principles

Every weapon must justify its existence by being the best tool for at least one specific tactical situation. The design pillars for weapon differentiation are:

**Damage vs. Utility:** High-damage weapons typically have drawbacks (self-damage risk, limited ammo, difficult aim). Utility tools trade damage for positioning advantage.

**Precision vs. Area:** Sniper weapons reward accuracy with high single-target damage but can't hit multiple enemies. Area weapons deal less per-target but punish clusters.

**Risk vs. Reward:** The Holy Acorn Grenade can swing a match but you only get one. The Prod does 1 damage but can knock someone into water for a kill.

**Skill Ceiling:** Every weapon should be usable by beginners, but expert players should achieve dramatically better results. The ninja rope alone should have months of skill development.

# 6. Multiplayer Architecture

## 6.1 Networking Model

Turn-based games are uniquely suited to a state-sync networking model rather than the tick-based approach required by real-time games. Each turn produces a deterministic set of inputs (selected weapon, aim angle, power, timing, movement commands) that are sent to the server, validated, and broadcast to all clients. Clients then simulate the result locally using the same deterministic physics engine. This approach minimizes bandwidth requirements and makes anti-cheat validation straightforward.

The server acts as the authoritative arbiter: it validates that moves are legal (correct player's turn, weapon is available, time limits respected), resolves any ambiguity, and stores the canonical game state. Clients can predict animations locally for responsiveness, but the server's damage calculations are final.

## 6.2 Match Flow

A typical multiplayer match flow proceeds as follows. Players join a lobby (via invite code or matchmaking). The host configures game settings: map type, turn timer, starting health, weapon scheme, team count, and squirrels per team. All players signal ready, the server generates the map seed and initial positions, and distributes this to all clients simultaneously. During gameplay, only the active player sends input; all other clients receive the state update and animate accordingly. Disconnected players are replaced by AI after a configurable timeout. Match results are recorded to the database for ranking.

## 6.3 Spectator & Replay System

Because the game is turn-based and input-driven, replays are trivially implementable: store the sequence of all player inputs plus the map seed, and replay them through the deterministic physics engine. Spectators connect to the game server's broadcast channel and receive the same state updates as players, with a slight delay for anti-cheating purposes. A replay file format (.sqr) stores compressed input sequences and can be shared or uploaded to a community replay site.

# 7. Map & Environment System

## 7.1 Map Types

| **Map Type**       | **Description**                                                           | **Strategic Characteristics**                                |
|--------------------|---------------------------------------------------------------------------|--------------------------------------------------------------|
| Forest Floor       | Classic rolling hills with trees, burrows, and mushroom platforms         | Balanced, lots of cover, natural chokepoints                 |
| Treetop Canopy     | Platforms suspended in tree branches, high fall risk                      | Vertical gameplay, knockback is lethal, ninja rope essential |
| City Park          | Benches, fountains, playground equipment, flat areas                      | Open sightlines, fewer hiding spots, sniper-friendly         |
| Underground Burrow | Caverns and tunnels, multiple levels, tight corridors                     | Close-quarters, drill/blowtorch valuable, limited airstrikes |
| Frozen Lake        | Ice terrain with slippery physics, thin breakable sections                | Slide mechanics, terrain breaks under fire, drowning risk    |
| Random/Procedural  | Algorithm-generated terrain from Perlin noise with guaranteed playability | Each match is unique, configurable density and complexity    |

## 7.2 Map Generation Pipeline

Procedural maps are generated from a seed number that ensures deterministic reproduction across all clients. The pipeline proceeds through several stages: base terrain shape generation via layered Perlin noise, cavern carving using cellular automata, spawn point placement with minimum distance constraints, object placement (crates, barrels, scenery) in valid locations, visual theming application (texture mapping based on selected biome), and finally collision mask extraction from the completed visual layer.

Hand-authored maps use imported PNG images where specific color channels encode terrain type (destructible vs. indestructible), spawn zones, and decoration layers. A map editor tool (stretch goal) would allow community creation and sharing of custom maps.

# 8. AI Opponents

Single-player and bot-fill modes require competent AI that scales across difficulty levels. The AI decision engine evaluates each possible action using a scoring function that weights: expected damage dealt, risk of self-damage, positional improvement, and strategic value (e.g., forcing enemies toward water).

| **Difficulty** | **Aiming Accuracy**                        | **Decision Quality**                                        | **Movement**                                       |
|----------------|--------------------------------------------|-------------------------------------------------------------|----------------------------------------------------|
| Easy           | Random within 25° of optimal               | Picks random valid weapon, basic targeting                  | Minimal, stays near spawn                          |
| Medium         | Random within 10° of optimal               | Selects appropriate weapon for situation, considers splash  | Uses movement to reach better positions            |
| Hard           | Within 3° of optimal, power calibrated     | Evaluates all weapons, considers knockback kills and combos | Uses ninja rope, seeks elevation advantage         |
| Insane         | Near-perfect aim with slight randomization | Multi-turn planning, bait strategies, optimal weapon usage  | Expert rope/jetpack movement, terrain manipulation |

# 9. Visual & Audio Design

## 9.1 Art Direction

The visual style targets a clean, colorful, slightly exaggerated cartoon aesthetic. Squirrel characters are expressive with large eyes and animated tails, clearly readable at game scale (~32–48px tall). Each squirrel team has a distinct color palette. Weapons are oversized and visually distinct to be identifiable at a glance. Explosions use layered particle effects: initial flash, expanding debris ring, smoke plume, and terrain crumble animation. The overall feel should evoke the playful chaos of Worms while being distinctly its own identity.

## 9.2 Animation Requirements

Squirrel characters require the following animation states: idle (breathing, tail twitch), walk/run, jump, aim (holding weapon, reticle visible), fire (weapon-specific recoil), take damage (hit reaction), knockback flight, fall, land, drown, burn, poison sick, victory dance, and death. Skeletal animation via Spine is recommended over spritesheet frame animation for smoother blending between states and easier creation of new skins that share the same rig.

## 9.3 Audio Design

Audio is critical for game feel. Each weapon needs distinct fire, flight (if applicable), and impact/explosion sounds. Environmental sounds include wind intensity, water lapping, bird ambience, and terrain crumble. Squirrel voices provide personality: squeaky taunts, pain yelps, victory chirps, and last-squirrel-standing bravado. A dynamic music system shifts between calm (planning phase), tense (timer running low), and dramatic (final squirrels alive) tracks.

# 10. Development Roadmap

Phase 1: Core Engine (Weeks 1–6)

| **Milestone**               | **Deliverables**                                                                | **Success Criteria**                                                                        |
|-----------------------------|---------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------|
| P1.1 - Project Scaffold     | Next.js app, PixiJS canvas integration, build pipeline, dev tooling             | Renders a PixiJS canvas inside Next.js page at 60fps                                        |
| P1.2 - Terrain System       | Destructible bitmap terrain, collision mask, edge detection, water zone         | Explosions carve terrain, physics bodies update, squirrels walk on surfaces                 |
| P1.3 - Physics Foundation   | Matter.js integration, gravity, wind vector, projectile trajectories            | Bazooka shot follows parabolic arc affected by wind                                         |
| P1.4 - Character Controller | Squirrel movement, jumping, facing direction, basic animation states            | Character walks on terrain, jumps, falls with gravity, takes fall damage                    |
| P1.5 - Turn System          | Turn state machine, timer, player switching, retreat timer                      | Two players alternate turns, timer counts down, turns auto-end                              |
| P1.6 - Basic Combat         | 3 weapons (bazooka, grenade, shotgun), aiming UI, power bar, damage calculation | Full turn cycle: aim, fire, projectile flight, explosion, terrain destruction, damage dealt |

Phase 2: Weapons & Polish (Weeks 7–12)

| **Milestone**            | **Deliverables**                                                     | **Success Criteria**                                                            |
|--------------------------|----------------------------------------------------------------------|---------------------------------------------------------------------------------|
| P2.1 - Full Arsenal      | All weapons from Section 5 implemented with unique physics and VFX   | Each weapon is mechanically distinct and functionally complete                  |
| P2.2 - Utility Tools     | Ninja rope, jetpack, parachute, teleport, blowtorch, drill, girder   | Ninja rope feels fluid, jetpack has fuel management, tools alter terrain        |
| P2.3 - Damage Model v2   | Full multi-factor damage calculation, knockback, status effects      | Damage varies visibly by distance, shielding, elevation; status effects persist |
| P2.4 - Aiming Refinement | Mouse aim mode, 1° fine-tune, trajectory preview, weapon-specific UI | Aiming feels precise and responsive across all input methods                    |
| P2.5 - Audio Pass        | All weapon SFX, environmental audio, squirrel voices, music system   | Audio enhances game feel, spatial audio works correctly                         |
| P2.6 - Visual Polish     | Particle effects, screen shake, damage numbers, UI animations        | Explosions feel impactful, hits are readable, UI is responsive                  |

Phase 3: Multiplayer & Maps (Weeks 13–18)

| **Milestone**           | **Deliverables**                                                      | **Success Criteria**                                                      |
|-------------------------|-----------------------------------------------------------------------|---------------------------------------------------------------------------|
| P3.1 - Networking Layer | WebSocket server, state sync, turn arbitration, reconnection          | Two remote players can complete a full match without desync               |
| P3.2 - Lobby System     | Room creation, invite codes, game settings configuration, matchmaking | Players can create/join rooms, configure rules, start matches             |
| P3.3 - Map System       | 6 map themes, procedural generation, map selection UI                 | Maps are visually distinct, procedural maps are playable, selection works |
| P3.4 - AI Opponents     | 4 difficulty levels, weapon selection logic, movement AI              | AI makes reasonable decisions, difficulty feels meaningfully different    |
| P3.5 - Replay System    | Input recording, deterministic replay, save/share replays             | Replays reproduce matches exactly, can be saved and loaded                |

Phase 4: Metagame & Launch (Weeks 19–24)

| **Milestone**         | **Deliverables**                                                   | **Success Criteria**                                                  |
|-----------------------|--------------------------------------------------------------------|-----------------------------------------------------------------------|
| P4.1 - Account System | Auth (Supabase), player profiles, stats tracking, match history    | Players can register, login, view their stats and history             |
| P4.2 - Progression    | XP system, level rewards, unlockable weapon schemes, achievements  | Players feel progression between matches, achievements are compelling |
| P4.3 - Cosmetics      | Character skins, hats, victory dances, gravestones, speech bubbles | Cosmetics are visible in-game, equippable from profile, purchasable   |
| P4.4 - Ranked Mode    | Seasonal rankings, ELO-based matchmaking, leaderboards             | Competitive players have meaningful ranking, matchmaking is fair      |
| P4.5 - Beta Testing   | Public beta, bug fixes, balance tuning, performance optimization   | Game runs smoothly on target hardware, major bugs fixed               |
| P4.6 - Launch         | Marketing site, launch event, social media, community Discord      | Game is publicly available, stable, and fun                           |

# 11. Performance Targets & Technical Constraints

| **Metric**      | **Target**                                       | **Notes**                                                                        |
|-----------------|--------------------------------------------------|----------------------------------------------------------------------------------|
| Frame Rate      | 60 FPS sustained                                 | Drop to 30 FPS acceptable during heavy particle effects only                     |
| Input Latency   | \< 16ms (1 frame)                                | Aiming must feel instant; no perceptible delay on input                          |
| Network Latency | \< 200ms round-trip acceptable                   | Turn-based nature is forgiving; input is validated, not predicted                |
| Map Size        | Up to 4096 x 2048px terrain bitmap               | Collision mask operates at 1:1 pixel resolution                                  |
| Max Players     | 4 teams, 8 squirrels per team (32 total)         | Physics scales linearly; particle budget per explosion may reduce at high counts |
| Bundle Size     | \< 5MB initial load, \< 20MB total with assets   | Lazy-load weapon VFX, map themes; critical path is game engine + first map       |
| Browser Support | Chrome 110+, Firefox 115+, Safari 16+, Edge 110+ | WebGL 2 required; graceful fallback message for unsupported browsers             |
| Memory          | \< 512MB total heap                              | Terrain bitmaps are primary consumer; texture atlasing critical                  |

# 12. Risk Register

| **Risk**                                      | **Likelihood** | **Impact** | **Mitigation**                                                                                                                 |
|-----------------------------------------------|----------------|------------|--------------------------------------------------------------------------------------------------------------------------------|
| Terrain destruction performance on large maps | Medium         | High       | Use WebGL shaders for bitmap manipulation instead of Canvas 2D; limit active particle count                                    |
| Physics determinism across browsers           | Medium         | High       | Use fixed-point arithmetic for critical calculations; server validates all outcomes                                            |
| Scope creep on weapon count                   | High           | Medium     | Ship Phase 2 with 15 core weapons; add remainder post-launch as content updates                                                |
| Multiplayer desync                            | Medium         | Critical   | Deterministic input replay model; server is authoritative; checksum validation per turn                                        |
| Mobile performance                            | Medium         | Medium     | Mobile is stretch goal; prioritize desktop experience; reduce particle budgets for mobile                                      |
| Art production bottleneck (solo dev)          | High           | High       | Use procedural generation where possible; commission freelance artists; consider AI-assisted sprite generation for prototyping |
| Ninja rope physics feel                       | Medium         | High       | Dedicate significant iteration time; reference Worms rope behavior frame-by-frame; community feedback early                    |

# 13. Open Questions & Decision Points

**Physics Engine Choice:** Matter.js is the default recommendation, but Rapier.js (Rust compiled to WASM) offers better performance and determinism at the cost of a more complex build pipeline. If deterministic multiplayer is a hard requirement, Rapier may be worth the investment.

**Game Server Hosting:** Fly.io provides edge-deployed persistent processes ideal for WebSocket game servers. Alternatives include Cloudflare Durable Objects (good for turn-based), Railway, or self-hosted on a VPS. PartyKit is another option that abstracts away server management for multiplayer rooms.

**Art Pipeline:** A solo developer will need to decide between hand-drawn sprites (highest quality, slowest), purchased asset packs (fast, generic), or AI-assisted generation with manual cleanup (experimental, medium quality). Spine licenses cost \$70–350 depending on tier.

**Monetization Timing:** Cosmetics infrastructure should be built into the architecture from the start (skin system, inventory, equip UI) but actual paid content can wait until post-launch when the player base is established.

**Mobile Support:** Touch controls for a Worms-style game are non-trivial. The recommendation is to design the input system with abstraction layers from day one, but defer mobile optimization to a post-launch phase.

*─── End of Document ───*
