# GPU Programming — Writing Standard

These pages are for developers who write JavaScript and know programming in
general, arrive from a search engine on one page, and may never have
programmed a GPU. Do not explain JavaScript, promises or typed arrays. Do
explain every GPU term at its first use on each page, in the sentence that
uses it (`.claude/rules/wiki-voice.md`, test 3).

The section was requested as: "Write pages on WebGL and WebGPU and related
concepts. Write pages comparing them, best practices, and where the technology
is going as well as practical guides to using them. discuss how to push as
much computation onto the GPU. Include other topics I may have left out."

## One reader question per page

| Page | The reader's question |
| --- | --- |
| `_index.md` | What is GPU programming on the web, and which page answers my question? |
| `execution-model.md` | Why is a GPU fast at some work and slow at other work? What does it do with my shader? |
| `rendering-pipeline.md` | What happens between a draw call and pixels on the screen, and which stages do I program? |
| `webgl-or-webgpu.md` | Should a new project use WebGL or WebGPU, and what does each give me? |
| `webgpu/_index.md` | What is WebGPU, what are its objects, and where does it run? |
| `webgpu/first-triangle.md` | How do I get a WebGPU program drawing on a canvas? |
| `webgpu/compute-shader.md` | How do I run a computation on the GPU with WebGPU and get the result back? |
| `webgpu/wgsl.md` | What do I need to know to write WGSL, especially coming from GLSL? |
| `webgpu/best-practices.md` | What makes WebGPU code fast and robust? |
| `webgpu/debugging.md` | Something is wrong or slow in my WebGPU code: how do I find out what? |
| `webgpu/from-webgl.md` | I have WebGL code: what changes when I move it to WebGPU? |
| `webgpu/native.md` | Can I use WebGPU in Node, Deno or a native application, and how? |
| `webgl/_index.md` | What is WebGL, how does it work, and is it still worth using? |
| `webgl/first-triangle.md` | How do I get a WebGL 2 program drawing on a canvas? |
| `webgl/best-practices.md` | What makes WebGL code fast and robust? |
| `webgl/gpgpu.md` | How do I run general computation through WebGL, which has no compute shaders? |
| `compute/_index.md` | Which work belongs on the GPU, and how do I move as much of it there as possible? |
| `compute/data-transfer.md` | How do I get data onto the GPU and results back without stalling? |
| `compute/parallel-primitives.md` | How do I sum, prefix-sum, compact or sort an array on the GPU? |
| `compute/gpu-driven-rendering.md` | How do I move culling and draw submission from the CPU to the GPU? |
| `compute/machine-learning.md` | How do I run a neural network on the user's GPU from a web page? |
| `libraries.md` | Should I use Three.js, Babylon.js or another library instead of the raw API, and which? |
| `security.md` | What can a web page do with my GPU, and what stops it? |
| `future.md` | What is coming next for WebGL and WebGPU, and what should I plan for? |

The first paragraph of each page is the answer, not a definition of the
mechanism behind it. The rest follows the questions a cold reader asks next,
in the order they arise (`.claude/rules/wiki-voice.md`, "Write to the
reader's next question"). A page closes with `## Related` and `## Sources`.

## Procedures

`webgpu/first-triangle.md`, `webgpu/compute-shader.md` and
`webgl/first-triangle.md` are procedures, shaped like
`../ai/claude-accounts/switching.md`: what the reader will have at the end,
then numbered steps with complete code that pastes and runs, the why in a few
bullets, and pitfalls ordered by severity. A reader can follow one top to
bottom without opening another tab.

## Recommend one way

For each task, recommend one approach and say when it does not apply, rather
than surveying every approach. A fact earns its place only if the reader acts
on it or needs it to follow the page.

## Code is run, not recalled

- Every complete program on a page is copied from a sample in
  `scripts/gpu-probe/samples/` that ran under the harness in
  `scripts/gpu-probe/` (see its `README.md`): `dawn.mjs` for WebGPU without a
  canvas, `chrome.mjs` for anything with a canvas, and for WebGL.
- Lines of a sample that end in `// probe` exist only for the harness and are
  left off the page; every other line appears on the page as it is in the
  sample. A fragment is tested inside a sample that uses it.
- Samples are named after their page: `webgpu-first-triangle.html`,
  `compute-parallel-primitives-scan.mjs`.
- The harness runs on software adapters (SwiftShader in Chrome, lavapipe under
  Dawn). A run shows that code is valid and correct, never how fast it is: no
  timing from the harness goes on a page.
- A claim about behaviour (a validation rule, an error, a default limit) is
  checked against the specification's text or a run.
- JavaScript is ES-module style with top-level `await`. Shaders are WGSL for
  WebGPU and GLSL ES 3.00 for WebGL 2. No TypeScript, and no library in the
  guides.

## Quarantine what rots

- Browser support, browser and runtime version numbers, specification
  maturity, and which optional features browsers expose go only in a dated
  `## Status` section: `webgpu/_index.md#status` for WebGPU and
  `webgl/_index.md#status` for WebGL. Other pages link there instead of
  restating them.
- A page whose subject is a set of libraries or runtimes (`libraries.md`,
  `compute/machine-learning.md`, `webgpu/native.md`) keeps their versions in a
  dated `## Status` section of its own, last before `## Related`.
- `future.md` is about state that changes: it dates its claims ("as of
  December 2026") and names each proposal's stage as its source gives it.
- When one changes, grep the section for it.

## Examples

Where a page needs an example of work kept on the GPU, it uses the section's
particle simulation: positions and velocities in a storage buffer, advanced
each frame by a compute pass and drawn by a render pass that reads the same
buffer, so the CPU never touches a particle after the upload. Rendering pages
build on the triangle from the guides. A page whose subject brings its own
example (an array to sum, a model to run) uses that one.

## Vocabulary

- WebGPU's terms are the generic ones: *workgroup*, *invocation*, *subgroup*,
  *dispatch*, *pass*, *pipeline*, *bind group*, *storage buffer*, *uniform
  buffer*. A vendor's term is given once, glossed: *warp* (Nvidia),
  *wavefront* (AMD), *simdgroup* (Apple).
- *Single instruction, multiple data* is written in full: its four-letter
  acronym is registered for another meaning (`scripts/acronyms.txt`).
- *Nvidia*, not all capitals. *GPU memory*, not VRAM.
- *WebGL 1* and *WebGL 2*, with a space; *WebGL* alone means both.
- Sizes as the specification gives them, in bytes, with binary units
  (16,384 bytes is 16 KiB).

## Sources

- Primary sources first: the W3C WebGPU and WGSL specifications (say whether
  the Candidate Recommendation or the Editor's Draft), the Khronos WebGL
  specifications and extension registry, MDN, vendors' documentation, and
  papers. Posts by specification editors and implementers are good evidence of
  intent and history, and are named as such.
- External links go under `## Sources` with the date fetched, never in body
  text (`.claude/rules/kit/wiki-linking.md`).
- Every figure traces to a source or a run
  (`brain/friction/global-numbers-beyond-their-sources.md`).
