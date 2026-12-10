---
title: "Recurrent Depth"
weight: 40
---

Recurrent depth runs some of a transformer's blocks more than once for each token. A transformer keeps a [row](/wiki/ai/llm/glossary) for each position of the text, a list of numbers that its [blocks](/wiki/ai/llm/glossary) add their results into; each block is an [attention](/wiki/ai/llm/attention) step, which reads the rows of earlier positions, followed by an [MLP](/wiki/ai/llm/the-mlp), which transforms each row on its own. An ordinary transformer passes each row through every block once and then picks the next [token](/wiki/ai/llm/tokenization). A looped transformer first sends the row through one group of blocks several times, with the same weights on every pass, so it stores the weights of a short stack and does the arithmetic of a tall one. The extra passes are latent: computed in the hidden states and never written out as tokens. Looped models consistently beat the same weights run once. For the same amount of arithmetic, an ordinary model usually predicts text better by spending it on more distinct blocks. For [mixture-of-experts](/wiki/ai/llm/mixture-of-experts) models, whose blocks route each token through a few of many alternative MLPs, the 2026 results point both ways. More passes at test time help up to a point set by the task and by training. No looped language model has replaced written reasoning: the released ones that reason also write a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), their working in ordinary text.

## What gets looped

Huginn-0125, a 3.5-billion-parameter model from Geiping et al. (2025), splits its stack in three. A *prelude* of two blocks turns the input tokens into rows. A *core* of four blocks loops. A *coda* of two blocks ends in the [unembedding](/wiki/ai/llm/unembedding-and-logits), which turns the final row into [logits](/wiki/ai/llm/unembedding-and-logits), one score for each token in the model's [vocabulary](/wiki/ai/llm/glossary). The prelude's output is fed into every pass, and the core starts from random noise; the authors cite earlier work showing that both choices stabilize a loop. At 32 passes, Huginn applies 2 + 4 × 32 + 2 = 132 blocks per token from 8 stored ones.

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

