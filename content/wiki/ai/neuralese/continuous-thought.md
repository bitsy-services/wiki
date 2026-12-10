---
title: "Continuous Thought"
weight: 30
---

Continuous thought is a way for a language model to reason in vectors that are never written as words. At each reasoning step the model takes its final [row](/wiki/ai/llm/glossary), the list of numbers it has computed for the current position in the text (768 of them in [GPT-2 small](/wiki/ai/llm/gpt-2)), and feeds that row back in as the next position's input, where an ordinary model would first turn it into one written [token](/wiki/ai/llm/tokenization), a chunk of text about the size of a short word. Hao et al. at Meta introduced the method in December 2024 as Coconut, short for Chain of Continuous Thought. It works after training on written reasoning, and its measured gains are on small models. [Fine-tuned](/wiki/ai/llm/fine-tuning) (trained further) on grade-school maths, GPT-2 small scored 34.1% with six continuous thoughts, against 16.5% answering at once and 42.9% writing a chain of thought, the step-by-step reasoning a model puts in tokens before its answer. Coconut beat written reasoning on two synthetic logic tasks, but 2026 studies found that fine-tuned Coconut models mostly do not need their thoughts on those tasks. On the same grade-school maths problems with Llama models of 8 billion parameters, Coconut gains 1.4 points over answering at once, and the best later recipe stays 7.6 points behind written reasoning.

## What goes back in

An ordinary step of generation ends at the right edge of the model. The final row goes through the [unembedding](/wiki/ai/llm/unembedding-and-logits), a matrix that scores it against every entry of the [vocabulary](/wiki/ai/llm/glossary), GPT-2's fixed list of 50,257 tokens. Those scores are the [logits](/wiki/ai/llm/glossary). One token is [sampled](/wiki/ai/llm/sampling-strategies) from them, and the next position starts by looking that token's row up in the [embedding](/wiki/ai/llm/embeddings) table. Coconut drops the logits, the sampling and the lookup, and "directly feeds the last hidden state (a continuous thought) as the input embedding for the next token". The last hidden state is the final row after the model's [final normalization](/wiki/ai/neural-network/normalization), which, the authors note, keeps it from being "too large in magnitude".

```text
                                depth →
              input                    blocks 0 … 11       right edge
 language mode
 pos t        embed("The")     ──▶   [·············]  ──▶  final row ─▶ logits ─▶ sample " cat"
 pos t+1      embed(" cat")    ──▶   [·············]  ──▶  …

 latent mode
 pos i        embed(<bot>)     ──▶   [·············]  ──▶  final row h(i)
 pos i+1      h(i)             ──▶   [·············]  ──▶  final row h(i+1)
 pos i+2      h(i+1)           ──▶   [·············]  ──▶  final row h(i+2)
   ⋮
 pos j        embed(<eot>)     ──▶   [·············]  ──▶  final row ─▶ logits ─▶ sample the answer
   │
   ▼ sequence
```

Each line marked pos is one position, in the order generated, running left to right through the twelve [blocks](/wiki/ai/llm/glossary) of GPT-2 small, the repeated units every row passes through. A special token `<bot>` (beginning of thought), placed after the question, starts what the paper calls latent mode: computation that stays in the rows and is never written out as tokens. In latent mode each position's input is the previous position's final row. A second special token, `<eot>` (end of thought), returns the model to sampling written tokens. Coconut runs a fixed number of thoughts, six per maths problem.

