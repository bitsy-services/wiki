---
title: "The Token Bottleneck"
weight: 10
---

Between one step of text generation and the next, a standard transformer, the architecture behind current language models, hands back to its own input a single [token](/wiki/ai/llm/tokenization): one entry from its [vocabulary](/wiki/ai/llm/glossary), the fixed list of text chunks it reads and writes. A token is one integer, so it carries at most log2 of the vocabulary size in bits, 15.6 bits for GPT-2's 50,257 entries. The [row](/wiki/ai/llm/glossary) it was sampled from, the list of numbers the model computed for that position, is 768 numbers wide in GPT-2 small, 12,288 bits at 16-bit precision, and it is discarded. The model also keeps a cache of its earlier work, but the cache only lets later positions read earlier ones at the same depth. The sampled token is the one result that travels from the last of the model's [blocks](/wiki/ai/llm/glossary), the 12 stages each row passes through in GPT-2 small, back to the first. One pass through the blocks can chain only a bounded number of dependent steps, so longer reasoning has to be written out as a chain of thought, the reasoning text a model produces before its answer, and come back through this channel one token and one full pass at a time. That narrow channel is the token bottleneck. A model reasoning outside tokens would hand the next step a wider input, such as the whole row, keeping what sampling discards and doing more dependent steps per written token.

## What crosses from one step to the next

Each step runs the newest position's row rightward through every block. At the right edge the [unembedding](/wiki/ai/llm/unembedding-and-logits) turns the final row into [logits](/wiki/ai/llm/unembedding-and-logits), one score per vocabulary entry, and [sampling](/wiki/ai/llm/sampling-strategies) picks one entry. That token is appended to the text and re-enters at the left edge as a lookup in the [embedding](/wiki/ai/llm/embeddings) table: token 3797 becomes row 3797 of the table, so what arrives at the left edge is fixed entirely by which entry was picked.

```text
                          depth →
                 block 0      block 1    …    block 11
pos 0  "The"  ─▶ [row] ─────▶ [row] ──── … ──▶ [row]
                   │            │                │      keys and values of
                   ▼            ▼                ▼      earlier rows: read by
pos 1  " cat" ─▶ [row] ─────▶ [row] ──── … ──▶ [row]    later rows, in the
                   │            │                │      same block only
                   ▼            ▼                ▼
pos 2  " sat" ─▶ [row] ─────▶ [row] ──── … ──▶ [row] ─▶ logits ─▶ sample
                                                                     │
         ┌────────── one integer, at most 15.6 bits ◀────────────────┘
         ▼
pos 3  " on"  ─▶ [row] ─────▶ …
  │
  ▼ sequence
```

The other data that crosses steps is the [KV cache](/wiki/ai/llm/kv-cache). [Attention](/wiki/ai/llm/attention) is the part of each block that lets a position read earlier positions, and for every earlier position and every block the cache keeps the key and value vectors that attention computed there, so they need not be recomputed. In GPT-2 small that is 2 × 12 × 768 = 18,432 numbers per token. It is large, and it adds no route back. Attention in a block reads the keys and values that earlier positions computed in that same block, so information moves down the sequence and rightward through the blocks, never from block 11 of one position into block 0 of a later one; Merrill and Sabharwal's formal definition of a transformer spells this out. Every number in the cache is also a fixed function of the tokens so far. A row depends only on itself and the rows above it (the [causal mask](/wiki/ai/llm/causal-mask)), so the cache can always be rebuilt from the tokens, and greedy generation, which always takes the most likely token, produces identical tokens with and without it. Merrill and Sabharwal use this in a proof, simulating a transformer while storing only the tokens it has generated.

In a standard transformer, then, the sampled token is the only path from the right edge back to the left edge. Wang et al. (2026), who proposed the full-bandwidth transformer, state it in one line: "only the sampled token returns to the bottom of the stack, while the top-layer hidden state is discarded." Papers draw the blocks stacked vertically, so the bottom of the stack is the left edge in this wiki's drawings.

## How much one token can carry

A token is one choice among V vocabulary entries, so it carries at most log2 V bits, and reaches that ceiling only when every entry is equally likely. The logarithm means vocabulary size barely moves the ceiling: doubling the vocabulary adds one bit, and the vocabularies of 128,000 entries and more that [newer models use](/wiki/ai/llm/gpt-2) reach about 17 bits.

