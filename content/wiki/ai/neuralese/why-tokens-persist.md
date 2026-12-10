---
title: "Why Reasoning Is Still Written in Tokens"
weight: 60
---

A reasoning model writes its reasoning as [tokens](/wiki/ai/llm/glossary), the word-sized pieces of text it samples one at a time and reads back as input, in a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden) that comes before its answer. The vector each position computes, its [row](/wiki/ai/llm/glossary), holds far more than the one token it is reduced to ([the token bottleneck](/wiki/ai/neuralese/token-bottleneck) gives the numbers), and a row passed on in place of a token is what [neuralese](/wiki/ai/neuralese) names inside one model. Most of the costs that research has found in replacing written reasoning fall on training. The tokens of a training document are all known in advance, so a transformer trains on every position of a document in one parallel pass; a row fed from one position to the next exists only once the model has computed it, so training on it runs in sequence or needs extra passes. Written reasoning also arrives with its training signal, from human text and from [reinforcement learning](/wiki/ai/llm/rlhf) that rewards a correct final answer without grading the steps, while the methods that replace written steps with vectors have mostly been taught by imitating written reasoning. Nearly all of those methods have been trained on models of up to 8 billion parameters, and on maths benchmarks they have beaten written reasoning in some comparisons and trailed it in others. Safety researchers and labs add a reason of their own: the written chain of thought is what their monitors read.

Which released models carry any reasoning in rows is recorded, with dates, in the section's [status](/wiki/ai/neuralese#status).

## Across positions or in depth

Computation is called latent when it happens in the rows and is never written out as tokens. A transformer is a stack of [blocks](/wiki/ai/llm/glossary), repeated units of computation (12 in [GPT-2 small](/wiki/ai/llm/gpt-2)), and in an ordinary transformer what a position computes in its last blocks reaches the first blocks of the next position only through the sampled token. Latent computation can be added in two places, drawn below in this wiki's [layout](/wiki/ai/llm/conventions), with depth running left to right.

```text
                         depth  →

  ordinary decoding: only the sampled token reaches the next position

  pos t     token ─▶ [block 0] ─ … ─ [block 11] ─▶ sampled token
                                                          │
  pos t+1   token ◀───────────────────────────────────────┘

  across positions: the final row reaches the next position as well

  pos t     token ─▶ [block 0] ─ … ─ [block 11] ─▶ final row
                                                       │
  pos t+1   the row, or a vector made from it ◀────────┘

  in depth: some blocks run again before the row moves right

  pos t     token ─▶ [block 0] ─▶ [blocks 1–10] ─▶ [block 11] ─▶ sampled token
                                  ▲            │
                                  └── again ───┘
```

Coconut feeds the final row to the next position in place of the token, for a few steps of reasoning, and the full-bandwidth transformer feeds it beside the token at every step of generation; [continuous thought](/wiki/ai/neuralese/continuous-thought) covers both. Running blocks again in depth gives each token more computation and leaves the text unchanged; this is [recurrent depth](/wiki/ai/neuralese/recurrent-depth), also called a looped transformer.

## A row passed to the next position breaks parallel training

A transformer trains fast because every input in a training document is known before the pass starts. A forward pass, one run of the model over a 1,024-token document, computes all 1,024 rows at once and scores 1,023 next-token predictions, with the [causal mask](/wiki/ai/llm/causal-mask) keeping each row from seeing the tokens after it ([training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism)). The scheme is called teacher forcing: each position's input is the document's own token, whatever the model would have generated there.