Each thought costs one forward pass, one run through the blocks, and occupies a position like a written token. Later positions [attend](/wiki/ai/llm/attention) to it (read from it) through the [KV cache](/wiki/ai/llm/kv-cache), where the model keeps what earlier positions computed. The unembedding can still be applied to a thought to see which tokens it scores highest; [reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers what such readouts show.

A sampled token is one choice among 50,257, and the row that takes its place is 768 numbers; [the token bottleneck](/wiki/ai/neuralese/token-bottleneck) covers how much more a row can carry. Brown-Cohen, Lindner and Shah (Google DeepMind, 2026) derive that the longest serial computation a transformer can run between readable steps is bounded in proportion to its depth times the logarithm of its context length and row width, and that continuous thoughts, if they cannot be read, multiply that bound by their number ([opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth)).

## Training starts from written reasoning

Coconut's training objective does not specify what a thought should contain. The [loss](/wiki/ai/neural-network/the-loss-function) is the ordinary next-token loss, a penalty for giving low probability to each written token that follows the thoughts, and in the authors' words it "does not encourage the continuous thought to compress the removed language thought", only to "facilitate the prediction of future reasoning". A thought gets its training signal from the text that follows it, through [backpropagation](/wiki/ai/neural-network/backprop-one-weight), the computation of how each weight should change to lower the loss.

The model learns to use thoughts in stages, starting from one trained on ordinary written chains of thought. At stage k the first k written steps are replaced by k × c continuous thoughts, c being the number of thoughts per step, and the optimizer's state is reset at each change of stage. On GSM8K, a benchmark of grade-school maths word problems, the schedule runs c = 2 over three stages and a last stage that removes the remaining text, ending at six thoughts; on the logic tasks it runs c = 1 over six stages. The staging comes from the stepwise internalization (iCoT) of Deng, Choi and Shieber (2024), which deletes a model's written steps gradually during fine-tuning, with no vectors fed back. Without the stages the method fails: Coconut trained directly in its last stage scored 14.4% on GSM8K, below the 16.5% of answering at once.

Training also costs more, and it is fragile. For n thoughts Coconut runs n + 1 forward passes one after another, since each thought exists only once the previous pass has finished. Ordinary training scores every position of a text in one parallel pass ([training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism)), and [why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist) weighs what losing that costs. Adding three thoughts per step at once caused "a sharp spike in training loss" in the Coconut runs, and Wei et al. (SIM-CoT, ICLR 2026) found that when Coconut's three steps of two thoughts each are extended to five steps, ten thoughts in all, the training, after first gaining accuracy, "becomes unstable and sometimes collapses entirely".

Later recipes add a second training signal to the next-token loss. CODI (Shen et al., EMNLP 2025) trains one model on two tasks: writing its reasoning (the teacher) and reasoning in continuous thoughts (the student). An extra loss pulls the student's rows toward the teacher's at one position, the colon of "The answer is:", in every block. Removing that alignment dropped CODI on GPT-2 from 43.7% to 24.5% on GSM8K, near the 19.1% of answering at once in CODI's setup. SIM-CoT trains a decoder to reproduce each written step from its thought, and removes the decoder at inference.

## Results on GPT-2 small

For GSM8K, the GPT-2 small models below train on GSM8K-Aug, 385,620 synthetic problems from Deng et al. (2023) whose written reasoning is bare equations. For a problem about the cost of cutting grass, the chain of thought is `<<4-2=2>>`, `<<2/.5=4>>`, `<<12/4=3>>`, `<<100*3=300>>`, and the written-reasoning model generates 25 tokens per problem on average. So on GSM8K, matching written reasoning means matching about 25 tokens of bare equations. ProntoQA asks whether a statement is true given rules about made-up concepts ("Every lorpus is floral."). ProsQA, built by the Coconut authors, asks which of two concepts an entity belongs to, through a graph of such rules with distracting branches.

| Method, GPT-2 small | GSM8K accuracy | Positions generated on GSM8K | ProntoQA accuracy | ProsQA accuracy |
| --- | --- | --- | --- | --- |
| Answer at once | 16.5% | 2.2 | 93.8% | 76.7% |
| Written chain of thought | 42.9% | 25.0 | 98.8% | 77.5% |
| Coconut, six thoughts | 34.1% | 8.2 | 99.8% | 97.0% |
| Coconut trained without stages | 14.4% | 8.2 | 52.4% | 76.1% |
| Coconut's stages, no thoughts | 21.6% | 2.3 | 99.9% | 95.5% |
| Coconut's stages, pause tokens as thoughts | 24.1% | 2.2 | 100.0% | 96.6% |
| Pause tokens, no stages | 16.4% | 2.2 | 77.7% | 75.9% |
| iCoT (Deng, Choi and Shieber) | 30.0% | 2.2 | 99.8% | 98.2% |

The figures are Table 1 of Hao et al., with greedy decoding (always taking the highest-scoring token); the iCoT score on GSM8K is the one Deng, Choi and Shieber reported. Coconut's 8.2 positions are the 2.2 of a direct answer plus six thoughts. Pause tokens are extra positions with no content ([filler and pause tokens](/wiki/ai/neuralese/filler-tokens)). On an Nvidia A100, running one problem at a time, GSM8K took 0.09 seconds per problem with Coconut, 0.26 with written reasoning and 0.03 answering at once.

Later recipes reach the written baseline on GPT-2. CODI scored 43.7%, 9.6 points above Coconut, against 44.1% for its written-reasoning model, which was averaged over ten samples while CODI ran once. SIM-CoT on top of Coconut scored 44.8% against 42.7% written, in a setup where plain Coconut scored 36.6%. Two of the 2026 studies below reran Coconut on GPT-2 small and got 33.1% and 34.1%, but for Llama-3.2-1B on the same task, four groups report Coconut scores from 33.2% to 45.3%.

## Whether the thoughts are used

Coconut's own ablations, versions with one ingredient taken out, separate the thoughts from the staged training. On GSM8K the thoughts add accuracy: with the same stages, Coconut's 34.1% beats 21.6% with no thoughts and 24.1% with pause tokens, and accuracy rose as c went from 0 to 1 to 2. On ProsQA the variants without thoughts score 95.5% and 96.6% against Coconut's 97.0%, and the authors conclude that "the model's computational capacity may not be the bottleneck in these tasks".

The paper also reports that one thought can hold several next steps: the continuous thought "can encode multiple alternative next reasoning steps, allowing the model to perform a breadth-first search (BFS)". That reading comes from switching the model back to written language after one or two thoughts on ProsQA and measuring the probability it gives each candidate concept; [reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers the method.

Zhu et al. (NeurIPS 2025, with three of the Coconut authors) prove the idea possible. They construct a transformer with two blocks that solves directed graph reachability, whether one node can be reached from another, in D continuous thoughts for a graph of diameter D. In the construction the s-th thought is "the normalized superposition of all vertices that can be reached" within s steps: a sum of the vectors of every node reached so far. The construction assumes a bounded input length and a row width that grows with the vocabulary. The best known construction with written chain of thought in a fixed-depth transformer needs O(n²) steps for n nodes, though no proof shows written reasoning needs that many. Trained from scratch on three- and four-hop ProsQA problems, a two-block model with continuous thoughts reached near-perfect accuracy, against about 75% for written chain of thought (50% by guessing) and 83% with twelve blocks.

Coconut as published fine-tunes a pretrained model, and 2026 studies tested whether such models use their thoughts.

| Study | Models | What was done to the thoughts | ProntoQA, ProsQA | GSM8K |
| --- | --- | --- | --- | --- |
| Rizvi-Martel, Rabusseau and Mosbach (2026 preprint) | GPT-2 small; SmolLM2 135M to 1.7B | removed | ProsQA changed by at most 1.0 point | not tested |
| Dilgren and Wiegreffe (COLM 2026) | GPT-2 small; Llama-3.2-1B-Instruct | each replaced by the average thought at its position over a validation set | no change | −26.0 points (GPT-2), −5.8 (Llama) |
| Cui et al. (2026; Findings of EACL 2027) | GPT-2 small; Llama-3.2-1B-Instruct | Gaussian noise about 100 times their length added | ProsQA 97.8% to 89.0% (GPT-2), 99.4% to 99.4% (Llama) | 34.1% to 3.8% (GPT-2), 37.0% to 20.6% (Llama) |

On the logic tasks the thoughts are not needed: the fine-tuned model "first obtains the correct answer in a single forward pass, then copies it over through the latent tokens" (Rizvi-Martel et al.). A two-block model trained from scratch falls from 94.5% to 13.8% on ProsQA without its thoughts, and only models trained from scratch showed the superposition of the proof. On GSM8K the thoughts carry information the answer depends on. Written chain of thought under the same noise falls to near zero on both tasks.

Dilgren and Wiegreffe also trained one model on identical data with three switchable modes. Its Coconut mode matched its answer-at-once mode on ProntoQA and ProsQA and came within a point on GSM8K (22.1% against 22.4% for GPT-2 small, 30.1% against 29.2% for Llama-3.2-1B), against 41.3% and 59.4% for its written mode. They attribute the lead that dedicated Coconut models hold over answering at once on the logic tasks to how those models are trained: it "is likely due to their training regimen and not the additional inference-time compute". The joint model is weaker than a dedicated one (22.1% against 33.1% on GSM8K with GPT-2 small), and the two results disagree on GSM8K: averaging out a dedicated model's thoughts costs 26 points, while the joint model's thoughts add no accuracy. Which describes a typical Coconut model is unsettled.

Cui et al. tested the search reading on GPT-2 small, with a Coconut model retrained so that it can stop thinking early and carry on in writing. They ran the first step of each GSM8K problem either in latent mode or as greedy written text, then sampled 100 written continuations: at least one was right for 82.3% of problems after a latent first step against 62.2% after a written one, but a majority vote over the 100 was no more accurate (44.2% against 44.1%), and the number of distinct final answers fell as more steps were run in latent mode. A breadth-first search would accumulate candidates; the authors read the decline as "implicit pruning".

## On larger models

The Coconut authors added Llama results in November 2025, in version 3 of the paper, with one thought per step. GSM8K accuracy went from 26.0% answering at once to 31.7% for Llama 3.2-3B, and from 42.2% to 43.6% for [Llama 3](/wiki/ai/models/meta/llama-3)-8B. The appendix reports no written-reasoning baseline for these models. The authors suggest, without testing it, that larger models "have already undergone extensive language-focused pre-training, making the transition to latent reasoning more challenging", and that surpassing written reasoning across the board "likely requires significant research efforts dedicated to latent space pre-training".

The supervised recipes go further and still stop short of written reasoning. On Llama-3.2-1B-Instruct, CODI scored 55.6% against 61.6% written. On Llama-3.1-8B, SIM-CoT on top of CODI scored 64.1% against 71.7% written and 39.5% answering at once; the SIM-CoT abstract calls this "closing the performance gap". Cui et al. found Coconut on Llama-3.1-8B-Instruct at about 41% on GSM8K whether it ran zero or six thoughts, while CODI and SIM-CoT rose from about 31% and 28% to about 60% and 64% as thoughts were added. Coconut "exhibits the most severe shortcut behavior", in their words, and the shortcut "becomes more pronounced in the larger model".

## Without retraining

Feeding an existing large model its own final rows, unaltered and with no training, fails. Zhang et al. (Soft Thinking, NeurIPS 2025) tried it on QwQ-32B, a reasoning model with 32 billion parameters: it solved none of the AIME 2024 maths or LiveCodeBench coding problems and always ran to the 32,768-token limit. The Mixture of Inputs authors (Zhuang et al., 2025) found that models "cannot make sense of the hidden states without retraining". Zhang et al. blame the input and output tables, which are usually separate matrices in models above 7 billion parameters, so that "the hidden states and input embeddings reside in different spaces", an explanation they did not test; GPT-2 uses [one matrix for both](/wiki/ai/llm/unembedding-and-logits#the-same-matrix-at-both-ends).

A fixed linear map changes the result. LatentMAS (Zou et al., ICML 2026), a system in which copies of a model reason by feeding back their final rows and then hand each other their KV caches, multiplies each fed-back row by a matrix computed once from the model's own tables (the pseudo-inverse of the unembedding times the embedding table), mapping it back toward the inputs the model was trained on. Its authors, who build the system on Qwen3 and Llama 3 models of 3 to 14 billion parameters, report "consistent accuracy gains of 2.3%-5.3%" on three tasks from that alignment. In an independent benchmark, LatentCommBench (Tao et al., December 2026 preprint), the whole multi-agent system built from Qwen3-1.7B, a model smaller than any LatentMAS's authors tested, scored below that model alone. A causal audit (Cheng, Das and Ramnath, August 2026 preprint) could not make LatentMAS's released code work on Llama-3.2-3B-Instruct, one of the models its authors report results for: with the alignment and without it, a single fed-back row per agent broke the model's text generation. [Latent communication](/wiki/ai/neuralese/latent-communication) covers LatentMAS as a multi-agent system.

Soft Thinking feeds back a blend of token embeddings, weighted by the probabilities of the most likely next tokens, which keeps each input among combinations of real token embeddings. Its authors report that QwQ-32B scored 2.48 points higher on average than sampled chain of thought over four maths and science benchmarks, with 11.6% fewer tokens, using a "Cold Stop" rule that ends thinking once predictions become confident and settings taken from "the best-performing combinations". Without the rule, QwQ-32B scored 73.33% on AIME 2024, below the paper's 76.88% for ordinary chain of thought. Re-tests have not reproduced the gain. Wu et al. (2025 preprint) found plain soft thinking below ordinary sampling for three 32-billion-parameter models on eight benchmarks (80.06% against 82.35% on average for QwQ-32B), with models that "behave as single-threaded reasoners", following the most probable token in the blend. Rizvi-Martel et al. found that models process such blends "nearly identically to discrete tokens".

Blends can also be trained. Butt et al. (Soft Tokens, Hard Truths, ICLR 2026) add noise to the blend so that [reinforcement learning](/wiki/ai/llm/rlhf), training on rewards for correct answers, can explore. On maths benchmarks with Llama and Qwen models of up to 8 billion parameters the method matched ordinary reinforcement learning on pass@1, the chance that one sampled answer is right, and beat it on pass@32, the chance that one of 32 is, and the trained models did best when deployed with ordinary tokens.

## Feedback added during pretraining

Apart from the toy models trained from scratch on one task, every method above adds the feedback to a model already pretrained on ordinary text. Other work adds it during pretraining and keeps the written token beside it. The full-bandwidth transformer (Wang et al., August 2026 preprint, with Microsoft authors) fuses each position's final row with the embedding of the token sampled there, through a gated linear unit (a small learned mixing step), and feeds the result back as the next input. The authors trained it at 1 billion parameters on up to 400 billion tokens, adding the feedback only for roughly the last quarter of training, and report lower validation loss, better maths, coding and instruction-tuned results, and scores that "match or approach standard transformers trained with roughly 1.5× more tokens". PonderLM-2 (Zeng et al., ICML 2026) has the model produce one latent thought, its final row, before each real token; its authors report that a 1.4-billion-parameter model trained on 300 billion tokens of the Pile, a public text corpus, beats Pythia-2.8B trained on the same data, at identical inference cost. Both keep training parallel by running repeated passes over all positions at once, and both write every token of their output.

## Neighbours and status

Continuous thought adds positions to the sequence. [Recurrent depth](/wiki/ai/neuralese/recurrent-depth) reruns some of the blocks within one position, and filler tokens add positions whose input carries no information. Large Concept Models (Meta, December 2024) take the idea furthest: the model reads and predicts whole-sentence embeddings from a fixed encoder called SONAR, and tokens appear only at that encoder's input and its decoder's output. They were evaluated on summarization and summary expansion.

*AI 2027*, a scenario published on 3 April 2025, illustrated what it called neuralese recurrence with a figure from the Coconut paper; [neuralese](/wiki/ai/neuralese) covers the term and the scenario. Whether any released model reasons in continuous thoughts is tracked in [the section's status record](/wiki/ai/neuralese#status).

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): what a token carries from one step to the next, and the case for a wider channel.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): extra positions with no content, the baseline continuous thought is compared against.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): more computation per position by rerunning blocks.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how much computation runs between readable steps, and how continuous thought changes the bound.
- [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist): the training cost and the other reasons reasoning stays in text.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): what readouts of continuous thoughts show, and how far to trust them.
- [Latent communication](/wiki/ai/neuralese/latent-communication): vectors and caches passed between models, LatentMAS among them.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what reasoning in unread vectors costs the people who oversee a model.
- [The unembedding and logits](/wiki/ai/llm/unembedding-and-logits): the step continuous thought skips.