*AI 2027*, a scenario published on 3 April 2025 by Daniel Kokotajlo, Scott Alexander, Thomas Larsen, Eli Lifland and Romeo Dean, supposes a vocabulary of about 100,000 and says each token "contains" 16.6 bits, "around the size of a single floating point number (assuming training in FP16)". That figure is the ceiling for such a vocabulary.

Text that reads as ordinary language uses a fraction of the ceiling. On WikiText, a corpus of Wikipedia articles, GPT-2 small's [loss](/wiki/ai/llm/perplexity), its average surprise at each next token, is about 3.28 in natural-log units, or 4.7 bits per token. By that estimate, prose a person can read spends about 4.7 of the 15.6 bits the channel could hold. Whether a model's own reasoning text carries extra information in its choice of words is the subject of [chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift).

## Against what the model computed

The row a token is sampled from is [`d_model`](/wiki/ai/llm/glossary) numbers wide, 768 in GPT-2 small. At 16-bit precision that is 12,288 raw bits, 787 times the token's ceiling; at 32-bit precision it is 24,576 bits, 1,574 times. *AI 2027* compares the token with the [residual stream](/wiki/ai/llm/residual-stream), the running sum that each block adds its output to and that forms the row, which it says holds "thousands of floating point numbers"; passing it back would mean "potentially transmitting over 1,000 times more information." For GPT-2 small the ratio passes 1,000 only at 32-bit precision.

All of these ratios compare raw storage. No source cited here measures how much of a row's bits the next step could use.

## Why the route back limits depth

A forward pass, one run of a row through every block, is a fixed number of blocks deep: 12 in GPT-2 small. Inside a block many operations run side by side, but only a bounded number can run one after another, each using the previous one's result. A result that block 11 computes cannot reach block 0 until the next step, and then only as much of it as fits in the sampled token. A chain of dependent steps longer than one pass allows must be written out, one token per pass.

Li, Liu, Zhou and Ma (2024) describe writing the token back as the act that "resets the 'depth' of the intermediate output in the circuit to 0", and summarise the consequence: "without CoT, the number of serial computations conducted by the transformer is bounded by the depth (which is considered as a fixed constant for this work), whereas with *T* intermediate steps, the number of serial computations possible is boosted to *T*." Feng et al. (2023) state it as circuit depth, for a model whose outputs are looped back to its input: "The dependency between output tokens leads to a significantly deeper circuit with depth proportional to the length of the CoT solution."

"Bounded by the depth" means proportional to the number of blocks, since each block is itself many dependent operations. Brown-Cohen, Lindner and Shah (2026) turned the count into a measure, [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): for a standard transformer it grows in proportion to the number of blocks and only logarithmically with context length and row width, and feeding the model's hidden state back in place of tokens multiplies it by the number of unwritten steps. Steps of written human reasoning are a different unit again: the multiplication results below include a 12-block model doing in one pass what its written chain of thought spreads over far more than 12 steps.

## What has been proved

The theory papers behind the limit relate a transformer to circuits, networks of simple logic or arithmetic gates, and ask which problems it can solve as the input length *n* grows without bound. Their results use two complexity classes, defined in Li et al.'s preliminaries. NC1 is the set of problems solved by circuits of polynomial size whose depth grows with the logarithm of *n*, built from gates with two inputs. TC0 allows only constant depth and polynomial size, with AND, OR, NOT and majority gates taking any number of inputs, which Li et al. describe as computing those functions "efficiently in parallel". TC0 is contained in NC1. Composing permutations of five or more items, tracking the state of an automaton, graph connectivity and evaluating a Boolean formula are believed to lie outside TC0.

| Paper | Without a chain of thought | With a chain of thought of *T* tokens | Conditions |
| --- | --- | --- | --- |
| Merrill & Sabharwal, ICLR 2024 | only problems in TC0 | *T* growing like log *n*: little more; *T* linear in *n*: every regular language, the patterns a finite automaton recognises; *T* polynomial in *n*: exactly the problems solvable in polynomial time | numeric precision growing like log *n*; the lower bounds assume idealised attention, a position that cannot attend to itself, and a slight generalisation of the usual placement of normalisation |
| Li, Liu, Zhou & Ma, ICLR 2024 | at constant precision, AC0, a smaller class that cannot compute parity | anything a Boolean circuit of *T* gates computes, writing one gate's output per token | constant precision, row width growing like log *n*, and a different set of weights allowed for each input length |
| Feng et al., NeurIPS 2023 | cannot output the value of an arithmetic expression or the solution of a linear system unless model size grows faster than any polynomial in *n* | a model of constant width and depth (5 blocks for arithmetic, 4 for equations) can, by writing out the derivation | arithmetic modulo a prime; precision growing like log *n*; parameter values may grow polynomially in *n* |