Feeding the final row forward removes that property. The input at position 2 becomes a vector that exists only after position 1 has run through every block, position 3 waits on position 2, and the training pass turns into a chain of 1,024 dependent steps. It is the same queue that limited [recurrent networks](/wiki/ai/llm/why-scale-worked#recurrence-turns-a-document-into-a-queue), which read a document one position at a time. The authors of *AI 2027*, a scenario published on 3 April 2025, guessed that "the performance gain is small relative to training inefficiencies introduced", which arise "in cases where all of the tokens are known in advance": pretraining, the first and largest stage of training, run on raw text, and [supervised fine-tuning](/wiki/ai/llm/fine-tuning), which trains a model on worked examples to imitate.

Methods that use the channel for only a few steps lose parallelism in proportion to the steps. Coconut (Hao et al. 2024) calls its fed-back rows continuous thoughts and uses at most six per problem in its main experiments. Training n of them takes n+1 forward passes, one after another, and its authors write that "the sequential nature of the multiple forward passes poses challenges for parallelism."

The full-bandwidth transformer (Wang et al. 2026, a preprint) feeds the final row back beside the sampled token at every step, so it meets the cost at every position: the recurrence it defines "is sequential over positions, so training on it directly would forfeit the parallel teacher forcing that makes transformers efficient to train." Its authors instead run the document through the model several times, each pass giving every position the final row that the previous pass computed at the position before it, so after k passes a row's influence reaches k−1 positions ahead. Since "each pass multiplies the cost of the run", the extra passes come only in roughly the last quarter of training, in 1-billion-parameter models trained on up to 400 billion tokens. Generation runs one position at a time anyway, and there the authors report "negligible per-token decoding overhead".

## Looping in depth keeps positions parallel and multiplies the compute

As trained, a looped model passes no extra information from one position to the next. In Rauno Arike's description, in a LessWrong post of September 2026, "no hidden state is passed across different token positions beyond what's passed in ordinary transformers", hidden state being the papers' word for a row. In training, every position starts from the document's own token, so a training pass stays parallel across the document. The cost moves into depth, since each loop reruns the looped blocks at every position. The authors of Loopie (Gao et al. 2026), a family of looped models, state it directly: "If a model is looped N times during pre-training, its training compute is also multiplied by approximately N."

The largest looped models therefore loop little. Loopie runs each of its blocks twice, and its authors give the reason: "For frontier-scale pre-training, however, the dominant constraint is total compute." Thinking Machines' Inkling 2 Mini runs the middle half of its blocks three times; either design gives each token twice the block computations of the same model unlooped. Huginn (Geiping et al. 2025) shows the other choice. Its loop ran 32 times on average in training, and the 3.5-billion-parameter model "chews through raw FLOPs close to what a 32B parameter transformer would consume during pretraining"; FLOPs are floating-point operations, the raw count of arithmetic.

In 2026, results on [mixture-of-experts](/wiki/ai/llm/mixture-of-experts) models, which hold many alternative versions of part of each block and send each token through only a few, pointed both ways: SMELT (Wang, Zhang et al. 2026, a preprint), Loopie's authors and Thinking Machines each report a looped model ahead of a standard one, each matching the models in its own way (Loopie at equal training time against a larger model, with about 1.4 times that model's arithmetic per token), while Lee et al. (2026) found an unlooped mixture of experts ahead of a looped one at equal compute on prediction error for held-out text, in models of at most about 300 million active parameters trained with up to 10¹⁸ FLOPs. [Recurrent depth](/wiki/ai/neuralese/recurrent-depth) sets the results side by side, and [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) covers how much unwritten reasoning a loop's added depth allows.

## Written reasoning arrives with its training signal

Written reasoning has a training signal ready-made. Pretraining teaches a model to predict the next token of ordinary text, and ordinary text includes people working problems through step by step. Reinforcement learning (RL) can then improve the written steps without grading them: the model writes several attempts at a problem, a checker scores each one on its final answer, and training raises the probability of the tokens in the attempts that scored well.

DeepSeek tested how far this goes with R1-Zero, the precursor of [DeepSeek-R1](/wiki/ai/models/deepseek/r1). Its reward checked only that the final answer was correct and that the reasoning sat between `<think>` tags, and imposed no "constraints on the reasoning process itself". It was applied to a pretrained base model with no supervised examples of reasoning first, and the model's average single-attempt accuracy on the AIME 2024 competition maths benchmark rose from 15.6% to 77.9% over training (the figure in the paper's January 2026 revision). DeepSeek credits part of the result to the base model, a 671-billion-parameter model whose pretraining text held "a substantial amount of mathematical and code-related content". That exposure, DeepSeek writes, lets the base model generate "plausible solution candidates, from which reinforcement learning can effectively identify and optimize high-quality outputs".

A chain of rows standing for reasoning steps appears in no corpus, so the methods that replace written steps with rows borrow their signal from written reasoning. Coconut is trained with a curriculum that replaces the written steps of a chain of thought with continuous thoughts, more of them at each stage. Trained on questions and answers alone, Coconut's GPT-2 small model scored 14.4% on GSM8K, a benchmark of grade-school maths word problems, against 16.5% for the same model trained to answer with no reasoning. CODI (Shen et al. 2025) trains one model both to write its reasoning and to reason in rows, and aligns the second with the first.

