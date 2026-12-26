# 050 3D models

Status — Implemented

## Request

Assets can be 3D files, such as GLB, glTF and OBJ, and are looked at in a viewer like that of Sketchfab. It has orbit and first person navigation, a 3D view, a 2D view and both together, all channels of the materials, MatCap, wireframe in any color, vertex normals, a UV checker, X-ray, edges, a grid, automatic turning, parts that move apart by a chosen distance, a ball with the axes in the bottom right corner, and perspective or orthographic view.

## Who and why

People who collect models for a product and want to judge them, their materials and their UVs without another program. Editing models, comments on them and converting between formats are out of scope.

## Acceptance criteria

- [x] GLB, glTF, OBJ, FBX, STL, PLY, 3MF, DAE, USDZ and 3DS files up to 100 MiB are added like other assets, by choosing or dropping them. Draco, Meshopt and KTX2 are read.
- [x] A ZIP file with a model and its pictures, materials or buffers becomes one asset and is shown with all of them. What is missing is named.
- [x] The page of the asset shows the model. It is turned, moved and zoomed with mouse, touch and keyboard.
- [x] First person walks with W, A, S, D, goes up and down with E and Q, looks around by dragging, and has a speed.
- [x] The view shows the model, the UV layout on its textures, or both side by side. In 2D a material and a texture are chosen.
- [x] The surface shows the final picture, base color, metalness, roughness, specular, normal map, occlusion, emission, MatCap, vertex normals, a UV checker, X-ray, or nothing.
- [x] Wireframe, edges and normals as lines are laid over any surface, each in its own color.
- [x] Parts move apart with a slider, to all sides or along one axis. A model of one piece is split into its loose parts.
- [x] The ball in the bottom right corner shows the axes, turns the view when dragged, and jumps to a side when one is clicked.
- [x] Perspective and orthographic view, a grid, automatic turning with a speed, background, light, animations, full screen, and a picture of the view.
- [x] Large files do not slow down lists, and are kept in recovery files and on other installations.
- [x] Models cannot load anything from other sites or run code.
- [x] Everything can be used with the keyboard and has a name for screen readers.

## Decisions and open questions

- three.js (MIT) reads and draws the models. It is loaded only when a model is opened.
- Models are kept as they were uploaded, also as ZIP. Nothing is converted.
- Old materials (Phong, Lambert) are shown with the metalness and roughness that come closest.
- Models fetched from a web address have up to 20 MiB, those that agents save up to 2 MiB.
- Open: small pictures of models in lists, CAD files such as STEP, notes on a place of a model.

## Verification

- `bun test ./tests/models.test.mjs`: types by content, archives, how files are found, loose parts, edges.
- `node tests/models.mjs`: upload in parts, refused parts and sizes, access of others, recovery, removal. Also runs on the executable.
- `node tests/sync.mjs`: models through S3 and, without S3, PostgreSQL.
- `node smoke.mjs`: `model-smoke.mjs` compares pictures of all surfaces, lines, parts, cameras and controls, reads GLB, Meshopt, STL, OBJ and glTF in a ZIP file, starts the Draco and KTX2 decoders under the security policy, and checks that a model cannot ask for an address.
- `npm run check`: loose parts and edges of 977,000 triangles have speed limits.
- By hand with public samples, which are not in the repository: Draco, KTX2, FBX with animation, PLY, 3MF, DAE, USDZ, 3DS and OBJ with MTL. A model of 532,000 triangles opened in 0.1 to 0.2 seconds on a local server, and turned with edges at 60 frames per second. A file of 100 MiB was uploaded in 0.4 seconds on the same computer, and other requests waited for at most 20 ms.

Gaps: touch was not tried on a device, and walking needs a keyboard. FBX, PLY, 3MF, DAE, USDZ and 3DS have no automatic test, because nothing here can write them. Edges and normals of moving meshes are only shown while the animation is stopped.

## Learned

- The loader for KTX2 does not take over the rules of the loader that calls it. Without a manager of its own, a model could make the page ask for any address of this server.
- Basis Universal builds its bindings from text at runtime. They are replaced at build time, so that the policy needs no `unsafe-eval`.
- The builder adds checksums only to the first scripts, so `scripts/integrity.mjs` lists those of the others.
