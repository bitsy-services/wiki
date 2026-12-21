---
title: "Machine learning in the browser"
weight: 40
---

To run a [neural network](/wiki/ai/neural-network) on the user's GPU, load it into a runtime that already has [WebGPU](/wiki/gpu/webgpu) kernels, the GPU programs that do a model's arithmetic, and choose a quantized version of the model, its weights stored in 4 or 8 bits, small enough for the device. Use ONNX Runtime Web for models in the Open Neural Network Exchange (ONNX) format, Transformers.js for models published on the Hugging Face Hub, and WebLLM for chat models where WebGPU can be required. Where WebGPU is missing, ONNX Runtime Web and Transformers.js run the same model on the CPU through WebAssembly; WebLLM cannot, so a chat model that must also run there goes in Transformers.js, as in the example below. Write your own [WebGPU Shading Language (WGSL)](/wiki/gpu/webgpu/wgsl) kernels only for a model no runtime can load.

## Pick the runtime by the model

| Runtime | Runs | On the GPU | Without WebGPU |
| --- | --- | --- | --- |
| ONNX Runtime Web | models in ONNX format | its WebGPU execution provider (backend), WGSL kernels for its operators | its WebAssembly execution provider |
| Transformers.js | Hugging Face models converted to ONNX, behind task pipelines such as `"text-generation"` | ONNX Runtime Web's WebGPU kernels | WebAssembly, its default in browsers |
| WebLLM | chat models compiled for it, behind an API shaped like OpenAI's chat completions | kernels compiled ahead of time for each model | nothing: it throws `WebGPUNotAvailableError` |

Where these runtimes fall back, it is to the CPU, not WebGL: ONNX Runtime Web's WebGL execution provider runs only some of ONNX's operators, where its WebAssembly one runs them all, and Transformers.js and WebLLM have no WebGL path. ONNX Runtime Web takes a list, `executionProviders: ['webgpu', 'wasm']`, tries each in order, and drops with a console warning any that cannot start. Transformers.js instead throws if asked for `"webgpu"` where `navigator.gpu` does not exist, so choose the device first. Its documentation's example, with the choice added (this wiki has run the choice, not the example):

```js
import { pipeline } from "@huggingface/transformers";

const device = (await navigator.gpu?.requestAdapter()) ? "webgpu" : "wasm";
const generator = await pipeline(
  "text-generation",
  "onnx-community/Qwen2.5-0.5B-Instruct",
  { dtype: "q4", device },
);
const messages = [
  { role: "system", content: "You are a helpful assistant." },
  { role: "user", content: "Tell me a funny joke." },
];
const output = await generator(messages, { max_new_tokens: 128 });
console.log(output[0].generated_text.at(-1).content);
```

