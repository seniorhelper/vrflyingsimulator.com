# VR Cockpit build contract (vrflyingsimulator.com only)

HARD RULE: work ONLY inside /home/claude/vrflyingsimulator.com, and ONLY in the files assigned to you.
Never touch any other website, repo or folder (Lap Planet, Low Tides, attackoftheaivr, SeatBreak, CouchCape,
worldvrmall, allofus.one and every other site are LOCKED). No git commit/push. No downloading images, models,
textures or sounds from anywhere: every asset is original and made in code (procedural CanvasTexture / geometry).
No "Claude"/AI attribution anywhere in files.

## Stack
- three.js r160, ES modules, no build step. Import map in /cockpit/index.html:
  `"three": "/vendor/three/three.module.js"`, `"three/addons/": "/vendor/three/addons/"`.
  Available addons: objects/Sky.js, environments/RoomEnvironment.js, geometries/RoundedBoxGeometry.js,
  utils/BufferGeometryUtils.js, webxr/VRButton.js (and the other files in /vendor/three/addons — check before importing).
- Target: Meta Quest 3 browser, WebXR immersive-vr with hand-tracking, 72 fps. Keep draw calls low
  (merge static geometry per material with BufferGeometryUtils.mergeGeometries), texture sizes ≤1024 (≤2048 for panel atlas),
  MeshStandardMaterial / MeshPhysicalMaterial (PBR). scene.environment is set by world.js (PMREM of sky) so metals reflect.
- Units meters. Three.js axes: +X right, +Y up, -Z forward (nose direction).

## Aircraft ids and cockpit families
| id | name on screen | family | primary control | throttles |
|---|---|---|---|---|
| c172 | 172-class Trainer | ga_single | yoke (single, left seat) | 1 push-pull + mixture |
| cub | Cub-class Taildragger | ga_stick | center stick | 1 lever on left wall |
| baron | Baron-class Twin | ga_twin | yoke | 2 throttle, 2 prop, 2 mixture |
| b737 | 737-class Airliner | boeing | Boeing yoke | 2 |
| a320 | A320-class Airliner | airbus | left side-stick | 2 (thrust levers w/ detents) |
| b787 | 787-class Dreamliner | boeing | Boeing yoke, HUD | 2 |
| b777 | 777-class Widebody | boeing | Boeing yoke | 2 |
| b747 | 747-class Jumbo | boeing | Boeing yoke | 4 |
| f16 | F-16-class Fighter | fighter_side | right side-stick | 1 (left console) |
| f18 | F/A-18-class Fighter | fighter_center | center stick | 2 (left console) |
| b2 | B-2-class Stealth Bomber | bomber | center stick | 4 |

## Cockpit frame
Cockpit group origin = pilot DESIGN EYE POINT (left seat for side-by-side cockpits). The pilot's head is placed there.
Seat cushion top ≈ y -0.72 (GA/airliner) / -0.80 (fighter, reclined seat), seat back behind z +0.25.
Main control grips must sit in natural reach of a seated person: yoke grips ≈ (±0.17, -0.38, -0.50) relative to eye,
side-stick grip ≈ (0.30, -0.45, -0.25) right side, throttle ≈ left hand (-0.25..-0.35, -0.42, -0.35) for fighters,
center pedestal throttles for airliners (x ≈ +0.35 from left-seat eye, y -0.45, z -0.45).

## Shared flight state (flight.js) – read-only for others
```
state = { pos:Vector3 (world), quat:Quaternion (world; -Z is nose), vel:Vector3 (m/s world),
  ias:kt, gs:kt, altFt, aglFt, vsFpm, hdg:deg 0-360, pitch:deg, roll:deg, aoa:deg, g, mach,
  eng:[{thr:0..1, n1:%, n2:%, rpm, egt, ff, running}], flaps:0..1, flapDeg, gear:0..1 (1 down), speedbrake:0..1,
  onGround:bool, stall:bool, crashed:bool, brakes:0..1, parkBrake:bool, ap:{on,alt,hdg,spd}, fuel:0..1, time:s }
inputs = { pitch:-1..1 (+ pull/nose up), roll:-1..1 (+ right), yaw:-1..1, throttle:[0..1 per engine],
  flaps:0..1 (detent position), gear:0|1, speedbrake:0..1, brakes:0..1, parkBrake:bool, trim:-1..1, ap:bool }
```

## Module APIs
### /cockpit/js/flight.js (helper C)
`export const PLANES` (id → spec: name, family, engines, mass, wingArea, thrust/power, vr, vref, vne/vmo, flap detents
[{deg,label}], gearRetract, ceiling, eyeHeightAboveGround on ground, stallSpeeds, mach limit, description)
`export function createFlight(id)` → `{ spec, state, inputs, step(dt, env), reset(startId) }`
env = `{ groundHeight(x,z), wind:Vector3, turbulence:0..1, density() }`. startIds: 'runway','final','air','cruise'.
Runways come from world: `env.runway = {start:Vector3, headingDeg, length, width, elev}`.
Fixed-step 120 Hz internally. Realistic but forgiving: no instant crash on a bounce; crashed only on real impact.

