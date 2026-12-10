---
title: "Why Reasoning Is Still Written in Tokens"
weight: 60
---

A reasoning model writes its reasoning as [tokens](/wiki/ai/llm/glossary), the word-sized pieces of text it samples one at a time and reads back as input, in a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden) that comes before its answer. The vector each position computes, its [row](/wiki/ai/llm/glossary), holds far more than the one token it is reduced to ([the token bottleneck](/wiki/ai/neuralese/token-bottleneck) gives the numbers), and a row passed on in place of a token is what [neuralese](/wiki/ai/neuralese) names inside one model. Most of the costs that research has found in replacing written reasoning fall on training. The tokens of a training document are all known in advance, so a transformer trains on every position of a document in one parallel pass; a row fed from one position to the next exists only once the model has computed it, so training on it runs in sequence or needs extra passes. Written reasoning also arrives with its training signal, from human text and from [reinforcement learning](/wiki/ai/llm/rlhf) that rewards a correct final answer without grading the steps, while the methods that replace written steps with vectors have mostly been taught by imitating written reasoning. Nearly all of those methods have been trained on models of up to 8 billion parameters, and on maths benchmarks they have beaten written reasoning in some comparisons and trailed it in others. Safety researchers and labs add a reason of their own: the written chain of thought is what their monitors read.

Which released models carry any reasoning in rows, and what their developers say about it, is recorded with dates in the section's [status](/wiki/ai/neuralese#status).

## Across positions or in depth

Computation is called latent when it happens in the rows and is never written out as tokens. A transformer is a stack of [blocks](/wiki/ai/llm/glossary), repeated units of computation (12 in [GPT-2 small](/wiki/ai/llm/gpt-2)), and in an ordinary transformer what a position computes in its last blocks reaches the first blocks of the next position only through the sampled token. Latent computation can be added in two places, drawn below in this wiki's [layout](/wiki/ai/llm/conventions), with depth running left to right and positions top to bottom.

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

Across positions, the final row at one position, or a vector made from it, is fed into the next, in place of the token or beside it. Coconut does this for a few steps of reasoning, and the full-bandwidth transformer does it at every step of generation; [continuous thought](/wiki/ai/neuralese/continuous-thought) covers both. In depth, some blocks run more than once before the row moves on, so each token gets more computation and the text is unchanged. This is [recurrent depth](/wiki/ai/neuralese/recurrent-depth), also called a looped transformer.

## A row passed to the next position breaks parallel training

A transformer trains fast because every input in a training document is known before the pass starts. A forward pass, one run of the model over a 1,024-token document, computes all 1,024 rows at once and scores 1,023 next-token predictions, with the [causal mask](/wiki/ai/llm/causal-mask) keeping each row from seeing the tokens after it ([training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism)). The scheme is called teacher forcing: each position's input is the document's own token, whatever the model would have generated there.