The WebAssembly path uses several CPU threads only on a page that is cross-origin isolated, served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` ([why](/wiki/cs/cache-side-channels#the-clock)), and ONNX Runtime Web's guide advises 8-bit models there rather than 16-bit float ones, which it says CPUs do not support natively.

Running in the browser costs some speed, not most. WebLLM's authors compared it with MLC-LLM, the machine learning compilation library for large language models that compiles WebLLM's kernels, running natively with Metal kernels on the same MacBook Pro: for two 4-bit models, WebLLM generated replies at 71% and 80% of MLC-LLM's speed.

## What the runtime does on the GPU

A model is a graph of operations and the weights they use. The runtime uploads the weights once into storage buffers, GPU memory that kernels read and write, and runs each layer by dispatching, that is launching, WGSL kernels for matrix multiplications, [normalizations](/wiki/ai/neural-network/normalization), which rescale values to a standard size, and [attention](/wiki/ai/llm/attention). Attention lets each [token](/wiki/ai/llm/tokenization), one of the word pieces a language model reads and writes, take account of the tokens before it. The activations, the values passed from layer to layer, stay in GPU buffers between dispatches; if every operation has a GPU kernel, only the input and the output cross to the CPU. ONNX Runtime Web takes them from CPU memory and returns them there by default, and can keep them on the GPU as arrays backed by a `GPUBuffer`, which helps when one run's output feeds the next ([moving data between CPU and GPU](/wiki/gpu/compute/data-transfer)).

The kernel below computes one linear layer for one token, y = Wx. W is stored as 4-bit integers, eight to a 32-bit word: each integer holds 0 to 15, and the kernel subtracts 8 to get −8 to 7, then multiplies by a scale, a 32-bit float shared by each group of 32 weights. WebLLM's `q4f32_1` format packs weights the same way but subtracts 7. As in [running a compute shader](/wiki/gpu/webgpu/compute-shader), each `@binding` is a buffer attached from JavaScript, and each invocation, one run of the kernel, computes the element of y whose index is its `global_invocation_id.x`, its position in the whole dispatch. The invocations run in workgroups of 64, groups that can share memory:

```wgsl
// y = W x for one linear layer. W is stored as 4-bit integers, eight to a
// u32, with one f32 scale for every group of 32 weights. cols, the length
// of x, must be a multiple of 8.
@group(0) @binding(0) var<storage, read> packed: array<u32>;
@group(0) @binding(1) var<storage, read> scales: array<f32>;
@group(0) @binding(2) var<storage, read> x: array<f32>;
@group(0) @binding(3) var<storage, read_write> y: array<f32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x;
  let cols = arrayLength(&x);
  if (row >= arrayLength(&y)) { return; }
  var sum = 0.0;
  for (var c = 0u; c < cols; c += 8u) {
    let i = row * cols + c;
    let word = packed[i / 8u];
    let scale = scales[i / 32u];
    for (var k = 0u; k < 8u; k++) {
      let q = f32((word >> (4u * k)) & 0xfu) - 8.0; // -8 to 7
      sum += q * scale * x[c + k];
    }
  }
  y[row] = sum;
}
```

## Why generation speed is set by memory bandwidth

Producing one token runs every layer on a single vector, so every weight matrix is used the way this kernel uses it: each weight is read once per token, for one multiply and one add. The arithmetic finishes long before the weights arrive, so decoding, generating the reply token by token, is [limited by memory bandwidth](/wiki/ai/llm/training-vs-inference-parallelism) ([bandwidth versus arithmetic](/wiki/gpu/execution-model#bandwidth-versus-arithmetic)), and while tokens come one at a time and each uses every weight, none can take less time than the model's weight bytes divided by the GPU's memory bandwidth. At 32-bit precision the kernel would read 4 bytes per weight; packed, it reads 0.625, half a byte plus a 4-byte scale shared by 32 weights. That lowers the floor by a factor of 6.4, so quantization makes generation faster, not only the download smaller. Reading the prompt is the other regime: all its tokens pass through each layer together, and arithmetic is the limit. The [KV cache](/wiki/ai/llm/kv-cache), the keys and values kept for every earlier token, grows with the conversation and is read at every step as well.

## Size the model to the device

A parameter takes 4 bytes as a 32-bit float, 2 as a 16-bit float and about half a byte in a 4-bit format, before the KV cache and working buffers. WebLLM records what each of its models needs; with a 4,096-token [context](/wiki/ai/llm/context-length), the text the model can take into account at once, that is 879 MB for Llama 3.2 1B in its `q4f16_1` format (4-bit weights with 16-bit float scales and activations), 2,264 MB for Llama 3.2 3B and 5,001 MB for Llama 3.1 8B.

WebGPU does not report how much memory the GPU has. What a page can read are [limits](/wiki/gpu/webgpu#features-and-limits): by default a buffer may be at most 256 MiB (`maxBufferSize`) and a kernel may bind at most 128 MiB of one (`maxStorageBufferBindingSize`), so a larger weight matrix has to be split. Request the values of the adapter, WebGPU's handle on one GPU and its driver, when creating the device that will hold the buffers and run the kernels; WebLLM's runtime asks for 1 GiB of each limit and falls back to the defaults on an adapter with less. An adapter may offer no more than the defaults.

```js
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) throw new Error('No WebGPU adapter: load the WebAssembly build instead');

