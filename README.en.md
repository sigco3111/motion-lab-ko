---
kind: tool
engine: three.js
---

# Motion Lab

Compare AI video with animated 3D rigs, inspect the joints from any angle and export the motion to Blender or Three.js. Motion Lab includes 40 matched performances, 11 playable characters and local Python tools for fitting new video to two human rigs.

![One pose on Sirocco’s dragon rig, with the surface on the left and the moving skeleton on the right](shots/cover.jpg)

## Try the demo

Start with **Wing bones** on Patch. The dragon freezes at frame 78. Drag the right pane to turn the rig while the original camera stays put. Double-click to restore the matched view. Turn off **Skeleton** and choose **Play** to fly the same character.

| Preset | What to try |
| --- | --- |
| Wing bones | Follow the joints out to the wing tips. Press J in Play to breathe fire and Space to take off. |
| Finger motion | Watch a gloved hand close and then extend two fingers at half speed. |
| Spider jump | Turn the camera to separate legs that overlap in the video. |
| Play wall flip | Watch Haze rebound from the wall. Press P to repeat the move or I to try the twisting flip. |

- **Side by side** keeps the two performances on one clock. A common crop follows some wide shots. The clip on the left comes from Kling 4.5 or Seedance 2.6. The right pane renders a skinned mesh in WebGL.
- **Free camera** uses the surface of the animated mesh to frame the body during a turn. Zoom and pan still work. Double-click to restore the original reference framing. If a shot shows two cameras together, select a single view to orbit.
- **Overlay**, **Wipe** and **Difference** reveal timing, silhouette, material and lighting changes. Difference includes every visible pixel, including backgrounds.
- **Source camera** switches between two recorded views on 11 of the 40 performances. Each pair depicts one generated performance. The geometry uses one pose per instant. Other takes have a single source camera.
- **Play** opens the arena for 25 of the 40 takes. The other 15 are in **Rig studies**. For these, Play runs the moving rig by itself and you can orbit with the mouse. Click the scene for keyboard focus. Use WASD to move, Shift for speed and the mouse to orbit. Try J for fire and Space to take off or land as Sirocco, K for Vigil’s overhead strike or U for Haze’s one-handed balance. The HUD shows the current bindings. Z freezes motion, X reveals the rig and C opens the cast. Touch controls are available.

The browser downloads one performance or arena at a time. A clean start requires a current WebGL 2 browser with MP4/H.264 playback and gzip stream support. Heavy meshes and shape keys can cost hundreds of megabytes after decompression. Use a desktop for detailed inspection.

## Run the source

The archive contains the prepared data and runnable browser code. Use Node 20 or later. Serving, exporting and the basic tests need no package install, network or API key.

```sh
node serve.cjs
```