Feeding the final row forward removes that property. The input at position 2 becomes a vector that exists only after position 1 has run through every block, position 3 waits on position 2, and the training pass turns into a chain of 1,024 dependent steps. It is the same queue that limited [recurrent networks](/wiki/ai/llm/why-scale-worked#recurrence-turns-a-document-into-a-queue), which read a document one position at a time. The authors of *AI 2027*, a scenario published on 3 April 2025, guessed that "the performance gain is small relative to training inefficiencies introduced", and located the inefficiency here:

> Without neuralese, the model can predict all of the sentence “This is an example” at the same time, since it already knows that the input for generating the “is” will be “This”, the input for “an” will be “This is”, etc. However, with the neuralese it’s unknown what the neuralese vector will be to pass through to the next token after “This” has been generated. Therefore each token has to be predicted one at a time.

The inefficiency, they write, arises "in cases where all of the tokens are known in advance". That covers pretraining, the first and largest stage of training, run on raw text, and [supervised fine-tuning](/wiki/ai/llm/fine-tuning), which trains a model on worked examples to imitate.

Methods that use the channel for only a few steps lose parallelism in proportion to the steps. Coconut (Hao et al. 2024) calls its fed-back rows continuous thoughts and uses at most six per problem in its main experiments (a run with nine was unstable). Training n of them takes n+1 forward passes, one after another, and its authors write that "the sequential nature of the multiple forward passes poses challenges for parallelism."

The full-bandwidth transformer (Wang et al. 2026, a preprint) feeds the final row back beside the sampled token at every step, so it meets the cost at every position: the recurrence it defines "is sequential over positions, so training on it directly would forfeit the parallel teacher forcing that makes transformers efficient to train." The authors' workaround runs the document through the model several times. Each pass gives every position the final row that the previous pass computed at the position before it, so after k passes a row's influence reaches k−1 positions ahead: "Training thus pays sequentiality across passes rather than across positions." Since "each pass multiplies the cost of the run", most of training uses one ordinary pass; batches with two passes, and later a small fraction with more, are added for roughly the last quarter of training. It has been run on 1-billion-parameter models trained on up to 400 billion tokens. Generation runs one position at a time anyway, and there the authors report "negligible per-token decoding overhead".

## Looping in depth keeps positions parallel and multiplies the compute

As trained, a looped model passes no extra information from one position to the next. In Rauno Arike's description of the design, in a LessWrong post of September 2026, "no hidden state is passed across different token positions beyond what's passed in ordinary transformers", hidden state being the papers' word for a row. The authors of Huginn (Geiping et al. 2025), a looped model, tried starting each token's loop from the previous token's final state, but only when generating text with the already trained model. In training, every position starts from the document's own token, so a training pass stays parallel across the document. The cost moves into depth, since each loop reruns the looped blocks at every position. The authors of Loopie (Gao et al. 2026), a family of looped models, state it directly: "If a model is looped N times during pre-training, its training compute is also multiplied by approximately N." They summarize earlier work as finding that, given N times the compute, "increasing the parameter count by a factor of N usually outperforms looping N times."

The largest looped models therefore loop little. Loopie runs each of its blocks twice, and its authors give the reason: "For frontier-scale pre-training, however, the dominant constraint is total compute." Huginn shows the other choice. Its loop ran 32 times on average in training, and the 3.5-billion-parameter model "chews through raw FLOPs close to what a 32B parameter transformer would consume during pretraining"; FLOPs are floating-point operations, the raw count of arithmetic. Its team's budget allowed a single run at that scale, and the first two attempts failed early in training before a third worked.

In 2026, results on [mixture-of-experts](/wiki/ai/llm/mixture-of-experts) models, which hold many alternative versions of part of each block and send each token through only a few, pointed both ways. SMELT (Wang, Zhang et al. 2026, a preprint), Loopie's authors and Thinking Machines each report a looped model ahead of a standard one, each matching cost in its own way: SMELT on the training compute needed to reach the same loss, with compute per token, parameters and cache size held equal; Loopie on the average of eight benchmarks, with training time matched on the clock; and Thinking Machines on prediction error for text held out of training, judged against a curve fitted to its standard models. At equal compute, Lee et al. (2026) found an unlooped mixture of experts ahead of a looped one on prediction error for held-out text, in models of at most about 300 million active parameters trained with up to 10¹⁸ FLOPs; [recurrent depth](/wiki/ai/neuralese/recurrent-depth) sets the results side by side. Loopie and Inkling 2 Mini both loop little: two runs of each block in Loopie, and three runs of the middle half of the blocks in Thinking Machines' Inkling 2 Mini, give each token twice the block computations of the same model unlooped. How much unwritten reasoning that depth allows is the subject of [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth).

## Written reasoning arrives with its training signal

Written reasoning has a training signal ready-made. Pretraining teaches a model to predict the next token of ordinary text, and ordinary text includes people working problems through step by step. Reinforcement learning (RL) can then improve the written steps without grading them: the model writes several attempts at a problem, a checker scores each one on its final answer, and training raises the probability of the tokens in the attempts that scored well.

DeepSeek tested how far this goes with R1-Zero, the precursor of [DeepSeek-R1](/wiki/ai/models/deepseek/r1). Its reward added two rule-based checks of equal weight, one that the final answer was correct and one that the reasoning sat between `<think>` tags, and imposed no "constraints on the reasoning process itself". It was applied to a pretrained base model with no supervised examples of reasoning first, and the model's average single-attempt accuracy on the AIME 2024 competition maths benchmark rose from 15.6% to 77.9% over training (the figure in the paper's January 2026 revision). DeepSeek credits part of the result to the base model, a 671-billion-parameter model whose pretraining text held "a substantial amount of mathematical and code-related content". That exposure, DeepSeek writes, lets the base model generate "plausible solution candidates, from which reinforcement learning can effectively identify and optimize high-quality outputs". To make sure a base model had seen no reasoning traces, DeepSeek repeated the recipe on Qwen2-Math-7B, released in August 2024, before OpenAI's first reasoning model. After about 10,000 training steps it scored 22.3% on AIME 2024, against 7.9% for the version of the same model fine-tuned to follow instructions. That check excludes text written by reasoning models; worked solutions written by people remain.

