---
title: "Recurrent Depth"
weight: 40
---

Recurrent depth runs some of a transformer's blocks more than once for each token. A transformer keeps a [row](/wiki/ai/llm/glossary) for each position of the text, a list of numbers that its [blocks](/wiki/ai/llm/glossary) add their results into; each block is an [attention](/wiki/ai/llm/attention) step, which reads the rows of earlier positions, followed by an [MLP](/wiki/ai/llm/the-mlp), which transforms each row on its own. An ordinary transformer passes each row through every block once and then picks the next [token](/wiki/ai/llm/tokenization). A looped transformer first sends the row through one group of blocks several times, with the same weights on every pass, so it stores the weights of a short stack and does the arithmetic of a tall one. The extra passes are latent: computed in the hidden states and never written out as tokens. Looped models consistently beat the same weights run once. For the same amount of arithmetic, an ordinary model usually predicts text better by spending it on more distinct blocks. For [mixture-of-experts](/wiki/ai/llm/mixture-of-experts) models, whose blocks route each token through a few of many alternative MLPs, two preprints and one company reported looped models ahead in 2026, each matching cost in its own way, and a third preprint, at a smaller scale, found the unlooped model ahead for the same arithmetic. More passes at test time help up to a point set by the task and by training. No looped language model has replaced written reasoning: the released ones that reason also write a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), their working in ordinary text.

## What gets looped

Huginn-0125, a 3.5-billion-parameter model from Geiping et al. (2025), splits its stack in three. A *prelude* of two blocks turns the input tokens into rows. A *core* of four blocks loops. A *coda* of two blocks ends in the [unembedding](/wiki/ai/llm/unembedding-and-logits), which turns the final row into [logits](/wiki/ai/llm/unembedding-and-logits), one score for each token in the model's [vocabulary](/wiki/ai/llm/glossary). The prelude's output is fed into every pass, and the core starts from random noise; the authors cite earlier work showing that both choices stabilize a loop. Within each pass, attention reads the earlier positions' rows from that same pass. At 32 passes, Huginn applies 2 + 4 × 32 + 2 = 132 blocks per token from 8 stored ones.

```text
                                   depth  →

 token ─▶ prelude ──e──┬──────────┬──────────┬──── … ────┐
                       ▼          ▼          ▼           ▼
                 s0 ─▶ core ────▶ core ────▶ core ─ … ─▶ core ─▶ coda ─▶ logits
                       pass 1     pass 2     pass 3      pass r

 core   the same four blocks, with the same weights, on every pass
 e      the prelude's output, fed into every pass
 s0     the starting state: random noise in Huginn
```