Every "cannot" in the table rests on separations that are widely believed and unproven, chiefly that TC0 is smaller than NC1. Under that conjecture Li et al. show that composing permutations of five items needs a chain of thought: a constant-depth transformer solves it with *n* chain-of-thought tokens, and no constant-depth transformer of polynomial width at logarithmic precision solves it without them.

The results are asymptotic. A fixed depth still handles bounded inputs: Merrill and Sabharwal (2025) show that a transformer of depth *d* can solve these problems "up to bounded context lengths of 2^O(d)", so depth that grows with the logarithm of the input length is enough for state tracking and graph connectivity. And the theorems concern what a transformer can express, which is a different question from what training finds; Merrill and Sabharwal write that their lower bounds "do not directly imply transformers can learn to use intermediate steps effectively."

Li et al.'s construction also shows how narrow the channel may be. Writing one gate's output, a single bit, per token is enough to reproduce any circuit one gate at a time. The narrowness sets how many tokens a computation takes, and the cost of that is under [What the narrow channel costs](#what-the-narrow-channel-costs).

[Filler tokens](/wiki/ai/neuralese/filler-tokens), such as a row of dots placed after a question, give a model extra positions to compute in without feeding back any result of its own. Pfau, Merrill and Bowman (2024) note that "transformers remain in TC0 with even a polynomial number of filler tokens": filler adds room for parallel computation and no depth.

## What experiments show

Small transformers trained on synthetic tasks show the predicted split:

- Li et al. trained models from scratch, with rows 512 wide and 8 attention heads at several depths, to compose sequences of permutations of five items. Without a chain of thought, accuracy stayed near 20%, "no better than randomly guessing a number between 1 and 5"; with one, they solved the task. Their chain-of-thought accuracy was scored with the correct chain supplied as input.
- Feng et al. trained models with rows 256 wide and 4 heads on arithmetic expressions, linear equations, longest increasing subsequence and edit distance. Answering directly "always fails (accuracy mostly below 60%)", including at 5 blocks deep; models 3 blocks deep that wrote a chain of thought were almost perfect, over chains around 500 tokens long.
- Deng et al. (2023) fine-tuned GPT-2 small, medium and large, with 12, 24 and 36 blocks, on 5-by-5-digit multiplication. Answering directly, they scored 0.01, 0.02 and 0.01 exact-match accuracy; with an explicit chain of thought, 1.00, 1.00 and 0.99, at about a seventh of the speed.

These results carry a qualifier. Deng, Choi and Shieber (2024) removed the chain-of-thought tokens gradually during fine-tuning, and GPT-2 small then answered 9-by-9 multiplication with no written steps at 0.99 accuracy, "despite having only 12 layers, far fewer than the number of reasoning steps in the CoT". Multiplication, parity and majority lie inside TC0 when precision grows with the input, so their failures without a chain of thought are not explained by that depth bound alone. Amiri Bavandpour et al. (2025) note that "transformers need scratchpads even for many problems in TC0, such as Parity or Multiplication, challenging optimistic bounds derived from circuit complexity." A model that fails without tokens may have hit a depth limit, or may have been trained in a way that never found the shallow solution.

Measurements of frontier models with their reasoning switched off are on [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth).

## What the narrow channel costs

Writing tokens restores depth, but each pass hands on at most about 16 bits, so a long dependent computation needs many tokens, and each token costs a full forward pass. A short chain adds little. Merrill and Sabharwal (2024) find that a number of steps logarithmic in the input length pushes "the limits of standard transformers only slightly", and their 2025 paper shows such chains stay inside TC0. Li et al. give the reason: a circuit can try every possible chain of *T* tokens side by side and keep the consistent one, and with a finite vocabulary that costs a circuit exponentially larger in *T*, which stays polynomial while *T* grows like log *n*. A token is one of finitely many values, so a short chain has few possible values to try.

Lower bounds from 2025 and 2026 show that some tasks need chains at least as long as their input:

- Amiri Bavandpour, Huang, Rofin and Hahn (ICML 2025) prove that chains for parity, multiplication, median and graph reachability "need to scale at least linearly in the size of the original problem", in a model of attention in which each head attends to one position. The bounds carry over to ordinary transformers at fixed numeric precision, and they hold in the worst case. Reasoning traces from DeepSeek R1 and o1-mini that reached correct answers grew at least linearly on parity, multiplication and median, and R1 counted every one for parity and used "the naive quadratic algorithm" for multiplication.
- Tomlinson, Schnabel, Swaminathan and Neville (accepted to ICML 2026) prove that majority, triplet matching and graph reachability each require a number of reasoning tokens proportional to the input size. Their model, the bounded attention prefix oracle, abstracts how much information one forward pass can move across a split of its input. GPT-5.2's reasoning tokens grew linearly with problem size on all three tasks while its accuracy stayed near perfect. The paper calls its premise a bottleneck too, meaning "the amount of information a transformer can accurately process while producing a single token"; that limit inside one pass is what makes the tokens necessary in the first place.

## What sampling throws away

[Softmax](/wiki/ai/llm/softmax-and-temperature) turns the logits into a probability for every vocabulary entry, and sampling keeps one. Zhuang et al. (2025) state the loss as the motivation for their method: a model "samples a discrete token, and then discards the distribution, passing only the sampled token as new input", which "forces the model to commit to a single path in its reasoning". The distribution is computed from the row and holds no more than the row does; what sampling destroys is the record of which alternatives the model had not ruled out.

Attempts to keep the alternatives have mixed results:

- Soft Thinking and Mixture of Inputs (both 2025) feed back a probability-weighted mix of token embeddings in place of one token, without retraining. Testing three 32-billion-parameter reasoning models, Wu et al. (2025) found that models given such inputs "behave as single-threaded reasoners", relying mostly on the most probable token, and that plain Soft Thinking did worse than ordinary sampling.
- Coconut (Hao et al.) feeds the last row itself back as the next input. On ProsQA, a synthetic graph-search task, with GPT-2, the authors report that one such row "can encode multiple alternative next reasoning steps", like a breadth-first search. They read this by forcing the model to write out its next step, and 2026 studies found fine-tuned Coconut models often do not need their fed-back rows on such tasks.
- Zhu et al. (NeurIPS 2025) proved that a two-block transformer with *D* fed-back rows solves graph reachability, where *D* is the graph's diameter, against O(*n*²) steps for the best known construction with written tokens. No lower bound yet shows written tokens need that many.
- Rizvi-Martel, Rabusseau and Mosbach (2026) found several alternatives held at once only in models trained from scratch; in training-free and fine-tuned models the superposition "either collapses or is not used at all".

Whether a model uses a wider channel depends on how it was trained; [continuous thought](/wiki/ai/neuralese/continuous-thought) covers the methods and the evidence.

## Ways around the bottleneck

The methods that widen or bypass the channel all add latent computation, computed in the hidden states and never written out as tokens.

- One family feeds the row back. *AI 2027* calls this [neuralese](/wiki/ai/neuralese), the vectors a network passes to itself in place of words, and has a fictional lab adopt it in March 2027. Coconut, described above, feeds the row back in place of a token. The full-bandwidth transformer of Wang et al. (2026) keeps the tokens and adds the row beside them: at each step the previous final row is merged with the sampled token's embedding through a gated linear unit, a layer whose learned gate scales how much of each input passes through. [Continuous thought](/wiki/ai/neuralese/continuous-thought) covers these.
- The other adds depth instead of tokens. A looped transformer runs some of its blocks several times for each token ([recurrent depth](/wiki/ai/neuralese/recurrent-depth)). Saunshi, Dikkala, Li, Kumar and Reddi (2025) proved that there exists a looped transformer, about as deep as a given transformer, that can reproduce *m* steps of that transformer's chain of thought by looping *m* times, provided *m* placeholder tokens are appended to its input and it is a constant amount wider. Merrill and Sabharwal's 2025 results show "that depth scaling is more efficient than scaling width or chain-of-thought steps" for state tracking and graph connectivity.

[Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist) covers what these methods cost, and which released models use them is recorded, with dates, under [Status](/wiki/ai/neuralese#status). Widening the channel also weakens the reason a model's written reasoning can be read as a record of its computation, the subject of [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring).

## Related

- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how many dependent steps one pass allows, by what definition, and what has been measured on deployed models.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): extra positions without new content, which add room and no depth.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): feeding the row back in place of a token.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): running blocks again for each token.
- [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist): what widening the channel costs to train.
- [Sampling strategies](/wiki/ai/llm/sampling-strategies): how the one token is chosen.
- [The KV cache](/wiki/ai/llm/kv-cache): what crosses steps sideways, and why it is safe to keep.
- [Depth and width](/wiki/ai/neural-network/depth-and-width#what-depth-buys-composition): what a network's depth buys in general.
- [Training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism): why generation runs one token per pass.

## Sources

- Kokotajlo, Alexander, Larsen, Lifland & Dean, [AI 2027](https://ai-2027.com/), scenario published 3 April 2025; the neuralese box in its March 2027 section
- Merrill & Sabharwal, [The Expressive Power of Transformers with Chain of Thought](https://arxiv.org/abs/2310.07923), ICLR 2024, arXiv:2310.07923
- Li, Liu, Zhou & Ma, [Chain of Thought Empowers Transformers to Solve Inherently Serial Problems](https://arxiv.org/abs/2402.12875), ICLR 2024, arXiv:2402.12875
- Feng, Zhang, Gu, Ye, He & Wang, [Towards Revealing the Mystery behind Chain of Thought: A Theoretical Perspective](https://arxiv.org/abs/2305.15408), NeurIPS 2023, arXiv:2305.15408
- Merrill & Sabharwal, [A Little Depth Goes a Long Way: The Expressive Power of Log-Depth Transformers](https://arxiv.org/abs/2503.03961), NeurIPS 2025, arXiv:2503.03961
- Deng, Prasad, Fernandez, Smolensky, Chaudhary & Shieber, [Implicit Chain of Thought Reasoning via Knowledge Distillation](https://arxiv.org/abs/2311.01460), arXiv:2311.01460 (2023)
- Deng, Choi & Shieber, [From Explicit CoT to Implicit CoT: Learning to Internalize CoT Step by Step](https://arxiv.org/abs/2405.14838), arXiv:2405.14838 (2024)
- Amiri Bavandpour, Huang, Rofin & Hahn, [Lower Bounds for Chain-of-Thought Reasoning in Hard-Attention Transformers](https://proceedings.mlr.press/v267/bavandpour25a.html), ICML 2025, PMLR 267:3274–3306, arXiv:2502.02393
- Tomlinson, Schnabel, Swaminathan & Neville, [Reasoning about Reasoning](https://arxiv.org/abs/2602.02909): lower bounds on chain-of-thought token complexity, arXiv:2602.02909 (2026), accepted to ICML 2026
- Pfau, Merrill & Bowman, [Let's Think Dot by Dot: Hidden Computation in Transformer Language Models](https://arxiv.org/abs/2404.15758), arXiv:2404.15758 (2024)
- Brown-Cohen, Lindner & Shah, [Quantifying the Necessity of Chain of Thought through Opaque Serial Depth](https://arxiv.org/abs/2603.09786), arXiv:2603.09786 (2026)
- Zhuang, Liu, Singh, Shang & Gao, [Text Generation Beyond Discrete Token Sampling](https://arxiv.org/abs/2505.14827), arXiv:2505.14827 (2025)
- Zhang et al., [Soft Thinking: Unlocking the Reasoning Potential of LLMs in Continuous Concept Space](https://arxiv.org/abs/2505.15778), arXiv:2505.15778 (2025)
- Wu et al., [LLMs are Single-threaded Reasoners: Demystifying the Working Mechanism of Soft Thinking](https://arxiv.org/abs/2508.03440), arXiv:2508.03440 (2025), a preprint marked work in progress
- Hao, Sukhbaatar, Su, Li, Hu, Weston & Tian, [Training Large Language Models to Reason in a Continuous Latent Space](https://arxiv.org/abs/2412.06769), COLM 2025, arXiv:2412.06769
- Zhu, Hao, Hu, Jiao, Russell & Tian, [Reasoning by Superposition: A Theoretical Perspective on Chain of Continuous Thought](https://arxiv.org/abs/2505.12514), NeurIPS 2025, arXiv:2505.12514
- Rizvi-Martel, Rabusseau & Mosbach, [The Illusion of Superposition? A Principled Analysis of Latent Thinking in Language Models](https://arxiv.org/abs/2604.06374), arXiv:2604.06374 (2026)
- Wang, Cai, Zhan, Dong, Fan, de Rosa, Pearce & Langford, [Full-bandwidth Transformer](https://arxiv.org/abs/2608.08888), arXiv:2608.08888 (2026)
- Saunshi, Dikkala, Li, Kumar & Reddi, [Reasoning with Latent Thoughts: On the Power of Looped Transformers](https://arxiv.org/abs/2502.17416), arXiv:2502.17416 (2025)