A chain of rows standing for reasoning steps appears in no corpus, so the methods that replace written steps with rows borrow their signal from written reasoning. Coconut is trained with a curriculum that replaces the written steps of a chain of thought with continuous thoughts, more of them at each stage. Trained on questions and answers alone, Coconut's GPT-2 model scored 14.4% on GSM8K, a benchmark of grade-school maths word problems, against 16.5% for the same model trained to answer with no reasoning. CODI (Shen et al. 2025) trains one model both to write its reasoning and to reason in rows, and aligns the second with the first. Coconut's authors also suspect that language pretraining works against the channel as models grow, since larger models "have already undergone extensive language-focused pre-training, making the transition to latent reasoning more challenging."

RL needs variety between attempts too, and a sampled token supplies it: each attempt draws different tokens from the model's probabilities, and the reward compares the outcomes. A row fed back without sampling gives every attempt at a prompt the same chain. Butt et al. (2025) state the problem for chains of soft tokens, each a probability-weighted mix of the input vectors that stand for tokens: the model "is not amenable to direct RL training via Reinforce-like algorithms, because of the absence of noise or random choices: the whole CoT is a deterministic and differentiable function of the prompt." Reinforce is the basic method of raising the probability of sampled choices in proportion to their reward. The alternative, [backpropagation](/wiki/ai/neural-network/backprop-one-weight) (the computation of how each weight should change) through every step of the chain, "leads to technical and memory challenges". Their fix adds random noise to each fed-back vector. With it, soft-token chains trained by RL matched written chains of thought trained the same way on single-attempt maths accuracy, in Llama and Qwen models of 3 to 8 billion parameters, and did better when 32 attempts were allowed. The best results came from training with soft tokens and then reasoning in ordinary tokens.

Looping in depth needs no such curriculum, since the loop runs inside each position and trains on the ordinary next-token objective; Huginn's authors write that their approach "does not require any specialized training data". Its pretraining mix was still "heavily skewed towards code and mathematical reasoning data", with maths instruction sets mixed in. The looped models built after Huginn were then taught to write their reasoning in text: Ouro's Thinking models (Zhu et al. 2025) by fine-tuning on about 8.3 million examples, mostly maths and code reasoning from public datasets, and Loopie by further training on 2 trillion tokens of instruction-following, reasoning, coding, maths and tool-use data, then reinforcement learning meant to make it produce "reliable thinking traces".

## Serving and training tools expect a fixed path

The software that serves a model also generates the attempts that RL scores, and it assumes every token takes the same path through the blocks. Ouro's looped models can stop looping early on a token. After supervised fine-tuning (SFT), the authors' RL experiments "did not yield significant performance gains over the final SFT checkpoint". They give the reason: "vLLM/SGLang provide fast rollouts via a fixed execution path, which breaks under LoopLM's variable-depth computation." vLLM and SGLang are open-source serving engines, a rollout is one generated attempt, and LoopLM is the paper's name for its looped models. A run with the loop count fixed at four "progressed normally but performance did not surpass the SFT checkpoint", which the authors put down to small models having little headroom left after extensive fine-tuning. Memory is a second mismatch. Each run of the loop naively needs its own [KV cache](/wiki/ai/llm/kv-cache), the stored keys and values of earlier positions, so Ouro, looping four times, needed four times the memory. Its authors could keep only the last loop's cache while generating, at a small cost in accuracy, but reusing caches while the model read the prompt cost more than 10 points on GSM8K.

Thinking Machines' Inkling 2 Mini runs a fixed number of passes. The company reports an RL run "that totaled 2.2T tokens over 2,000 steps" (2.2 trillion tokens), and a release with inference support in SGLang, vLLM and other open-source engines and RL fine-tuning support in three open-source training frameworks. It does not say whether that RL improved on supervised fine-tuning. On this evidence the rollout problem belongs to depth that varies from token to token, and a fixed loop count avoids it.

## What the measurements show

Where reasoning in vectors has been compared with reasoning in tokens, the models trained for it were small, and the tasks were mostly maths problems graded on the final answer.

| Method | Model | Task | Result | Baseline |
| --- | --- | --- | --- | --- |
| Coconut: final row fed back in place of written steps (Hao et al. 2024) | GPT-2 | GSM8K; ProsQA, a synthetic logic task | 34.1% on GSM8K; 97.0% on ProsQA, where a variant with the same curriculum and no continuous thoughts scored 95.5% | written chain of thought: 42.9% and 77.5% |
| CODI: the same channel, learned from a written-reasoning teacher (Shen et al. 2025) | GPT-2; Llama 3.2 1B | GSM8K | 99% of the baseline's accuracy on GPT-2, 90% on Llama | written chain of thought after fine-tuning |
| SIM-CoT: Coconut or CODI with step-level supervision (Wei et al. 2025) | GPT-2; Llama 3.1 8B | GSM8K | 44.8% on GPT-2, with Coconut; 64.1% on Llama, with CODI | written chain of thought after fine-tuning: 42.7% and 71.7% |
| Soft tokens trained by RL (Butt et al. 2025) | Llama 3.2 3B, Llama 3.1 8B, Qwen 2.5 3B | GSM8K, MATH-500, OlympiadBench | equal single-attempt accuracy; best when the trained model then reasons in ordinary tokens | written chain of thought trained by RL |
| Soft Thinking: soft tokens with no training (Zhang et al. 2025) | QwQ-32B; DeepSeek-R1 distilled into 32B and 70B models | maths, science and coding benchmarks | up to 2.48 points higher, with settings chosen on the reported results; Butt et al. found no such gain at 3B to 8B | the same models writing a sampled chain of thought |