Open [the local demo](http://127.0.0.1:4173/). Use `node serve.cjs 5000` to pick another port. A local HTTP server lets the player request byte ranges for video scrubbing. Frame links like [Sirocco at frame 78](http://127.0.0.1:4173/?take=sirocco-fire&frame=78&bones=1) pause on a specific pose. In the standalone version **Get rig** offers the matched take and, where available, the game library separately.

Open the take picker at the top to explore all **40 performances**. Search for [Star’s hand](http://127.0.0.1:4173/?take=star&frame=92&bones=1), [Vesper’s pirouette](http://127.0.0.1:4173/?take=pirouette&frame=78) or [Toki folding its wings](http://127.0.0.1:4173/?take=fold&angle=both&frame=45). The 15 clips labeled **Study only** have matched footage, an animated GLB and a free camera. Their moves have no corresponding arena control.

## What this owns

The hosted demo manages its own canvas, camera, playback clock and input. It shows completed animations. The local Python tools read video and write keyed rigs. You can run the examples with precomputed measurements, or install the optional tracking packages and fit a new human performance. A creature study includes a custom rig and authored motion. The human fitting scripts do not generate a rig for a new species.

## Use it in a game

Run the exporter in the source folder. It writes ordinary binary glTF with embedded textures and refuses to overwrite existing files.

```sh
node export.cjs list
node export.cjs study sirocco-fire exports
node export.cjs game Sirocco exports
```

**sirocco-fire-study.glb** gives you the timed performance. **Sirocco.glb** gives you the 17-action controller rig. **Sirocco-gaits.json** carries the extra timing and motion data. The GLBs work on their own in Blender. Toki’s feathers use colored materials. No separate texture pack is needed. Use the animation picker to switch clips. Account for units, rate and root motion when importing into another engine.

In a Three.js project, copy [examples/rig.mjs](examples/rig.mjs) and one exported GLB. Put the GLB in your public asset folder and call the helper with your existing scene.

```js
import {addRig} from './rig.mjs'

async function loadDragon(scene) {
  const dragon = await addRig(scene, '/Sirocco.glb')
  dragon.play('Idle', {loop: true})
  return dragon
}

// Once loaded, call dragon.update(deltaSeconds) once per frame.
// dragon.play('Fire') plays the body action once.
// dragon.seek(78 / 24) pauses the current action at a reference time.
// dragon.dispose() removes the object and releases its resources.
```

The helper attaches the object to your scene. Your app supplies the camera, lighting and render loop. Keep the mesh and clip together when moving between formats. Preserve shape-key tracks along with the bones. The browser assets use reduced textures and packed corrective shapes.

### What travels with each character

| Characters | Game GLB clips | Additional behavior |
| --- | ---: | --- |
| Sirocco | 17 | Ground, flight, takeoff, landing and attacks. Use `play/eyrie` for the animated fire jet and illumination. |
| Vigil | 25 | Locomotion, pivots, guard and sword actions. Trails, impact effects and hit timing live in `play/ossuary`. |
| Haze, exported as `Ninja` | 21 | The scarf uses its own guide and motion data. See `play/src/silk.js`. |
| Mira, Ash, Volt | 11 each | Locomotion, combat and a signature action per character. |
| Votive | 14 | The arena adds a procedural coat and wind. |
| Altai and Caldera | 13 and 14 | Each has two additional study motions in its separate signature file. |
| Nocturne and Bell Widow | 1 each | The GLB carries the signature move. The live controller places the eight legs during locomotion. |

There are 139 named game clips across those 11 GLBs, counting shared actions and transitions. Several motions also have a study version. Across the full library, 22 studies use Kling and 18 use Seedance. The 25 playable comparisons use 15 Kling and 10 Seedance clips. Haze is called `Ninja` and Bell Widow is called `Widow` in filenames. The game controllers retime actions, blend in and out and adapt contacts. Use a **study** for the reference timing.

## How we fit the footage

For the human studies we calibrated the image scale and viewpoint, measured landmarks and silhouettes, directed key poses and solved across the sequence with fixed bone lengths. The fit can combine learned joint detections, manual constraints, ground contact, contour distance and local texture features. We then inspected other angles, corrected weights and mesh deformations, and built separate movement and transition logic for play. The creatures use anatomy-specific rigs, pose work and solvers. Hidden limb paths, wing folding and secondary motion required judgment.

[Run the two fitting examples or try your own short human clip](fit/README.md). The supplied examples work with saved measurements. New footage can be measured locally with optional third-party models. The fitting scripts target the two included human templates. The browser demo plays finished studies.

![The side view exposes the error in a convincing front-only fit of Mira’s kick](shots/depth.jpg)

Frame 51 is the largest miss from the withheld camera. Across **all 121 frames**, the front-only fit averages **92.4%** silhouette overlap in front and **63.7%** from the side. Fitting both cameras yields **89.7%** in front and **90.2%** from the side. The second side score uses a camera that guided the solve. This is a comparison on one generated shot. Orthographic prompts can produce inconsistent anatomy and perspective. A high overlap score cannot establish 3D accuracy on its own.

## Project structure

- `dist/inspector/` holds the readable player, calibrated projections, skinning, corrective shapes, frame controls and streamed assets. `viewer/` holds source for the bundled renderer modules.
- `play/` holds the controllers, procedural animation, materials, camera, arena effects and synthesized audio. `dist/arena/` holds the browser bundles and local packs.
- `host/` and `build.cjs` connect the two modes, create the standalone controls and describe the Patch block. `dist/` contains all required runtime files. Keep it in source copies.
- `fit/` contains the exploratory fitting code and data. This distribution omits production work files, raw generation jobs, learned weights and account credentials.

For a host-only change run `node build.cjs`. To rebuild the renderer and controllers from the pinned dependencies use `npm ci`, then `npm run build`. Keep one copy of Three r170 in the scene. `node check.cjs` tests the manifests, assets, local media server and sample exports. `node check.cjs --all` also reconstructs every GLB and checks each file’s structure.

### Preparing camera motion

The reference view keeps its calibrated lens and original edges. The tips of Sirocco’s wings briefly leave the recorded image during takeoff. Rotate the rig to see the rest of the pose. For Vigil’s Toll, the stone hides the buried part of the blade. Wireframe exposes the full geometry.

When the camera turns, the viewer uses the 3D bounds of the current pose and its neighbors to allow room for the next action. To recalculate these after editing a study, install the build dependencies and run `node framing.mjs sirocco-fire`. Omit the ID for the full library. This updates `dist/inspector/clips.js` and the block metadata. The source video, GLBs and recorded lenses remain unchanged. New fits from the Python tools calculate their framing live.

## Credits

Made by blendi. Rehan’s [AnyMove](https://patch.gg/patch/anymove) inspired the animation experiments. Kevin Ngo’s [Nightglass Afterstrike](https://github.com/kevintngo/nightglass-afterstrike) inspired the earlier effects experiment. Motion Lab uses original characters and performances.

See [LICENSE](LICENSE) and [NOTICES.md](NOTICES.md) for licensing and dependencies.