The idea goes back at least to the Universal Transformer of Dehghani et al. (2018), which applied one shared block over and over. Unlike [recurrent networks](/wiki/ai/llm/why-scale-worked#recurrence-turns-a-document-into-a-queue) that step along the text, it "does not recur over positions in the sequence, but over consecutive revisions of the vector representations of each position".

| Model | Blocks stored | What loops | Passes per token | Block applications per token |
| --- | --- | --- | --- | --- |
| Universal Transformer, 2018 | one each in encoder and decoder | the whole model | fixed, or set per position by a learned halting score | one per pass |
| Huginn-0125, 2025 | 8 | a 4-block core | random in training, 32 on average; any number at test time | 132 at 32 passes |
| Ouro 1.4B and 2.6B (Zhu et al.), 2025 | 24 and 48 | the whole stack | up to 4, with a learned exit | 96 and 192 at 4 passes |
| Inkling 2 Mini, 2026 | 24 | the middle 12 blocks | fixed at 3 | 48 |

Inkling 2 Mini, a mixture-of-experts model from Thinking Machines, runs the middle 12 of its 24 blocks three times; the company calls these blocks layers. Each pass starts from the output of the first six blocks, and the later passes also read the previous pass's output through a learned gate. The gate starts closed, so each pass at first behaves as in an unlooped model, and it opens during training; Thinking Machines says this lets looping be introduced "in a stable manner". The company also reports that looping the middle 12 blocks gave larger gains than looping the last 12 on 27 of 28 evaluations. Which looped models have been released is recorded under [Status](/wiki/ai/neuralese#status).

## Why another pass can help

Each block can use only what the blocks to its left produced, so the longest chain of dependent steps a stack can run for each token grows only in proportion to its number of blocks. [The token bottleneck](/wiki/ai/neuralese/token-bottleneck) covers that limit and why it pushes multi-step work into written tokens. A loop adds dependent steps without adding weights. Results by Dehghani et al. (2018) and Saunshi et al. (2025) make the gain precise; both concern which weights exist, and neither shows that training finds them.

- Given enough memory and a number of passes that grows with the input, a Universal Transformer can simulate any Turing machine. A transformer with a fixed number of blocks, at finite precision, cannot.
- For any transformer of L blocks, Saunshi et al. prove there is a looped transformer of L + O(1) blocks, with "constantly many more dimensions in embedding, MLP and attention layers and constantly many more attention heads", that reproduces the original's output after m steps of chain of thought, taking the most likely token at each step. It needs m loops, run over the input with m placeholder tokens appended. The loops replace the written tokens, while the positions those tokens would occupy are still needed, much as with [filler tokens](/wiki/ai/neuralese/filler-tokens).

## How many passes, and who sets the number

Saunshi et al.'s models and Inkling 2 Mini run a fixed number of passes. Other models vary the count with a learned halting score, a learned exit gate or a convergence test.

The Universal Transformer can use adaptive computation time: after every pass the model computes a halting probability for each position, and a position stops once its running total crosses a threshold. On bAbI, a set of question-answering tasks, the average number of passes grew with the number of supporting facts a question needed, from 2.3 for one fact to 3.8 for three.

Ouro adds an exit gate beside its unembedding. After each pass the gate gives the probability of stopping there, and the model stops at the first pass where the running total crosses a threshold set at deployment. Trained on next-token prediction alone, the gate collapses onto always using the last pass; an entropy term in the training objective keeps its probabilities spread across passes. On Massive Multitask Language Understanding (MMLU), a multiple-choice test across many subjects, a gate given an extra training stage scored 66% at an average of 2.5 passes, against 67.35% when the same model always ran four; the paper does not say which size of Ouro this was.

Huginn has no trained exit, but it can stop once another pass changes little. Its authors stopped when the Kullback-Leibler divergence between successive passes, a measure of the gap between two probability distributions, fell below 5×10⁻⁴. The model then exited earlier on high-school mathematics questions and took on average 3.5 more passes on moral scenarios, with no significant change in its score on a chat benchmark. Starting each token's loop from the previous token's final state, instead of fresh noise, cut the passes needed by one to two on average; the authors relate this to [continuous thought](/wiki/ai/neuralese/continuous-thought), which feeds a model's last state back in as its next input.

## Training a model to loop

Huginn's authors drew a random number of passes for each batch of training data, from a heavy-tailed distribution with a mean of 32, so that the model would work at whatever count it was later run with. They [backpropagated](/wiki/ai/neural-network/backprop-one-weight), computing how each weight should change, through only the last 8 passes, so the memory this takes does not grow with the pass count. Their first two runs at scale failed. In the first, the model came to predict "the same hidden state for every token in the sequence". In the second, it "learned early to ignore the incoming state", so its validation [perplexity](/wiki/ai/llm/perplexity), the prediction error on held-out text, was the same at 1 pass as at 32. The third run worked. It put [normalization](/wiki/ai/neural-network/normalization) steps, which rescale the row, on both sides of each attention step and MLP, an arrangement the authors found "required to train the recurrence at scale", and cut the learning rate, the size of each training update, tenfold. It trained on 795 billion tokens across 4,096 GPUs.

Other groups met instability too. Ouro began training at 8 passes, which "led to loss spikes and gradient oscillations", and dropped to 4. Nanbeige Lab found that more than two passes over its stack "substantially slows training and makes optimization less stable", and that a loop trained from scratch beat one added to an already trained model. Inkling's gate, closed when training starts, serves the same end.

Huginn's loop was trained by ordinary next-token prediction, with no chain-of-thought curriculum of the kind continuous-thought methods use; its authors say the method "does not require any specialized training data". The mix was nonetheless "heavily skewed towards code and mathematical reasoning data" and included maths instruction sets such as MetaMathQA, so the model did see worked solutions. A loop can still be added to a trained model: McLeish et al. (2025) cut the 1.1-billion-parameter TinyLlama into a 4-block prelude, an 8-block core and a 4-block coda, trained it on about 50 billion tokens of maths text, and report better maths scores than continued training of the original model with the same compute.

## Do more passes help at test time?

Up to a point, and where that point falls depends on training. Huginn, trained on random pass counts, improves as passes are added and levels off where the task allows. Its MMLU score rises from 23.39% at 4 passes, below the 25% of random guessing, to 31.38% at 32. On a multiple-choice question-answering benchmark it saturates at about 8 to 12 passes with no example questions in the prompt, about 20 with one, and 32 with 25 to 50. Its near-chance scores at one pass say little about the loop, since one pass lies far outside the counts it was trained on.

Ouro, trained with at most 4 passes, peaks at or near 4. Its 1.4-billion-parameter base model scores 67.45% on MMLU at 4 passes and 64.49% at 8, and the 2.6-billion-parameter Thinking model falls from 76.44% to 39.26% on OlympiadBench, a set of olympiad-level science problems.

Thinking Machines' research model TML-d24-varloop-research, released alongside Inkling 2 Mini and trained mostly at 3 passes with less exposure to 1, 2, 4 and 5, falls between the two. The company reports that the model's no-chain-of-thought time horizon, the length of task in human working time that it completes half the time with no written reasoning, rose from 16 seconds at one pass to 37 seconds at three and stayed roughly flat beyond. The company measured this on a subset of the tasks in Think Fast, a benchmark built to estimate that horizon, and forced direct answers by prefilling: it wrote the start of the model's reply, so that the model had to answer without reasoning first. On a task of following chains of lookups through tables of fictional entries without writing anything down, the model kept improving out to ten passes, twice its trained maximum. [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) covers what such horizons measure. The papers here do not isolate which training choice lets a model gain from passes it was not trained with.

## Is a loop better than more blocks?

A group of k blocks looped L times has the weights of a k-block model and the arithmetic per token of a kL-block model (Saunshi et al. 2025), so a result depends on which of the two it is compared with. At equal weights, looping wins. At equal compute, counted in floating point operations (FLOPs) per token or over the whole of training, dense looped models, which run all their weights for every token, reach a higher loss, the prediction error that training minimizes; they hold their own on some reasoning tasks, and one study found them ahead when training text was scarce.

| Study | Setting | Compared at | Result |
| --- | --- | --- | --- |
| Saunshi et al. 2025 | adding 32 three-digit numbers | equal weights | one block looped 12 times: 99.6%; run once: 0.0%; 12 distinct blocks: 100% |
| Geiping et al. 2025 | Huginn and an unlooped twin, 180 billion tokens each | equal weights and data | GSM8K maths word problems, solved in writing: 9.02% against 1.82% |
| Zhu et al. 2025 | Ouro 1.4B and 2.6B at 4 passes, 7.7 trillion tokens | fewer weights, more arithmetic per token | "match 4B and 8B standard transformers on most benchmarks" |
| Saunshi et al. 2025 | 1B parameters, 250 billion tokens | equal arithmetic per token | 12 blocks looped twice against 24 blocks: perplexity 7.90 against 7.40; maths word problems 34.3 against 29.3 |
| Zhu et al. 2025 | Ouro-style models up to 1.3B, 20 billion tokens | equal arithmetic per token | the unlooped model ahead at every size, further ahead with more passes |
| Schwethelm et al. 2026 | dense, 116 runs up to 2.15×10¹⁹ FLOPs, one check at about 4×10²⁰ | equal training compute | at 4 passes, a 410M looped model matches a 580M unlooped one and costs as much to train as a 1B one |
| Hotta et al. 2026 | 100 million words of training text | equal inference compute | 12 blocks looped 4 times beat 48 blocks by 5.4 points on BLiMP, a test of grammatical generalization |
| Lee et al. 2026 | dense and mixture of experts, up to 10¹⁸ FLOPs | equal training compute | a looped mixture of experts beats the dense model; an unlooped mixture of experts beats both |
| Wang et al. 2026 | mixture of experts up to 54B parameters, middle half looped twice | equal compute per token, parameters and cache size | 6.8% to 18.0% less training compute for the same loss |
| Gao et al. 2026 | Loopie, 20B parameters with 2B active, each block run twice in a row | equal training time, with about 1.4 times the arithmetic per token | ahead of a model of 30B with 3B active on the average of eight benchmarks, after about 600 billion tokens |
| Thinking Machines 2026 | Inkling's recipe, before two-thirds of its alternative MLPs were removed; sizes not given | equal loss on held-out text | by the unlooped models' fitted scaling law, an unlooped model needs over 1.5 times the training compute |

On loss, the dense results agree. Schwethelm, Rueckert and Kaissis fitted a scaling law, a formula predicting a model's error from its size and data, over 116 training runs, with a block looped r times counted as r^φ distinct blocks. They measured φ = 0.46 (95% interval 0.41 to 0.53): four passes through a block are worth about 1.9 distinct blocks and eight about 2.6, at four and eight times the arithmetic. Truncated backpropagation, as used for Huginn, lowered φ to 0.38, and the authors note that φ "is not a property of looping in general".

The loop helps reasoning more than recall. Saunshi et al.'s looped 1B models all had worse perplexity and worse closed-book question answering, where facts must come from memory, than the 24-block baseline, and all scored higher on synthetic reasoning tasks. Zhu et al. measured about 2 bits of stored knowledge per parameter in small [GPT-2](/wiki/ai/llm/gpt-2)-style models with or without loops. Thinking Machines reports closed-book factual questions "nearly invariant to loop passes" and concludes that "knowledge is mostly a function of total parameter count".

The 2026 results that favour looping on loss at equal training compute all come from mixture-of-experts models, whose stored weights and arithmetic per token come apart: each block keeps many alternative MLPs and runs each token through a few. Lee et al. traced the looped mixture of experts' advantage over the dense model to this routing: "different experts are activated on each pass through the same shared layers". Wang et al. report a looped mixture-of-experts model reaching the same loss with less training compute, and Thinking Machines estimates the same from a scaling law fitted to its unlooped models. Gao et al. report Loopie ahead on benchmarks at equal training time, while it does about 1.4 times the reference model's arithmetic per token. Lee et al., at a smaller scale, found the unlooped mixture of experts ahead of the looped one at equal compute. The 2026 studies in the table are preprints, and the Thinking Machines figure is a company's scaling-law estimate for its own recipe, in a post that does not give the sizes of the models it compared.

## Does the loop replace written reasoning?

Not in any model measured so far. Plotted along their main directions of variation, Huginn's states for many tokens settle to a fixed point, some on harder questions fall into orbits, and some drift steadily, a drift the authors suggest could let the model count its passes. Started from different random states, the paths look alike. These are views of selected tokens. Decoding Huginn's intermediate states into tokens, Lu et al. (2025) found "limited evidence of interpretable latent CoT". In their test with written reasoning suppressed by the prompt, Huginn's GSM8K score went from 3.11% at 4 passes to 4.93% at 32 and then stayed flat; Huginn's own paper reports 24.87% at 32 passes (38.13% with looser answer matching) when it wrote out its working. [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers the decoding methods.

The maths scores reported for Huginn and Ouro come with written solutions; Ouro's maths prompts include worked chain-of-thought examples. The released looped models that reason also write a chain of thought ([Status](/wiki/ai/neuralese#status)). [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) sets out the 2026 measurements of whether looping makes that writing harder to oversee: Thinking Machines reports that more passes made its research model's reasoning shorter but no less legible, and Wang, Balappanawar and Zhang found that running Ouro past its trained four passes, while telling it to hide a hint it had been given, made its reasoning less likely to show a monitoring model that it had used the hint, on some tasks.

## What it costs to run

Each pass runs its own attention over the earlier positions, so the [KV cache](/wiki/ai/llm/kv-cache), the store of what attention has already computed for earlier positions, needs a set for every pass: four times the memory for Ouro's four passes. During generation Ouro kept only the last pass's cache at small cost (GSM8K 78.85% against 78.92%), but reusing caches while reading the prompt cost more than 10 points on GSM8K. Huginn can overwrite a fixed budget of cache slots. Nanbeige Lab found that one cache shared by its two passes halved the memory but consistently lowered its gains, and kept one per pass.

Passes also run in sequence. Geiping, Yang and Su (2025) ran Huginn at batch size 1 on an A100 GPU in an evaluation of their own, with written working and the looser answer matching: it generated 312.9 tokens per second at 4 passes, 36.1 at 32 and 18.2 at 64, as its GSM8K accuracy went from 1.59% to 41.77% to 42.15%. Their sampler, built on principles from diffusion models, starts each new token before the earlier ones have finished their passes and refines them all in parallel; it reached 42.08% at 157.3 tokens per second.

Serving software expects every token to take the same path through the model, and reinforcement learning, which improves a model by trial and error against a numerical reward, uses that software to generate the attempts it scores. Inkling 2 Mini supports only a fixed three passes; Thinking Machines reports 2.2 trillion tokens of reinforcement learning on it and lists vLLM and SGLang among the servers that run it. [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist) covers Ouro's unsuccessful attempts at reinforcement learning, and these costs for every method that reasons outside tokens.

## Small looped puzzle solvers: HRM and TRM

A separate line of work loops tiny networks on grid puzzles. These models are trained from scratch on about a thousand examples per task and give one deterministic answer; they are not language models.

The Hierarchical Reasoning Model (HRM) of Wang et al. (2025) couples two small transformer modules in 27 million parameters: a slow one updated once per cycle and a fast one updated at every step. Its paper reports 40.3% on the public evaluation set of the Abstraction and Reasoning Corpus for Artificial General Intelligence (ARC-AGI-1), a benchmark of inductive-reasoning puzzles on grids, 5.0% on ARC-AGI-2, and 55.0% on hard Sudoku. In August 2025 ARC Prize, which runs the benchmark, scored it at 32% and 2% on hidden task sets, and found that the two-module hierarchy added little over a transformer of similar size. The score came largely from training on the evaluation tasks' own demonstration pairs, though never their test answers: trained on those 400 tasks alone, the model still reached 31% against 41%. An outer loop that reruns the model from its previous output also "drove substantial performance". A learned vector for each puzzle means the model "can only be applied on puzzles with puzzle_ids it has seen at training time."

The Tiny Recursive Model (TRM) of Jolicoeur-Martineau (2025) keeps the outer loop and replaces both modules with one network two blocks deep that alternately updates a latent state and its current answer. With 7 million parameters it reports 44.6% on ARC-AGI-1 and 7.8% on ARC-AGI-2, and a 5-million-parameter variant reaches 87.4% on hard Sudoku. Adding blocks lowered accuracy; the author suspects overfitting to the training examples and has "no theory" for why recursion beats a larger network. ARC Prize gave TRM the first-place paper award of its 2025 competition, and its report names refinement loops, TRM's among them, as the defining theme of the year (Chollet et al. 2026).

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): the limit on dependent steps per token that looping raises.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): feeding the last state back in as the next input, which Huginn's warm start resembles.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): extra computation from extra positions, where looping gets it from extra passes.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): the longest chain of computation between two readable states, which looping lengthens, and how reasoning without writing is tested.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): the lenses used on Huginn's and Inkling's loops.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what the measurements of looped models' written reasoning mean for oversight.
- [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist): the training and serving costs of every latent method.
- [Depth and width](/wiki/ai/neural-network/depth-and-width): what depth gives a network, and why it costs time.
- [Mixture of experts](/wiki/ai/llm/mixture-of-experts): the routed blocks behind the 2026 compute results.