const optional = ['shader-f16', 'subgroups'];
const device = await adapter.requestDevice({
  requiredFeatures: optional.filter((name) => adapter.features.has(name)),
  requiredLimits: {
    maxBufferSize: adapter.limits.maxBufferSize,
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
  },
});
```

`shader-f16` lets WGSL compute with and store 16-bit floats, which halves the bytes of activations and scales. WebLLM publishes `q4f32` builds beside its `q4f16` ones for devices without it. `subgroups` lets a [subgroup](/wiki/gpu/execution-model#workgroups-and-subgroups), the invocations within a workgroup that the GPU runs together, share values and sum them without a round trip through workgroup memory, as the reductions inside matrix products and attention need; WebLLM builds each model's kernels with and without them.

Allocate the weights inside an out-of-memory error scope: a buffer the GPU cannot fit is reported there, not thrown. A device can also be lost partway through, which [debugging and profiling WebGPU](/wiki/gpu/webgpu/debugging#device-loss) covers. Either way, offer a smaller model:

```js
device.pushErrorScope('out-of-memory');
const weights = device.createBuffer({
  size: packedWeights.byteLength,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
});
if (await device.popErrorScope()) {
  throw new Error('Not enough GPU memory for this model: offer a smaller one');
}
device.queue.writeBuffer(weights, 0, packedWeights);
```

## Download once, keep it cached

The first visit downloads the model, up to gigabytes for a chat model. Transformers.js and WebLLM keep the files in the browser's Cache API by default; WebLLM can use IndexedDB or the origin private file system (OPFS) instead, a per-origin file store that workers can read synchronously. Each store is best-effort by default: under storage pressure the browser may delete it. `navigator.storage.persist()` asks to exempt the site, and the browser decides. Safari's tracking prevention also deletes such data after seven days of browser use without a click or tap on the site. Show download progress: Transformers.js reports it to a `progress_callback` passed to `pipeline()`, WebLLM to `initProgressCallback`. Run the model in a Web Worker, as Transformers.js's React tutorial does and WebLLM and ONNX Runtime Web support, so the page stays responsive.

## Neural processing units and WebNN

WebGPU reaches only the GPU. A neural processing unit (NPU), a processor built for neural-network arithmetic, is reachable through the Web Neural Network API (WebNN), which takes a whole graph of standard operations and lets the browser run it on the CPU, the GPU or an NPU. ONNX Runtime Web has a WebNN execution provider and Transformers.js accepts `device: "webnn"`; [Status](#status) says where WebNN can be tried.

## Writing your own kernels

A model whose operators no runtime supports needs compute shaders like the one above, the [reductions and scans](/wiki/gpu/compute/parallel-primitives) inside normalization and [softmax](/wiki/ai/llm/softmax-and-temperature), the step that turns scores into probabilities, and data kept on the GPU between dispatches.

## Status

As of December 2026, each from the project's own releases unless noted:

- **ONNX Runtime Web** 1.31.1, published 26 October 2026; ONNX Runtime 1.32.0 followed on 13 November without a new `onnxruntime-web` release on npm. Execution providers for WebGPU, WebAssembly, WebNN and WebGL, the last "in maintenance mode", in its README's words. Its guide to large models says it cannot run a model larger than 4 GB, the limit of 32-bit WebAssembly memory.
- **Transformers.js** 4.3.2, 28 October 2026. Version 4.3.0 (16 September 2026) enabled WebGPU on Safari 26 and later.
- **WebLLM** 0.2.89, 17 November 2026. WebGPU only.
- **WebNN** is a W3C Candidate Recommendation Draft (20 November 2026). No browser enables it by default, and no origin trial, a browser's scheme for letting registered sites try an unshipped feature, is running: Chrome switched its trial off on 27 March 2026 over release-blocking issues, and Edge's expired on 11 August 2026. To try it, use Chrome or Edge Canary with the "Enables WebNN API" flag (`web-machine-learning-neural-network`). In December 2025 Mozilla's position on it was positive; WebKit had given none.
- Which browsers ship WebGPU: [WebGPU Status](/wiki/gpu/webgpu#status).

## Related

- [Moving computation onto the GPU](/wiki/gpu/compute): which work belongs on the GPU, and how to keep it there.
- [Running a compute shader](/wiki/gpu/webgpu/compute-shader): dispatch a WGSL kernel and read the result back.
- [Reduce, scan and sort on the GPU](/wiki/gpu/compute/parallel-primitives): the building blocks inside softmax and normalization.
- [Training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism) and [the KV cache](/wiki/ai/llm/kv-cache): why decoding waits on memory.
- [Neural network](/wiki/ai/neural-network): what the weights and layers are.
- [Where WebGL and WebGPU are going](/wiki/gpu/future): WebNN and the WebGPU features still in progress.

## Sources

- ONNX Runtime, [Using the WebGPU Execution Provider](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html), [The 'env' flags and session options](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html), [Performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html) and [Working with large models](https://onnxruntime.ai/docs/tutorials/web/large-models.html), and the ONNX Runtime Web [README](https://github.com/microsoft/onnxruntime/blob/main/js/web/README.md) (operator coverage of the WebAssembly and WebGL backends), read 2026-12-20; [`js/common/lib/backend-impl.ts`](https://github.com/microsoft/onnxruntime/blob/main/js/common/lib/backend-impl.ts), read from the code, not run; [releases](https://github.com/microsoft/onnxruntime/releases) v1.31.1 and v1.32.0
- Hugging Face, Transformers.js guides [Running models on WebGPU](https://huggingface.co/docs/transformers.js/guides/webgpu) and [Using quantized models (dtypes)](https://huggingface.co/docs/transformers.js/guides/dtypes), and the tutorial [Building a React application](https://huggingface.co/docs/transformers.js/tutorials/react) (a pipeline created in a Web Worker, with a `progress_callback`), read 2026-12-20; [`src/backends/onnx.js`](https://github.com/huggingface/transformers.js/blob/main/packages/transformers/src/backends/onnx.js) and [`src/env.js`](https://github.com/huggingface/transformers.js/blob/main/packages/transformers/src/env.js), read from the code; [releases](https://github.com/huggingface/transformers.js/releases) 4.3.0 to 4.3.2
- WebLLM, [README](https://github.com/mlc-ai/web-llm/blob/main/README.md), [`src/config.ts`](https://github.com/mlc-ai/web-llm/blob/main/src/config.ts) and [`src/engine.ts`](https://github.com/mlc-ai/web-llm/blob/main/src/engine.ts), read 2026-12-20; [releases](https://github.com/mlc-ai/web-llm/releases) 0.2.83 to 0.2.89; [`web/src/webgpu.ts`](https://github.com/apache/tvm/blob/main/web/src/webgpu.ts) in the `apache/tvm` repository, the runtime WebLLM bundles, read from the code
- [Conversion log](https://huggingface.co/mlc-ai/Qwen2-1.5B-Instruct-q4f32_1-MLC/blob/main/logs.txt) of the WebLLM model `Qwen2-1.5B-Instruct-q4f32_1-MLC`, for the `q4f32_1` group-quantization parameters, and [`group_quantization.py`](https://github.com/mlc-ai/mlc-llm/blob/main/python/mlc_llm/quantization/group_quantization.py) and [`quantization.py`](https://github.com/mlc-ai/mlc-llm/blob/main/python/mlc_llm/quantization/quantization.py) in the `mlc-ai/mlc-llm` repository, read from the code, 2026-12-20, for how they are decoded and what `q4f16_1` stores; MLC LLM [README](https://github.com/mlc-ai/mlc-llm/blob/main/README.md), read 2026-12-20
- C. F. Ruan et al., [WebLLM: A High-Performance In-Browser LLM Inference Engine](https://arxiv.org/abs/2412.15803), arXiv:2412.15803v2 (13 April 2026), §2.3 and §3 with Table 1
- W3C, [WebGPU](https://www.w3.org/TR/webgpu/), Candidate Recommendation Draft of 16 November 2026: §3.6.2 limits, §4.3 `requestDevice()`, §22 errors, §25.11 `"shader-f16"` and §25.18 `"subgroups"`; [WGSL](https://www.w3.org/TR/WGSL/), Candidate Recommendation Draft of 28 November 2026, §15.5 subgroups
- W3C, [Web Neural Network API](https://www.w3.org/TR/webnn/), Candidate Recommendation Draft of 20 November 2026
- MDN, [Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [Origin private file system](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system) and [`StorageManager.persist()`](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist), read 2026-12-20
- blink-dev, [Intent to Experiment: WebNN](https://groups.google.com/a/chromium.org/g/blink-dev/c/5CWKSChYo98), messages of 19 December 2025 to 15 May 2026; [Chrome Platform Status: WebNN](https://chromestatus.com/feature/5176273954144256) and Microsoft Edge, [WebNN origin trial](https://developer.microsoft.com/microsoft-edge/origin-trials/trials/19857284-cf52-484b-8b09-8ca50ac9dccb), read 2026-12-20; WebNN documentation site, [WebNN Origin Trials Registration](https://webnn.io/en/learn/get-started/ot_registration) and [Installation](https://webnn.io/en/learn/get-started/installation) (source in [webnn-docs](https://github.com/webmachinelearning/webnn-docs)), read 2026-12-20
- npm registry entries for `onnxruntime-web`, `@huggingface/transformers` and `@mlc-ai/web-llm`, read 2026-12-20, for publication dates
- This wiki's runs of the samples `compute-machine-learning.mjs` and `compute-machine-learning-device.mjs` under Dawn and in headless Chrome on 20 December 2026, with the harness in the repository's `scripts/gpu-probe/`
