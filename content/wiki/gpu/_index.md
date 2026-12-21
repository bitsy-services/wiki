---
title: "GPU Programming"
weight: 21
bookCollapseSection: true
---

GPU programming is writing code for a graphics processing unit: small functions called shaders, which the GPU runs once for every vertex, pixel or array element, thousands of copies at a time, together with the code on the CPU that uploads the data, describes the work and submits it. A web page reaches the GPU through one of two browser APIs. WebGL is a JavaScript version of OpenGL ES, the variant of the OpenGL graphics API for phones and embedded devices, and treats the GPU as a machine for drawing triangles. WebGPU, its successor, is modelled on the native GPU APIs Vulkan, Metal and Direct3D 12 and treats the GPU as a parallel processor that can also draw: its compute shaders run any data-parallel work, not only drawing.

## Reading order

Two pages come first because every other page assumes them. [How a GPU runs code](/wiki/gpu/execution-model) explains why a GPU is fast at wide, uniform work and slow at narrow, branching work, which is the reason behind every performance rule later in the section. [The rendering pipeline](/wiki/gpu/rendering-pipeline) follows a draw call from vertices to pixels and marks the two stages a program writes.

[WebGL or WebGPU?](/wiki/gpu/webgl-or-webgpu) is the decision most readers arrive with. Its answer is to start new work on WebGPU and add a WebGL 2 path only where a project must run on devices or browsers that lack WebGPU.

[WebGPU](/wiki/gpu/webgpu) has a section of its own: what its objects are and where it runs, two step-by-step guides ([drawing a triangle](/wiki/gpu/webgpu/first-triangle) and [running a compute shader](/wiki/gpu/webgpu/compute-shader)), its shading language [WGSL](/wiki/gpu/webgpu/wgsl), and the pages for after the first program works: [best practices](/wiki/gpu/webgpu/best-practices), [debugging and profiling](/wiki/gpu/webgpu/debugging), [porting from WebGL](/wiki/gpu/webgpu/from-webgl) and [WebGPU outside the browser](/wiki/gpu/webgpu/native).

[WebGL](/wiki/gpu/webgl) gets the same treatment at a smaller scale, a [guide](/wiki/gpu/webgl/first-triangle) and [best practices](/wiki/gpu/webgl/best-practices), plus [computing with WebGL](/wiki/gpu/webgl/gpgpu): running general computation through a drawing API, as the web did before it had compute shaders.

[Moving computation onto the GPU](/wiki/gpu/compute) answers the question behind much of the section: which work belongs on the GPU, and how to keep it there. Its pages cover [moving data between CPU and GPU](/wiki/gpu/compute/data-transfer), the [parallel primitives](/wiki/gpu/compute/parallel-primitives) that larger algorithms are built from, [GPU-driven rendering](/wiki/gpu/compute/gpu-driven-rendering), which hands culling and draw submission to the GPU, and [machine learning in the browser](/wiki/gpu/compute/machine-learning).

Three pages close the section. [Three.js, Babylon.js or the raw API?](/wiki/gpu/libraries) is the choice between a library and writing directly against the API. [GPU security in the browser](/wiki/gpu/security) covers what stops a web page from misusing the GPU, and what still leaks. [Where WebGL and WebGPU are going](/wiki/gpu/future) covers what is coming and what to plan for.

## Where the boundaries fall

Native GPU programming belongs here too, whether in CUDA, Nvidia's platform for general-purpose GPU computing, or directly in Vulkan, Metal or Direct3D 12; so far the section covers it only as [WebGPU outside the browser](/wiki/gpu/webgpu/native).

[Web](/wiki/web) covers publishing: building a document and serving it to a browser. The GPU APIs belong to the application side of the browser, so they are here, as [WebRTC](/wiki/networking/webrtc) is in Networking.

[Computer Science](/wiki/cs) holds how a CPU executes code, from [out-of-order execution](/wiki/cs/speculative-execution/out-of-order-execution) to the [cache side channels](/wiki/cs/cache-side-channels) its caches open. The GPU's execution model is here instead, beside the code written against it, and [GPU security](/wiki/gpu/security) links back to the side-channel theory.

[AI](/wiki/ai) takes the models apart: [how a large language model works](/wiki/ai/llm), and why [generating text is limited by memory rather than arithmetic](/wiki/ai/llm/training-vs-inference-parallelism). Running a model on a visitor's GPU from a web page is here, in [machine learning in the browser](/wiki/gpu/compute/machine-learning).

[Security](/wiki/security) is about handling keys and credentials on a developer machine. What a web page can do with a GPU is a property of the GPU APIs, so it is covered here.

## Wiki Pages

{{< section >}}