The idea goes back at least to the Universal Transformer of Dehghani et al. (2018), which applied one shared block over and over. Unlike [recurrent networks](/wiki/ai/llm/why-scale-worked#recurrence-turns-a-document-into-a-queue), which step along the text, it recurs "over consecutive revisions of the vector representations of each position". Ouro (Zhu et al. 2025) loops its whole stack, 24 blocks in the 1.4-billion-parameter model and 48 in the 2.6-billion one, up to four times per token.

Inkling 2 Mini, a mixture-of-experts model from Thinking Machines, runs the middle 12 of its 24 blocks three times. Each pass starts from the output of the first six blocks, and the later passes also read the previous pass's output through a learned gate that starts closed and opens during training, which Thinking Machines says lets looping be introduced "in a stable manner".

## Why another pass can help

Each block can use only what the blocks to its left produced, so the longest chain of dependent steps a stack can run for each token grows only in proportion to its number of blocks; [the token bottleneck](/wiki/ai/neuralese/token-bottleneck) covers that limit. A loop adds dependent steps without adding weights. Results by Dehghani et al. (2018) and Saunshi et al. (2025) make the gain precise; both concern which weights exist, and neither shows that training finds them.

- Given enough memory and a number of passes that grows with the input, a Universal Transformer can simulate any Turing machine. A transformer with a fixed number of blocks, at finite precision, cannot.
- For any transformer of L blocks, Saunshi et al. prove there is a looped transformer of L + O(1) blocks, with "constantly many more dimensions in embedding, MLP and attention layers and constantly many more attention heads", that reproduces the original's output after m steps of chain of thought, taking the most likely token at each step. It needs m loops, run over the input with m placeholder tokens appended: the loops replace the written tokens, but the positions those tokens would occupy are still needed, much as with [filler tokens](/wiki/ai/neuralese/filler-tokens).

## How many passes, and who sets the number

Saunshi et al.'s models and Inkling 2 Mini run a fixed number of passes. The Universal Transformer can set the count for each position with a learned halting score, and Ouro and Huginn set it for each token.

Ouro adds an exit gate beside its unembedding. After each pass the gate gives the probability of stopping there, and the model stops at the first pass where the running total crosses a threshold set at deployment. On Massive Multitask Language Understanding (MMLU), a multiple-choice test across many subjects, a gate given an extra training stage scored 66% at an average of 2.5 passes, against 67.35% when the same model always ran four; the paper does not say which size of Ouro this was.

Huginn has no trained exit, but its authors stopped the loop once another pass changed the predicted next-token distribution little. The model then exited earlier on high-school mathematics questions and took on average 3.5 more passes on moral scenarios, with no significant change in its score on a chat benchmark.

## Training a model to loop

Huginn's authors drew a random number of passes for each batch of training data, from a heavy-tailed distribution with a mean of 32, so that the model would work at whatever count it was later run with. They [backpropagated](/wiki/ai/neural-network/backprop-one-weight), computing how each weight should change, through only the last 8 passes, so the memory this takes does not grow with the pass count. Their first two runs at scale failed: in one the model came to predict "the same hidden state for every token in the sequence", and in the other it "learned early to ignore the incoming state". The third, on 795 billion tokens, worked. It put [normalization](/wiki/ai/neural-network/normalization) steps, which rescale the row, on both sides of each attention step and MLP, an arrangement the authors found "required to train the recurrence at scale", and cut the learning rate, the size of each training update, tenfold. Ouro began training at 8 passes, which "led to loss spikes and gradient oscillations", and dropped to 4.

Huginn's loop was trained by ordinary next-token prediction, with no chain-of-thought curriculum of the kind continuous-thought methods use; its authors say the method "does not require any specialized training data". The mix was nonetheless "heavily skewed towards code and mathematical reasoning data" and included maths instruction sets such as MetaMathQA, so the model did see worked solutions.

## Do more passes help at test time?

Up to a point, and where that point falls depends on training. Huginn, trained on random pass counts, improves as passes are added and levels off where the task allows: its MMLU score rises from 23.39% at 4 passes, below the 25% of random guessing, to 31.38% at 32. On a multiple-choice question-answering benchmark it saturates at about 8 to 12 passes with no example questions in the prompt, about 20 with one, and 32 with 25 to 50. Ouro, trained with at most 4 passes, peaks at or near 4: its 1.4-billion-parameter base model scores 67.45% on MMLU at 4 passes and 64.49% at 8, and its 2.6-billion-parameter Thinking model, given a final fine-tuning on reasoning, falls from 76.44% to 39.26% on OlympiadBench, a set of olympiad-level science problems.

Thinking Machines' research model TML-d24-varloop-research, released alongside Inkling 2 Mini and trained mostly at 3 passes with less exposure to 1, 2, 4 and 5, falls between the two. The company reports that the model's no-chain-of-thought time horizon, the length of task in human working time that it completes half the time with no written reasoning, rose from 16 seconds at one pass to 37 seconds at three and stayed roughly flat beyond. The company measured this on a subset of the tasks in Think Fast, a benchmark built to estimate that horizon, and forced direct answers by prefilling: it wrote the start of the model's reply, so that the model had to answer without reasoning first. On a task of following chains of lookups through tables of fictional entries without writing anything down, the company reports that the model kept improving out to ten passes, twice its trained maximum. [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) covers what such horizons measure. The papers here do not isolate which training choice lets a model gain from passes it was not trained with.

## Is a loop better than more blocks?

A group of k blocks looped L times has the weights of a k-block model and the arithmetic per token of a kL-block model (Saunshi et al. 2025), so a result depends on which of the two it is compared with.

At equal weights, looping wins. Checked after 180 billion tokens of training, Huginn solved 9.02% of GSM8K maths word problems, working in writing, against 1.82% for an unlooped twin trained the same way. Ouro's 1.4B and 2.6B models, trained on 7.7 trillion tokens, "match 4B and 8B standard transformers on most benchmarks" by their authors' account, with fewer weights but, at four passes, more arithmetic per token than the models they match.

At equal compute, counted in floating point operations (FLOPs), dense looped models, which run all their weights for every token, reach a higher loss, the prediction error that training minimizes. Schwethelm, Rueckert and Kaissis (2026) fitted a scaling law, a formula predicting a model's error from its size and data, to 116 dense training runs of up to 2.15×10¹⁹ FLOPs, with a block looped r times counted as r^φ distinct blocks. They measured φ = 0.46 (95% interval 0.41 to 0.53): four passes through a block are worth about 1.9 distinct blocks and eight about 2.6, at four and eight times the arithmetic. Truncated backpropagation, as used for Huginn, lowered φ to 0.38, and the authors note that φ "is not a property of looping in general".

Dense looped models hold their own on some reasoning tasks, and one study found them ahead when training text was scarce. Trained on 250 billion tokens at equal arithmetic per token, Saunshi et al.'s 12 blocks looped twice scored 34.3 on maths word problems against 29.3 for a 1-billion-parameter model of 24 blocks; all their looped models did worse than that baseline at closed-book question answering, where facts must come from memory, and better on synthetic reasoning tasks. With only 100 million words of training text, Hotta et al. (2026) found 12 blocks looped 4 times ahead of 48 blocks by 5.4 points on BLiMP, a test of grammatical generalization, at equal inference compute.

The 2026 results that favour looping on loss at equal training compute all come from mixture-of-experts models, whose stored weights and arithmetic per token come apart: each block keeps many alternative MLPs and runs each token through a few. Each study matched the models in its own way, and the results point both ways:

| Study | Setting | Compared at | Result |
| --- | --- | --- | --- |
| Lee et al. 2026 | dense and mixture of experts, up to 10¹⁸ FLOPs | equal training compute | a looped mixture of experts beats the dense model; an unlooped mixture of experts beats both |
| Wang et al. 2026 | SMELT, mixture of experts up to 54B parameters, middle half looped twice | equal compute per token, parameters and cache size | 6.8% to 18.0% less training compute for the same loss |
| Gao et al. 2026 | Loopie, 20B parameters with 2B active, each block run twice in a row | equal training time, with about 1.4 times the arithmetic per token | ahead of a model of 30B with 3B active on the average of eight benchmarks, after about 600 billion tokens |
| Thinking Machines 2026 | Inkling's recipe, before two-thirds of its alternative MLPs were removed; sizes not given | equal loss on held-out text | by a curve of loss against compute fitted to the unlooped models, an unlooped model needs over 1.5 times the training compute |

Lee et al. traced the looped mixture of experts' advantage over the dense model to the routing: "different experts are activated on each pass through the same shared layers". The 2026 papers in this section are preprints, and the Thinking Machines figure is a company's scaling-law estimate for its own recipe.

## Does the loop replace written reasoning?

Not in any model measured so far. In a test by Lu et al. (2025) with written reasoning suppressed by the prompt, Huginn's GSM8K score went from 3.11% at 4 passes to 4.93% at 32 and then stayed flat; Huginn's own paper reports 24.87% at 32 passes (38.13% with looser answer matching) when it wrote out its working. Decoding Huginn's intermediate states into tokens, Lu et al. found "limited evidence of interpretable latent CoT"; [reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers the decoding methods.

The maths scores reported for Huginn and Ouro come with written solutions; Ouro's maths prompts include worked chain-of-thought examples. The released looped models that reason also write a chain of thought ([Status](/wiki/ai/neuralese#status)). [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) sets out the 2026 measurements of whether looping makes that writing harder to oversee: Thinking Machines reports that more passes made its research model's reasoning shorter but no less legible, and Wang, Balappanawar and Zhang found that running Ouro past its trained four passes, while telling it to hide a hint it had been given, made its reasoning less likely to show a monitoring model that it had used the hint, on some tasks.

## What it costs to run

Each pass runs its own attention over the earlier positions, so the [KV cache](/wiki/ai/llm/kv-cache), the store of what attention has already computed for earlier positions, needs a set for every pass: four times the memory for Ouro's four passes. During generation Ouro kept only the last pass's cache at small cost (GSM8K 78.85% against 78.92%), but reusing caches while reading the prompt cost more than 10 points on GSM8K. Nanbeige Lab found that one cache shared by its two passes halved the memory but consistently lowered its gains, and kept one per pass.

Passes also run in sequence. Geiping, Yang and Su (2025) ran Huginn at batch size 1 on an A100 GPU in an evaluation of their own, with written working and the looser answer matching: it generated 312.9 tokens per second at 4 passes and 36.1 at 32, as its GSM8K accuracy went from 1.59% to 41.77%. Their sampler, built on principles from diffusion models, starts each new token before the earlier ones have finished their passes and refines them all in parallel; it reached 42.08% at 157.3 tokens per second.

Serving software expects every token to take the same path through the model, and reinforcement learning, training by trial and error against a numerical reward, uses that software to generate the attempts it scores. Inkling 2 Mini supports only a fixed three passes; Thinking Machines reports 2.2 trillion tokens of reinforcement learning on it and lists vLLM and SGLang among the servers that run it. [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist) covers Ouro's unsuccessful attempts at reinforcement learning, and these costs for every method that reasons outside tokens.

## Small looped puzzle solvers: HRM and TRM

A separate line of work loops tiny networks on grid puzzles; these models are trained from scratch on about a thousand examples per task and are not language models. The Hierarchical Reasoning Model (HRM) of Wang et al. (2025), two transformer modules looped at different rates with 27 million parameters in all, reports 40.3% on the public evaluation set of the Abstraction and Reasoning Corpus for Artificial General Intelligence (ARC-AGI-1), a benchmark of inductive-reasoning puzzles on grids. ARC Prize, which runs the benchmark, scored it at 32% on hidden tasks in August 2025 and traced the score largely to training on the evaluation tasks' own demonstration pairs, though never their test answers. In its tests the two-module hierarchy added little over a transformer of similar size, while an outer loop that reruns the model from its previous output "drove substantial performance". The Tiny Recursive Model (TRM) of Jolicoeur-Martineau (2025) keeps that outer loop around a single network two blocks deep and reports 44.6% on ARC-AGI-1 with 7 million parameters; adding blocks lowered its accuracy, which the paper puts down to overfitting.

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): the limit on dependent steps per token that looping raises.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): feeding the last state back in as the next input, in place of a token.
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