The methods that replace written steps with vectors have mostly been fine-tuned or trained with RL on models of up to 8 billion parameters, and Soft Thinking reached 70 billion by leaving the model's weights untouched. A May 2026 preprint, LaTER (Li et al.), reports fine-tuning a 14-billion-parameter model to explore in vectors and then write a shortened chain of thought, and scoring 80.0% on AIME 2025, 10 points above the 70.0% the same model scored writing an ordinary chain of thought without that fine-tuning. Looped models write a chain of thought as well, so they are measured against standard models with more parameters, and the recurrent depth page has those results. There is also no agreed way to judge these methods. A 2026 survey of latent reasoning (Yu et al.) finds that evaluation "still relies predominantly on final-answer accuracy or on post hoc verbalization", words produced from the latent steps after the fact, and that "the field still lacks mature and widely accepted protocols for supervision and evaluation".

## Readable reasoning is also what overseers read

Safety researchers and labs give a further reason to keep reasoning in text: people, and models acting as monitors, can read it for signs of misbehaviour (Korbak et al. 2025). In January 2026 the Frontier Model Forum, an industry body whose members are Amazon, Anthropic, Google, Meta, Microsoft and OpenAI, recommended as an industry norm that developers, "all else equal, prefer architectures that require CoTs for serial reasoning, until interpretability methods can provide similar levels of insight", and [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) sets that recommendation beside the statements researchers and labs have made since July 2025. A plainer reason appears in DeepSeek-R1's training. A reward for keeping the reasoning in one language, added to counter the language mixing that [chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift) describes, caused "a slight degradation in the model's performance" in an ablation on a 7-billion-parameter model distilled from R1, where maths scores held level and coding slipped, and DeepSeek kept it because it "aligns with human preferences, making it more readable".

## What would change the balance

The *AI 2027* authors forecast that "by April 2027 the cost-benefit tradeoff looks much better for neuralese, due to developing better techniques and a larger fraction of the training being post-training", meaning the fine-tuning and RL that follow pretraining. The penalty they describe falls on text known in advance. In RL the model generates its own attempts one token at a time, so a larger RL share leaves less of training exposed to it; Arike makes the same argument, that "recurrent approaches become increasingly practical as more of the total compute goes toward RL rather than pretraining". The *AI 2027* authors also allow that "the AIs that first automate AI R&D will still be thinking in mostly-faithful English chains of thought."

Each cost above has a workaround from 2025 or 2026: multi-pass training for a feedback channel, shown at 1 billion parameters; noise that lets RL train a chain of soft tokens, shown at up to 8 billion; and a fixed loop count, with which a looped model of 26.4 billion total parameters was trained with RL and served on the standard engines. A November 2026 policy report by Davies and Bearman, citing Delaney et al., says there "may be competitive incentives to remove the natural-language bottleneck, as it could yield significant efficiency and capability gains." Released models, meanwhile, are completing more tasks without writing any reasoning down, a trend the opaque serial depth page follows.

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
- Yu et al., [The Latent Space: Foundation, Evolution, Mechanism, Ability, and Outlook](https://arxiv.org/abs/2604.02029), arXiv:2604.02029 (2026)
- Korbak, Balesni et al., [Chain of Thought Monitorability: A New and Fragile Opportunity for AI Safety](https://arxiv.org/abs/2507.11473), arXiv:2507.11473 (2025)
- Frontier Model Forum, [Chain of Thought Monitorability](https://www.frontiermodelforum.org/issue-briefs/chain-of-thought-monitorability/), issue brief, 27 January 2026
- Davies & Bearman, [Transparency Disclosures for Chain-of-Thought Monitorability](https://arxiv.org/abs/2611.13873), arXiv:2611.13873 (2026)
- Wang, Zhang et al., [SMELT: Scaling Laws for Compute-Matched MoE Looped Transformers](https://arxiv.org/abs/2609.01343), arXiv:2609.01343 (2026), preprint