## Sources

- Hao et al., [Training Large Language Models to Reason in a Continuous Latent Space](https://arxiv.org/abs/2412.06769), arXiv:2412.06769 (2024; v3 of 2025 adds the Llama results), COLM 2025
- Deng, Choi and Shieber, [From Explicit CoT to Implicit CoT: Learning to Internalize CoT Step by Step](https://arxiv.org/abs/2405.14838), arXiv:2405.14838 (2024)
- Deng et al., [Implicit Chain of Thought Reasoning via Knowledge Distillation](https://arxiv.org/abs/2311.01460), arXiv:2311.01460 (2023), the source of GSM8K-Aug
- Shen et al., [CODI: Compressing Chain-of-Thought into Continuous Space via Self-Distillation](https://arxiv.org/abs/2502.21074), EMNLP 2025; arXiv:2502.21074
- Wei et al., [SIM-CoT: Supervised Implicit Chain-of-Thought](https://arxiv.org/abs/2509.20317), ICLR 2026; arXiv:2509.20317
- Zhu et al., [Reasoning by Superposition: A Theoretical Perspective on Chain of Continuous Thought](https://arxiv.org/abs/2505.12514), NeurIPS 2025; arXiv:2505.12514
- Rizvi-Martel, Rabusseau and Mosbach, [The Illusion of Superposition? A Principled Analysis of Latent Thinking in Language Models](https://arxiv.org/abs/2604.06374), arXiv:2604.06374 (2026)
- Dilgren and Wiegreffe, [Are Latent Reasoning Models Easily Interpretable?](https://arxiv.org/abs/2604.04902), COLM 2026; arXiv:2604.04902
- Cui et al., [How Do Latent Reasoning Methods Perform Under Weak and Strong Supervision?](https://arxiv.org/abs/2602.22441), Findings of EACL 2027; arXiv:2602.22441
- Zhang et al., [Soft Thinking: Unlocking the Reasoning Potential of LLMs in Continuous Concept Space](https://arxiv.org/abs/2505.15778), NeurIPS 2025; arXiv:2505.15778
- Zhuang et al., [Text Generation Beyond Discrete Token Sampling](https://arxiv.org/abs/2505.14827), arXiv:2505.14827 (2025), Mixture of Inputs
- Wu et al., [LLMs are Single-threaded Reasoners: Demystifying the Working Mechanism of Soft Thinking](https://arxiv.org/abs/2508.03440), arXiv:2508.03440 (2025)
- Butt et al., [Soft Tokens, Hard Truths](https://arxiv.org/abs/2509.19170), ICLR 2026; arXiv:2509.19170
- Zou et al., [Latent Collaboration in Multi-Agent Systems](https://arxiv.org/abs/2511.20639), ICML 2026; arXiv:2511.20639, LatentMAS
- Tao et al., [LatentCommBench: Benchmarking and Diagnosing Latent Communication in Multi-Agent LLM Systems](https://arxiv.org/abs/2612.03355), arXiv:2612.03355 (2026)
- Cheng, Das & Ramnath, [When Does Latent Communication Pay? A Causal Audit of Relayed KV Caches in Multi-Agent LLMs](https://arxiv.org/abs/2608.04893), arXiv:2608.04893 (preprint, 2026)
- Wang et al., [Full-bandwidth Transformer](https://arxiv.org/abs/2608.08888), arXiv:2608.08888 (2026)
- Zeng et al., [PonderLM-2: Pretraining LLM with Latent Thoughts in Continuous Space](https://proceedings.mlr.press/v306/zeng26l.html), ICML 2026 (PMLR 306); arXiv:2509.23184
- Brown-Cohen, Lindner and Shah, [Quantifying the Necessity of Chain of Thought through Opaque Serial Depth](https://arxiv.org/abs/2603.09786), arXiv:2603.09786 (2026)
- Barrault et al., [Large Concept Models: Language Modeling in a Sentence Representation Space](https://arxiv.org/abs/2412.08821), arXiv:2412.08821 (2024)
- Kokotajlo et al., [*AI 2027*](https://ai-2027.com/), scenario published 3 April 2025