RL needs variety between attempts too, and a sampled token supplies it: each attempt draws different tokens from the model's probabilities, and the reward compares the outcomes. A row fed back without sampling gives every attempt at a prompt the same chain. Butt et al. (2025) state the problem for chains of soft tokens, each a probability-weighted mix of the input vectors that stand for tokens: such a model "is not amenable to direct RL training via Reinforce-like algorithms", the basic methods that raise the probability of sampled choices in proportion to their reward, "because of the absence of noise or random choices". Their fix adds random noise to each fed-back vector. With it, soft-token chains trained by RL matched written chains of thought trained the same way on single-attempt maths accuracy, in Llama and Qwen models of 3 to 8 billion parameters, and did better when 32 attempts were allowed; the best results came from training with soft tokens and then reasoning in ordinary tokens.

Looping in depth needs no such curriculum, since the loop runs inside each position and trains on the ordinary next-token objective, though Huginn's pretraining mix was "heavily skewed towards code and mathematical reasoning data", with sets of maths problems and their worked solutions mixed in.

## Serving and training tools expect a fixed path

The software that serves a model also generates the attempts that RL scores, and it assumes every token takes the same path through the blocks. Ouro's looped models (Zhu et al. 2025) can stop looping early on a token. After supervised fine-tuning (SFT), the authors' RL experiments "did not yield significant performance gains over the final SFT checkpoint". They give the reason: "vLLM/SGLang provide fast rollouts via a fixed execution path, which breaks under LoopLM's variable-depth computation." vLLM and SGLang are open-source serving engines, a rollout is one generated attempt, and LoopLM is the paper's name for its looped models. A run with the loop count fixed at four "progressed normally but performance did not surpass the SFT checkpoint", which the authors put down to small models having little headroom left after extensive fine-tuning. Memory is a second mismatch: each run of the loop naively needs its own [KV cache](/wiki/ai/llm/kv-cache), the stored keys and values of earlier positions, so Ouro, looping four times, needed four times the memory, and the recurrent depth page gives what Ouro's workarounds cost.

Thinking Machines' Inkling 2 Mini runs a fixed number of passes. The company reports a reinforcement learning run of 2.2 trillion tokens on it and inference support in SGLang, vLLM and other open-source engines; it does not say whether that RL improved on supervised fine-tuning. On this evidence the rollout problem belongs to depth that varies from token to token, and a fixed loop count avoids it.

## What the measurements show

Where reasoning in vectors has been compared with reasoning in tokens, the models trained for it were small, and the tasks were mostly maths problems graded on the final answer. On GSM8K, SIM-CoT (Wei et al. 2025), which adds step-level supervision to Coconut or CODI, scored 44.8% with Coconut on GPT-2 small against 42.7% for the same model fine-tuned to write its reasoning, and 64.1% with CODI on Llama 3.1 8B against 71.7%; the continuous thought page gives the results method by method. The methods that replace written steps with vectors have mostly been fine-tuned or trained with RL on models of up to 8 billion parameters. Soft Thinking (Zhang et al. 2025) feeds soft tokens to a model without changing its weights, and so reached 70 billion; Butt et al. did not confirm its reported gain over written reasoning at 3 to 8 billion. A May 2026 preprint, LaTER (Li et al.), reports fine-tuning a 14-billion-parameter model to explore in vectors and then write a shortened chain of thought, scoring 80.0% on AIME 2025 against 70.0% for the same model writing an ordinary chain of thought without that fine-tuning. Looped models write a chain of thought as well, so they are measured against standard models with more parameters, and the recurrent depth page has those results.

## Readable reasoning is also what overseers read

Safety researchers and labs give a further reason to keep reasoning in text: people, and models acting as monitors, can read it for signs of misbehaviour (Korbak et al. 2025). In January 2026 the Frontier Model Forum, an industry body whose members are Amazon, Anthropic, Google, Meta, Microsoft and OpenAI, recommended as an industry norm that developers, "all else equal, prefer architectures that require CoTs for serial reasoning, until interpretability methods can provide similar levels of insight", and [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) sets that recommendation beside the statements researchers and labs have made since July 2025. DeepSeek-R1's training shows a plainer reason. A reward for keeping the reasoning in one language, added against the language mixing that [chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift) describes, caused "a slight degradation in the model's performance" in an ablation on a 7-billion-parameter model distilled from R1, where maths scores held level and coding slipped, and DeepSeek kept it because it "aligns with human preferences, making it more readable".

## What would change the balance

The *AI 2027* authors forecast that "by April 2027 the cost-benefit tradeoff looks much better for neuralese, due to developing better techniques and a larger fraction of the training being post-training", meaning the fine-tuning and RL that follow pretraining. The penalty they describe falls on text known in advance. In RL the model generates its own attempts one token at a time, so a larger RL share leaves less of training exposed to it; Arike makes the same argument. The *AI 2027* authors also allow that "the AIs that first automate AI R&D will still be thinking in mostly-faithful English chains of thought."

