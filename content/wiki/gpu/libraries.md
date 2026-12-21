---
title: "Three.js, Babylon.js or the raw API?"
weight: 70
---

Use a library unless the GPU work is itself the product. Three.js fits a 3D scene inside a web application; Babylon.js, a game or a WebXR (virtual- and augmented-reality) experience that wants physics, audio and visual editors built in; PlayCanvas, a team that builds scenes in a shared visual editor; deck.gl, maps and charts of large datasets. Each hides [WebGPU](/wiki/gpu/webgpu) and [WebGL](/wiki/gpu/webgl) behind one API and can fall back to WebGL 2 where WebGPU is missing, which a hand-written renderer has to do itself. Write raw WebGPU, with small helper libraries, when the work is a renderer of your own or a computation such as a simulation or a model's kernels, the GPU programs that do its arithmetic: there a scene graph, the tree of objects a library draws, adds nothing, and you need control of every buffer and every dispatch, the launch of a [compute shader](/wiki/gpu/webgpu/compute-shader), a GPU program that calculates rather than draws.

## Three.js

A general-purpose 3D library: one of two renderers draws a scene of meshes, cameras and materials, the objects holding the shaders a surface is drawn with. `WebGLRenderer` is still maintained and, in the manual's words, "the recommended choice for pure WebGL 2 applications", but no larger features are planned for it. `WebGPURenderer` uses WebGPU and falls back to a WebGL 2 backend on its own. Its materials are node materials, built from the Three.js Shading Language (TSL): shaders written as JavaScript function calls, which the renderer compiles to [WGSL](/wiki/gpu/webgpu/wgsl) (the WebGPU Shading Language) or to GLSL (the OpenGL Shading Language), whichever its backend needs. Compute shaders can be written in TSL too; this example from its documentation, which this wiki has not run, advances the x coordinate of a thousand points on the GPU:

```js
import { Fn, instancedArray, instanceIndex, deltaTime } from 'three/tsl';

const count = 1000;
const positionArray = instancedArray( count, 'vec3' );

// create a compute function

const computeShader = Fn( () => {

	const position = positionArray.element( instanceIndex );

	position.x.addAssign( deltaTime );

} )().compute( count );

//

renderer.compute( computeShader );
```

`instancedArray()` allocates a GPU buffer of `count` three-component vectors. `Fn()` turns the arrow function into a shader, which `.compute(count)` runs once per point, with `instanceIndex` as the point's index and `deltaTime` as the seconds since the last frame. `renderer` is a `WebGPURenderer`, and `renderer.compute()` dispatches the shader.

Moving an existing project costs a rewrite of its custom shaders. Materials built on `ShaderMaterial`, `RawShaderMaterial` or `onBeforeCompile()` do not work in `WebGPURenderer` and have to become node materials in TSL, and post-processing built on `EffectComposer` has to become TSL nodes too. On the WebGL 2 fallback, a TSL compute shader runs as a vertex shader, the kind that normally positions each point of a mesh, and [transform feedback](/wiki/gpu/webgl/gpgpu), a WebGL 2 feature, writes the shader's outputs into a buffer. Two things do not work there, the backend's code notes: dispatches laid out in two or three dimensions, and indirect dispatch, which reads launch sizes from a GPU buffer.

Start a new project on `WebGPURenderer`, where the manual says Three.js's own work now goes. The manual still calls it experimental (see [Status](#status)), so build the parts of the scene you depend on first, and stay on `WebGLRenderer` if one of them is missing or slower there. Leave an existing `WebGLRenderer` project with custom shaders where it is until a WebGPU feature, such as compute, is worth the rewrite.

## Babylon.js