### /cockpit/js/instruments.js (helper C)
`export function createInstruments(id)` → `{ tex: {name: CanvasTexture}, update(state, inputs, dt) }`
Names by family: ga_* → 'six' (1024x512 six-pack + tach/engine strip), 'radio'; boeing/airbus → 'pfd','nd','eicas','mfd'
(each 512x512), 'mcp' (1024x128 display windows), 'hud' (transparent, 787 and fighters); fighter/bomber → 'hud','mfdL','mfdR','ufc'.
Real layouts (attitude, speed tape, altitude tape, VSI, heading, ND compass arc, N1/EGT gauges). Redraw ≤30 Hz, only changed textures.

### /cockpit/js/cockpits.js (helper A)
`export function buildCockpit(id, ctx)`; ctx = `{ THREE, tex: (name)=>Texture|null, renderer }` →
```
{ group:THREE.Group, controls:[Control], eye:Vector3 (0,0,0), update(state, inputs, dt) }
Control = { id, kind:'yoke'|'stick'|'lever'|'toggle'|'button'|'knob', label,
  grabPoints:[Vector3 cockpit-local], grabRadius:m,
  value, valueFromLocal(localPoint:Vector3, grabStartLocal, valueAtGrab) → new value,
  setValue(v) (moves the visual), detents?:[numbers], hand?:'left'|'right'|'any' }
```
yoke/stick value = {pitch, roll}; lever value 0..1; toggle/button value boolean (button: poke with index tip).
Control ids used by main.js to wire inputs: 'yoke' or 'stick' (pitch/roll), 'throttle1'..'throttle4' (or 'throttle' grabbing all),
'flaps','gear','speedbrake','parkbrake','ap','mixture1..', 'prop1..', 'trim'. Every visible switch that has no function
must not look like a fake button; prefer modeled-but-labeled real panels. update() animates visuals from state (gear lever,
flap lever, throttles following autothrottle, annunciator lights, rudder pedals from inputs.yaw).
Realism: real layouts per family (see research notes in your brief), PBR: anti-glare black panel (matte), Boeing gray,
Airbus blue-gray, military gunship gray, brushed/worn aluminum, rubber grips, leather/fabric seats, glass with reflections,
engraved white-backlit placard text (CanvasTexture labels), screen bezels with bevels, screws/knurling via normal-ish detail.
Include airframe visible from the seat: windshield frame/canopy, glareshield, nose, wing roots/struts (172 high wing), seat.

### /cockpit/js/pilot.js (helper B)
`export function createPilot(ctx)`; ctx = `{ THREE, renderer, scene }` →
```
{ group (body, add to cockpit group at eye origin), setOutfit(id), update(xrFrame, refSpace, rigToCockpit:Matrix4),
  hands:{ left:Hand, right:Hand } }
Hand = { visible:bool, tracked:bool, indexTip:Vector3, thumbTip:Vector3, palm:Vector3, palmNormal:Vector3 (all COCKPIT-LOCAL),
  pinch:bool, pinchStrength:0..1, grip:bool (fist/curl), gripStrength }
```
Gloved hands driven by the 25 XRHand joints (`frame.getJointPose(inputSource.hand.get(name), refSpace)`), rendered as
skinned or per-bone capsules: black leather gloves (PBR, roughness 0.45, subtle grain normal from canvas noise, seams, wrist strap with
velcro, knuckle padding). Forearms with sleeves to the elbow (IK guess from wrist + shoulder). Body seen when looking down: torso,
lap and legs on the seat in recliner pose, boots on the rudder pedals. Outfits: airline (navy jacket sleeves, white shirt cuff, 4-stripe
gold bars on cuff), GA (tan/khaki flight jacket), military (sage green Nomex CWU-27/P-style flight suit, harness, patches, G-suit legs on
fighters), bomber (sage green). Gloves: black leather for airline/GA, Nomex-style sage/tan option off; user wants BLACK LEATHER gloves.
Fallback when no hand tracking: hide hands.

### /cockpit/js/world.js (helper D)
`export function createWorld(ctx)`; ctx = `{ THREE, renderer, scene }` →
`{ groundHeight(x,z), runway:{start,headingDeg,length,width,elev}, update(camPos, dt, state), setTime(hours), setWeather(id), sunDir }`
Sets scene.environment (PMREM) and scene.background/sky, sun DirectionalLight + hemisphere, fog. Terrain: large heightfield with
procedural color/normal (fields, forest, mountains far), airport: 3,000 m runway with real markings (threshold piano keys, numbers, centerline,
touchdown zone, aiming point), taxiway, PAPI lights, approach lights, hangars/tower boxes. Cloud layer (instanced billboards or shader).
Performance first: single terrain mesh with LOD rings around camera or chunked; ≤150 draw calls total for world.

### /cockpit/js/main.js + /cockpit/index.html (lead – Opus)
Renderer, XR session (local-floor, hand-tracking), recliner calibration (recenter puts head at eye point), grab logic using Control API,
VR menus, desktop mouse/keyboard fallback.