A November 2026 policy report by Davies and Bearman, citing Delaney et al., says there "may be competitive incentives to remove the natural-language bottleneck, as it could yield significant efficiency and capability gains." Released models, meanwhile, are completing more tasks without writing any reasoning down, a trend the opaque serial depth page follows.

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): what one token carries between steps, and why a wider channel would help.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): Coconut, CODI, soft tokens and the full-bandwidth transformer in detail, and whether their latent steps are used.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): how looped models are built and what extra loops do.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how much computation fits between written tokens, by architecture and over time.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what a readable chain of thought gives overseers, with the statements of labs and industry bodies.
- [Training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism): why training runs every position at once and generation cannot.
- [Why scale worked](/wiki/ai/llm/why-scale-worked): the parallel training that a row fed forward would give up.
- [DeepSeek-R1](/wiki/ai/models/deepseek/r1): reasoning trained by reinforcement learning on final answers.

## Sources

- Kokotajlo, Alexander, Larsen, Lifland & Dean, [*AI 2027*](https://ai-2027.com/), published 3 April 2025
- Hao, Sukhbaatar, Su, Li, Hu, Weston & Tian, [Training Large Language Models to Reason in a Continuous Latent Space](https://arxiv.org/abs/2412.06769), arXiv:2412.06769 (2024; revised 2026): Coconut
- Wang, Cai, Zhan, Dong, Fan, de Rosa, Pearce & Langford, [Full-bandwidth Transformer](https://arxiv.org/abs/2608.08888), arXiv:2608.08888 (2026)
- Rauno Arike, [How concerned should we be about Astra's recurrent architecture?](https://www.lesswrong.com/posts/PLisnSFir8y5AHkmP/how-concerned-should-we-be-about-astra-s-recurrent), LessWrong, 2 September 2026
- Gao et al., [Loop the Loopies!](https://arxiv.org/abs/2607.16051), arXiv:2607.16051 (2026): Loopie
- Lee, Biloki, Hu & May, [Sparse Layers are Critical to Scaling Looped Language Models](https://arxiv.org/abs/2605.09165), arXiv:2605.09165 (2026), preprint
- Geiping et al., [Scaling up Test-Time Compute with Latent Reasoning: A Recurrent Depth Approach](https://arxiv.org/abs/2502.05171), arXiv:2502.05171 (2025): Huginn
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026
- DeepSeek-AI, [DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948), arXiv:2501.12948 (2025; revised January 2026); published in *Nature* 645, 633–638 (2025)
- Shen, Yan, Zhang, Hu, Du & He, [CODI: Compressing Chain-of-Thought into Continuous Space via Self-Distillation](https://arxiv.org/abs/2502.21074), arXiv:2502.21074 (2025)
- Butt, Kwiatkowski, Labiad, Kempe & Ollivier, [Soft Tokens, Hard Truths](https://arxiv.org/abs/2509.19170), arXiv:2509.19170 (2025), ICLR 2026
- Zhu et al., [Scaling Latent Reasoning via Looped Language Models](https://arxiv.org/abs/2510.25741), arXiv:2510.25741 (2025): Ouro
- Wei et al., [SIM-CoT: Supervised Implicit Chain-of-Thought](https://arxiv.org/abs/2509.20317), arXiv:2509.20317 (2025), ICLR 2026
- Zhang et al., [Soft Thinking: Unlocking the Reasoning Potential of LLMs in Continuous Concept Space](https://arxiv.org/abs/2505.15778), arXiv:2505.15778 (2025)
- Li et al., [LaTER: Efficient Test-Time Reasoning via Latent Exploration and Explicit Verification](https://arxiv.org/abs/2605.07315), arXiv:2605.07315 (2026), preprint
- Korbak, Balesni et al., [Chain of Thought Monitorability: A New and Fragile Opportunity for AI Safety](https://arxiv.org/abs/2507.11473), arXiv:2507.11473 (2025)
- Frontier Model Forum, [Chain of Thought Monitorability](https://www.frontiermodelforum.org/issue-briefs/chain-of-thought-monitorability/), issue brief, 27 January 2026
- Davies & Bearman, [Transparency Disclosures for Chain-of-Thought Monitorability](https://arxiv.org/abs/2611.13873), arXiv:2611.13873 (2026)
- Wang, Zhang et al., [SMELT: Scaling Laws for Compute-Matched MoE Looped Transformers](https://arxiv.org/abs/2609.01343), arXiv:2609.01343 (2026), preprint