A web 3D engine for games, product configurators and immersive WebXR experiences: a scene graph with Havok physics, an audio engine, a GUI layer, WebXR, an inspector and node-based editors for materials, geometry and particles. Its WebGL and WebGPU paths are maintained "side by side". `WebGPUEngine` stands in for the WebGL `Engine`, and its documentation says the only difference is that it starts asynchronously; `EngineFactory.CreateAsync()` creates a WebGPU engine where the browser supports one and a WebGL engine otherwise. Compute shaders, written in WGSL through the `ComputeShader` class, exist only on WebGPU, which `engine.getCaps().supportComputeShaders` reports, so a feature built on them needs a WebGL path of its own. Choose it when a game or WebXR experience wants those parts built in.

## PlayCanvas

An open-source engine under the MIT license, and a visual editor that runs in the browser, where a team builds scenes together in real time and publishes them as a link. `createGraphicsDevice()` with `deviceTypes: [pc.DEVICETYPE_WEBGPU]` prefers WebGPU and falls back to WebGL 2. Shaders are GLSL for WebGL and WGSL for WebGPU, and compute shaders run on WebGPU. Choose it when the team wants to build in that editor.

## Maps and large datasets: deck.gl

deck.gl visualizes large datasets by composing layers, such as points, paths, polygons, aggregated grids and map tiles, over maps or in 3D views. It runs on luma.gl, a GPU library whose API stays close to WebGPU's while also driving WebGL 2. A layer with custom shaders needs a WGSL version for WebGPU, and the Mapbox, MapLibre and Google Maps integrations default to WebGL 2 when they create their own device, to keep picking (finding the object under the pointer) synchronous, which WebGPU does not allow.

## Raw WebGPU with small helpers

When the GPU work is the product, a library's scene graph sits between you and what you need to choose: buffers, bind groups (the sets of resources a shader is given) and the size of each dispatch. Write WebGPU directly and take helpers for the tedious parts:

- **webgpu-utils** reads struct layouts out of WGSL source, so a buffer that a shader reads as a struct can be filled by field name, and loads images, canvases and video into textures with mipmaps, the smaller copies used for distant surfaces.
- **wgpu-matrix** is matrix math for WebGPU's conventions: its projection matrices map depth to 0 to 1, not WebGL's −1 to 1, in normalized device coordinates, the vertex shader's output position divided by its fourth component, w ([the rendering pipeline](/wiki/gpu/rendering-pipeline#conventions-that-differ-between-webgl-and-webgpu)); a 3×3 matrix is padded to 12 floats.
- **TypeGPU** lets you write shaders as TypeScript functions that it compiles to WGSL, gives buffers types that match the WGSL, and lets code drop to plain WebGPU at any point.

[Running a compute shader](/wiki/gpu/webgpu/compute-shader) and [drawing a triangle](/wiki/gpu/webgpu/first-triangle) show the raw API these build on.

## Status

As of December 2026, from each project's release notes unless noted:

