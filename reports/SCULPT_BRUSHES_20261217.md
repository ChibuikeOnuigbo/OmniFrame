# Grab, Inflate and Deflate

17 December 2026 • Cycle 43

## Use the brushes

In the 3D workspace choose a cube, sphere, torus, plane or diamond and select **Sculpt**. Choose **Grab** and pull the surface. Start with a large radius to change the outline. Use **Inflate** to add volume to a curve and **Deflate** to taper it. Hold Shift for Smooth. Ctrl or Command reverses Raise and Carve, and reverses Inflate and Deflate. Use **Mirror X** to edit both sides of an object. Click the **Sculpt** heading to collapse the controls.

A Grab drag stays attached to the starting surface even outside the silhouette. Releasing the pointer ends one undo step. A click without movement leaves the mesh and undo history alone. The radius and strength sliders now show exact values. On shorter displays the transport moves clear of the panel. Small viewports reserve space below it.

The five primitives have fixed topology and a limit of 256 brush samples per object. A Grab drag uses one slot. Other brushes can add several samples in one stroke. Imported models and the assembled wheel remain outside this sculpt workflow. Save an editable project to keep the strokes. OBJ carries static geometry. Use this build or a later compatible one to open files containing the new brush modes.

## Implementation and references

I reviewed Blender 4.3.2's [Grab](https://github.com/blender/blender/blob/v4.3.2/source/blender/editors/sculpt_paint/brushes/grab.cc) and [Inflate](https://github.com/blender/blender/blob/v4.3.2/source/blender/editors/sculpt_paint/brushes/inflate.cc) brush sources for original-position weighting and displacement along surface normals. OmniFrame uses its own TypeScript implementation.

Grab saves the view plane, local anchor and inverse mesh transform at pointer down. Each move records the total local offset, capped at four units. A temporary copy of positions lets the live geometry update only the last Grab sample. Replacing preceding strokes or undoing requires reconstruction. Surface-normal brushes accumulate face normals from the current triangles before moving vertices. Vertices at the same original position share that displacement across texture seams. The saved brush list drives the viewport and geometry export.

## Measurements

Run `node qa/sculpt-grab-benchmark.mjs`. The benchmark reuses the same 192 preceding samples for every update. It discards eight warmups, times 64 more updates per shape and checks vertex equality for every sample. Times are medians in milliseconds on the cloud Linux CPU. They exclude input, React, GPU drawing and video decoding.

| Shape | Last Grab update | Replay all samples |
| --- | ---: | ---: |
| Sphere | 0.194 | 3.775 |
| Cube | 0.491 | 9.142 |
| Plane | 0.239 | 5.313 |
| Torus | 0.289 | 5.073 |
| Diamond | 0.077 | 2.392 |

## Verification

- `qa/sculpt-volume-unit.mjs` covers curved normals, inward and outward direction, symmetry, coincident edges, malformed offsets, 72 updates per primitive, buffer reuse and agreement with rebuilt geometry. All 21 selected unit suites passed, including the existing sculpt geometry, deformation, object transition rig, camera, preview and project validation suites.
- `qa/sculpt-brushes-e2e.mjs` drags a rotated, nonuniformly scaled sphere outside the viewport, checks a single undo and redo, exercises modifiers and checks Mirror X at 1366, 1200, 1024, 768 and 390 pixels. The downloaded OBJ changed on reset. Undo, save and reopen restored the same 227,725 bytes. The development server and built app passed.
- `qa/workbench-responsive-e2e.mjs` now exercises the editor's save and load operations, including a new project between them. The previous direct TypeScript import failed against the built app. Both builds passed the revised test. The menu, live bridge, depth overlap and local preview checks passed in production. Development checks also covered the original brush set, offline scene export, multi-section preview and camera preview.
- The production build, type check and 16 bundle checks passed. The source scan returned 269 findings below its failure threshold. The project-history audit ran with temporary output.
- Re-rendered six existing 3D transition cases, reviewed midpoint images and checked endpoints, controls, persistence and audio. The frame-sequence reel uses 30 fps. The separate real-time browser export contained only six distinct frames on software graphics. The fixed-rate path remains preferable on a slow system.

## Private example and desktop checks

**Corazon** uses a torus with six mirrored Grab edits followed by Inflate and Deflate. It includes two supplied media layers and three camera keys. The example was authored through the editor store and reopened in the built app. The fixed WebM export decoded to 96 distinct frames at 960 × 540 and 24 fps. The OBJ contained 1,225 finite vertices and 2,304 triangles. The captioned walkthrough replays the saved edits at intermediate strengths in the editor. Pointer gestures were checked separately. Media and binaries remain outside Git.

Both desktop packages used the same production web assets. All 25 Debian package checksums matched. I ran the extracted app under Linux on a virtual display, opened Corazon, enabled Mirror X and applied Grab, Inflate and Deflate. In a 294 × 163 region of the viewer, 8,536, 7,726 and 7,663 pixels changed respectively. One undo after each operation restored the region exactly.

The unsigned Windows x64 installer passed archive integrity checks. The extracted executable matched the build after accounting for the NSIS identifier, and the WebView2 loader matched. Both payloads matched 19 resource files. Linux inference tests exercised denoising and four segmentation models from each payload. Windows installation, signing, WebView2 execution, upgrades, removal and the target 8 GB laptop remain unverified.