## Sources

- Dehghani, Gouws, Vinyals, Uszkoreit & Kaiser, [Universal Transformers](https://arxiv.org/abs/1807.03819), ICLR 2019, arXiv:1807.03819
- Geiping et al., [Scaling up Test-Time Compute with Latent Reasoning: A Recurrent Depth Approach](https://arxiv.org/abs/2502.05171), arXiv:2502.05171 (2025): Huginn-0125
- Saunshi, Dikkala, Li, Kumar & Reddi, [Reasoning with Latent Thoughts: On the Power of Looped Transformers](https://arxiv.org/abs/2502.17416), ICLR 2025, arXiv:2502.17416
- Zhu et al., [Scaling Latent Reasoning via Looped Language Models](https://arxiv.org/abs/2510.25741), arXiv:2510.25741 (2025): Ouro
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026: company announcement
- Nanbeige Lab, [Nanbeige4.2-3B: Unlocking Agentic Capabilities in a Compact Model](https://arxiv.org/abs/2607.22083), arXiv:2607.22083 (2026)
- McLeish et al., [Teaching Pretrained Language Models to Think Deeper with Retrofitted Recurrence](https://arxiv.org/abs/2511.07384), arXiv:2511.07384 (2025)
- Schwethelm, Rueckert & Kaissis, [How Much Is One Recurrence Worth? Iso-Depth Scaling Laws for Looped Language Models](https://arxiv.org/abs/2604.21106), arXiv:2604.21106 (2026), preprint
- Hotta, Kobashi, Kojima, Iwasawa & Matsuo, [Loop Before You Leap: What Recurrent Depth Can and Cannot Buy in Data-Limited Pretraining](https://arxiv.org/abs/2611.06206), arXiv:2611.06206 (2026), preprint
- Lee, Biloki, Hu & May, [Sparse Layers are Critical to Scaling Looped Language Models](https://arxiv.org/abs/2605.09165), arXiv:2605.09165 (2026), preprint
- Wang et al., [SMELT: Scaling Laws for Compute-Matched MoE Looped Transformers](https://arxiv.org/abs/2609.01343), arXiv:2609.01343 (2026), preprint
- Gao et al., [Loop the Loopies!](https://arxiv.org/abs/2607.16051), arXiv:2607.16051 (2026), preprint
- Lu, Yang, Lee, Li & Liu, [Latent Chain-of-Thought? Decoding the Depth-Recurrent Transformer](https://arxiv.org/abs/2507.02199), arXiv:2507.02199 (2025)
- Wang, Balappanawar & Zhang, [On the Chain-of-Thought Monitorability of Looped Language Models](https://arxiv.org/abs/2610.02741), arXiv:2610.02741 (2026), preprint
- Geiping, Yang & Su, [Efficient Parallel Samplers for Recurrent-Depth Models and Their Connection to Diffusion Language Models](https://arxiv.org/abs/2510.14961), arXiv:2510.14961 (2025)
- Wang et al., [Hierarchical Reasoning Model](https://arxiv.org/abs/2506.21734), arXiv:2506.21734 (2025)
- ARC Prize Team, [The Hidden Drivers of HRM's Performance on ARC-AGI](https://arcprize.org/blog/hrm-analysis), 15 August 2025
- Jolicoeur-Martineau, [Less is More: Recursive Reasoning with Tiny Networks](https://arxiv.org/abs/2510.04871), arXiv:2510.04871 (2025)
- Chollet, Knoop, Kamradt & Landers, [ARC Prize 2025: Technical Report](https://arxiv.org/abs/2601.10904), arXiv:2601.10904 (2026)