- **Three.js** r188 (npm `three@0.188.0`), 21 December 2026 (UTC). Its manual calls `WebGPURenderer` "still in an experimental state although its maturity level has been greatly improved in the last years", and warns that some applications will meet "missing features or a better performance with `WebGLRenderer`".
- **Babylon.js** 9.40.0, 14 December 2026. WebGPU support since 5.0 (May 2022); its documentation keeps WebGL and WebGPU "side by side for the foreseeable future".
- **PlayCanvas** engine 2.25.0, 17 December 2026, which deprecated translating GLSL shaders to WGSL on WebGPU.
- **deck.gl** 9.4.2, 24 November 2026. Its What's New page says of 9.4 that "WebGPU support remains experimental and is not yet recommended for production". Version 10, released as a candidate on 18 December 2026 and targeted for the end of 2026, makes a standalone `Deck` prefer WebGPU and fall back to WebGL 2. **luma.gl** 10.0.6, 14 December 2026.
- **TypeGPU** 0.12.12, 26 November 2026, still before 1.0.
- **webgpu-utils** 2.1.1 (4 June 2026) and **wgpu-matrix** 3.4.2 (12 February 2026), from the npm registry: neither publishes release notes for these versions.
- Which browsers ship WebGPU: [WebGPU Status](/wiki/gpu/webgpu#status).

## Related

- [WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu): the choice of API underneath a library.
- [Porting WebGL to WebGPU](/wiki/gpu/webgpu/from-webgl): what changes when code moves from one API to the other.
- [Moving computation onto the GPU](/wiki/gpu/compute): work that suits the raw API.
- [Machine learning in the browser](/wiki/gpu/compute/machine-learning): runtimes that bring their own WebGPU kernels.

## Sources

- three.js, [WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer.html) in the manual, the [`WebGPURenderer` API page](https://threejs.org/docs/pages/WebGPURenderer.html), [README](https://github.com/mrdoob/three.js/blob/dev/README.md) and [Three.js Shading Language](https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language) wiki page, read 2026-12-20; [`src/renderers/webgl-fallback/WebGLBackend.js`](https://github.com/mrdoob/three.js/blob/dev/src/renderers/webgl-fallback/WebGLBackend.js), [`src/renderers/common/Renderer.js`](https://github.com/mrdoob/three.js/blob/dev/src/renderers/common/Renderer.js) (`compute()`), [`src/nodes/accessors/Arrays.js`](https://github.com/mrdoob/three.js/blob/dev/src/nodes/accessors/Arrays.js) (`instancedArray()`), [`src/nodes/utils/Timer.js`](https://github.com/mrdoob/three.js/blob/dev/src/nodes/utils/Timer.js) and [`src/nodes/core/NodeFrame.js`](https://github.com/mrdoob/three.js/blob/dev/src/nodes/core/NodeFrame.js) (`deltaTime`), read from the code, 2026-12-20; [release r188](https://github.com/mrdoob/three.js/releases/tag/r188)
- Babylon.js, [WebGPU Support](https://doc.babylonjs.com/setup/support/webGPU), [Compute Shaders](https://doc.babylonjs.com/features/featuresDeepDive/materials/shaders/computeShader) and [specifications](https://www.babylonjs.com/specifications/), read 2026-12-20; [`engineFactory.ts`](https://github.com/BabylonJS/Babylon.js/blob/master/packages/dev/core/src/Engines/engineFactory.ts), read from the code; [release 9.40.0](https://github.com/BabylonJS/Babylon.js/releases/tag/9.40.0)
- PlayCanvas, [Graphics](https://developer.playcanvas.com/user-manual/graphics/) and [PlayCanvas Editor](https://developer.playcanvas.com/user-manual/editor/) in the user manual, and the engine's [README](https://github.com/playcanvas/engine/blob/main/README.md), read 2026-12-20; [release v2.25.0](https://github.com/playcanvas/engine/releases/tag/v2.25.0)
- vis.gl, deck.gl [What's New](https://github.com/visgl/deck.gl/blob/master/docs/whats-new.md) and [WebGPU](https://github.com/visgl/deck.gl/blob/master/docs/developer-guide/webgpu.md) guide, luma.gl [README](https://github.com/visgl/luma.gl/blob/master/README.md) and [What's New](https://github.com/visgl/luma.gl/blob/master/docs/whats-new.md), read 2026-12-20; releases of [deck.gl](https://github.com/visgl/deck.gl/releases) and [luma.gl](https://github.com/visgl/luma.gl/releases)
- G. Tavares, [webgpu-utils README](https://github.com/greggman/webgpu-utils/blob/main/README.md) and [wgpu-matrix README](https://github.com/greggman/wgpu-matrix/blob/main/README.md); Software Mansion, [TypeGPU README](https://github.com/software-mansion/TypeGPU/blob/main/README.md) and [releases](https://github.com/software-mansion/TypeGPU/releases); read 2026-12-20
- npm registry entries for `three`, `webgpu-utils` and `wgpu-matrix`, read 2026-12-20
