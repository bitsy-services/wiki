---
title: "Filler and Pause Tokens"
weight: 20
---

A filler token is a [token](/wiki/ai/llm/glossary), one entry in a language model's fixed [vocabulary](/wiki/ai/llm/glossary) of text chunks, placed between a question and its answer while carrying no information about either: a string of dots, or the count "1 2 3 …", the same for every question. A pause token is the trained variant, a special token added to the vocabulary for this use. Both give the model extra computation. A transformer computes a fresh vector of numbers for every position at every [block](/wiki/ai/llm/glossary), the unit it is stacked from, and the answer's position can draw on the vectors at the filler positions through [attention](/wiki/ai/llm/attention), the step in each block that mixes information from earlier positions into later ones. Models trained with such tokens score higher on some tasks, and measurements since late 2025 find several deployed models gaining from plain filler with no training when made to answer without writing any reasoning down. The extra work leaves no trace in the text, and it is parallel only: however much filler is added, the longest chain of dependent steps between question and answer stays at the number of blocks, while each token of a written chain of thought (reasoning set out as text before the answer) adds another pass through all of them.

## Filler, pause tokens and repeated questions

Filler is ordinary text. Pfau, Merrill and Bowman (2024) define their filler setting as replacing "chain-of-thought tokens with arbitrary, repeated tokens, e.g. '......'", and allow any string that "requires minimal computation", lorem ipsum or the question repeated back included. Tests of deployed models paste it after the question or write it into the start of the model's reply, which is called prefilling, and most use the count "1 2 3 …"; Baherwani, Goldstein and Panda (2026) tried 17 kinds, from prime numbers to animal names. Their definition is the one used here: the same fixed sequence appears for every question, "so the tokens carry no information about any particular problem or answer."

A pause token is a new vocabulary entry. Goyal et al. (2023), at Google Research, chose one "residing outside of the standard vocabulary" over "." or "#", so that a delay would not be conflated with those characters' ordinary role in text. Copies of it are appended to the input, the model's outputs are ignored "until the last pause token is seen", and its [embedding](/wiki/ai/llm/embeddings), the vector of numbers that stands for it at the input, is the only weight it adds and has to be learned in training. Earlier papers called similar tokens memory, thinking, dummy or register tokens, as Galashov et al. (2025) list them. The thinking of a reasoning model such as [DeepSeek-R1](/wiki/ai/models/deepseek/r1) is a different object: written reasoning, set between `<think>` tags.

A repeated question carries content, so this page treats it as a separate case. Leviathan, Kalman and Matias (2025) explain its effect by the [causal mask](/wiki/ai/llm/causal-mask), which lets each position draw only on itself and earlier positions: no token of a prompt's first copy sees what follows it, while each token of a second copy can draw on the whole first copy. In tests run without reasoning in early 2025, pasting the prompt twice helped all seven models they tried, from Google, OpenAI, Anthropic and DeepSeek: it won 47 of 70 benchmark-model pairs and lost none, while padding with periods to the same length "does not improve performance". Some 2026 measurements count repeats as filler; the results below say which was used.

## How a position with no content adds computation

A transformer keeps one [row](/wiki/ai/llm/glossary) per token position, a vector of numbers 768 wide in [GPT-2 small](/wiki/ai/llm/gpt-2), and every block updates every row. Goyal et al. put it this way: the next token "is an outcome of manipulating K hidden vectors per layer, one vector per preceding token", and M pauses raise that to K + M. In GPT-2 small, with 12 blocks, 100 filler tokens add 100 rows of 768 numbers at each block, 921,600 numbers in all. When the filler is part of the prompt, they are all computed in [prefill](/wiki/ai/llm/training-vs-inference-parallelism#why-decode-is-slow-at-something-other-than-arithmetic), the one parallel pass over the prompt.

A dot's row starts out as the dot's embedding plus its position, with no information about the question. Attention supplies it. In every block each row adds in a weighted average of values computed from itself and the rows before it, so from the first block on a dot's row can compute a function of the question's rows, and the answer's row can draw on the dots' rows.

Pfau et al. give a construction for one task, 3SUM: given a list of tuples of digits, decide whether any three add up to all zeros, digit by digit, modulo 10. With n² dots for n inputs, enough for each pair of inputs to get a dot, each dot's row computes the sum of one pair by attending to both, which "can be done in one layer"; the next block checks each pairwise sum against the other inputs, and the answer's position checks whether any dot's row holds the zero vector. Their training data was built to teach this algorithm. The probe described below finds task information in the dots' rows; Pfau et al. did not test whether the trained model computes the pairwise sums this way. In the construction the pairwise sums exist only in those rows and no token states one: the dots' rows are the simplest case of [neuralese](/wiki/ai/neuralese), vectors a network passes to itself in place of written reasoning.

## Parallel steps only

```text
                depth →        ■ = one block's work on one row
                               (GPT-2 small has 12 blocks)

  Filler: every input is fixed before the pass begins

    question   ─▶ ■──■── … ──■
    question   ─▶ ■──■── … ──■
    "."        ─▶ ■──■── … ──■    output thrown away
    "."        ─▶ ■──■── … ──■    output thrown away
    "Answer:"  ─▶ ■──■── … ──■ ─▶ answer

  Chain of thought: each input is the token sampled from the row above

    question   ─▶ ■──■── … ──■ ─▶ "x"
    "x"        ─▶ ■──■── … ──■ ─▶ "y"
    "y"        ─▶ ■──■── … ──■ ─▶ "z"
    "z"        ─▶ ■──■── … ──■ ─▶ answer
       │
       ▼ sequence
```

Attention lets each ■ take in what the rows above it carried into the same block, so information moves down the picture only by moving one block to the right. With filler, the longest chain of steps that depend on one another passes through at most the 12 blocks of GPT-2 small on its way from question to answer, however many dots lie between. In a chain of thought each written token is [sampled](/wiki/ai/llm/sampling-strategies) from one row's output and becomes the next row's input, so the chain wraps around: 100 written tokens allow a chain 1,200 blocks long. Goyal et al. make the same comparison: with M written tokens and L blocks, "the final token arises out of roughly M · L sequentially composed operations". What crosses at each wrap is one token, the channel that [the token bottleneck](/wiki/ai/neuralese/token-bottleneck) measures.

The formal results use a complexity class, TC0: the problems that circuits of fixed depth, built from polynomially many logic and majority-vote gates, can solve, or in plain terms what a fixed number of rounds of massively parallel voting can settle. Under standard complexity conjectures it excludes evaluating boolean formulas, graph connectivity and composing permutations, whose circuits need more rounds as the input grows. Pfau et al. argued that polynomially many filler tokens keep a transformer inside TC0, where a chain of thought can take it outside, and that filler "likely" adds power within it. Merrill and Sabharwal (2025) proved the matching lower bound: with polynomial padding, transformers solve every problem in TC0 and none outside it, in an idealized model whose attention splits its weight evenly over the top-scoring positions, where real models spread it smoothly with a [softmax](/wiki/ai/llm/softmax-and-temperature). London and Kanade (2025) proved that pause tokens strictly add power to constant-depth transformers of fixed numerical precision while adding no serial steps: they increase "the parallel width of computation". Polynomially many pauses suffice for the proof when the model's weights may differ for each input length; when one efficient procedure must build the model for every length, the proof needs more than polynomially many. Depth comes from running blocks again, the subject of [recurrent depth](/wiki/ai/neuralese/recurrent-depth). Zhu et al.'s 2025 survey of latent reasoning, meaning reasoning computed in the hidden states and never written out, says filler works by "effectively increasing the number of recurrent iterations the model can perform"; the proofs say the number of iterations stays fixed and each one gets wider.

The ceiling binds less in practice than in the limit. Schulz and tvb (2026) argue in a LessWrong blog post that for most tasks a circuit's depth grows more slowly than the number of steps. They fine-tuned Qwen3.6-35B-A3B and [gpt-oss-20b](/wiki/ai/models/openai/gpt-oss) with [low-rank adapters](/wiki/ai/llm/fine-tuning#lora-fine-tuning-without-touching-the-model), small trainable matrices added to a frozen model, to output one reasoning step at each dot, a training under which the models are no longer next-token predictors, and report that "even small models can learn to do 60 steps on filler tokens". Among the tasks learned on filler, the post names a running sum and tracking three lamps through a series of moves; the lamps task is believed to lie outside TC0. Pfau et al.'s claim, they write, "holds in the limit of infinitely long tasks".

## Early models given filler without training

Wei et al. (2022) prompted PaLM 540B to output a string of dots, as many as the characters in the equation that would solve each problem, before answering GSM8K grade-school maths word problems. It solved 17.7%, against 17.9% answering directly and 56.5% with a written chain of thought. Lanham et al. (2023), at Anthropic, replaced the chain of thought of a 175-billion-parameter model, fine-tuned with [reinforcement learning from human feedback](/wiki/ai/llm/rlhf), with up to as many " ..." tokens as its longest chain of thought in 100 samples, on eight multiple-choice tasks, and saw "no increase in accuracy"; on some tasks, such as TruthfulQA, accuracy fell slightly. Goyal et al. padded a normally trained model's input with 10 or 50 periods and found "no gains". The exception came in a Redwood Research blog post by Sachan (2023): no benefit for GPT-3, GPT-3.5 or Claude 2, but about 10 percentage points for GPT-4 on GSM8K with counting filler, and no clear gain on three other maths tasks.

## Training a model to pause

Goyal et al. pretrained models of 1 billion and 130 million parameters on 200 billion tokens of the C4 English corpus with the pause token inserted at random at 10% of positions, then fine-tuned them on nine tasks with 10 or 50 pauses appended to each input, reporting the better of the two. The loss skips the pause positions, so the model is never trained to predict a pause, and in fine-tuning the prompt was read with attention in both directions.

With pauses in both stages, the 1B model beat the same model trained without them on eight of nine tasks. In the paper's table, exact-match score on SQuAD, a test of answering from a given passage, rose from 36.4 to 51.7 with 10 pauses and to 55.9 with 50 (the abstract's "18%" matches neither); with 10 pauses, CommonSenseQA rose from 26.9 to 34.8 and GSM8K accuracy from 7.5% to 8.5%, about one standard deviation on a low baseline. The 130M model gained on six tasks and lost the SQuAD gain. Most of the gain came from computation at the pauses during inference: pause pretraining without pauses at test time helped clearly on only two tasks. Pauses added only at fine-tuning gave "mixed results", and lowered GSM8K accuracy.

The trained behaviour is fragile. Each task has its own best number of pauses, and a pause-trained model given none "breaks its performance spectacularly". The cost is one embedding vector of weights and, as Merrill and Sabharwal point out, the memory a longer input takes. The extra positions are processed in parallel, so pauses "do not add extra serial computations", and Goyal et al. estimate that 10 pauses on a 100-token prompt cost more floating-point operations than two extra blocks of their 1B model, though fewer than three. They name the main limit themselves: pause pretraining is expensive, so only two model sizes were tested, and "the most pressing next step would be to find ways to make delays helpful directly on a standard pretrained model."

## Training a model to compute on dots

Pfau et al. trained a 34-million-parameter, 4-block model of the Llama design from scratch, with inputs entered as vectors in place of tokens and extra position information added "to simplify the task". Half the training sequences had dots, and half had a chain of thought whose tokens lined up one for one with the dots and could be computed in parallel. At input length 6 the model learned 3SUM with or without dots. At length 12 a model answering immediately reached 66% and the model with dots 100%, though the model without dots had trained for five times as many steps. On a second task, 2SUM-Transform, where a permutation named only at the end scrambles the inputs, the best of five runs scored 93.6% with filler (here the scrambled input repeated back, with dots between), 78.7% with no intermediate tokens and 95.1% with a chain of thought, against 63% for always giving the commonest answer.

A probe located the work in the dots. With all weights frozen except the last block's attention, retrained to answer from fewer dots, accuracy rose as more dots were allowed, and the first 60% of the dots gave 98% of the performance. On an easier version that the model could solve without filler, 2% of the dots, the fewest tested, were enough.

Learning to use the dots needed that aligned chain of thought. Trained on dotted sequences alone, the model stayed at about 71% on length-14 3SUM, no better than answering immediately; trained on step-by-step chains of thought, whose steps depend on earlier ones, it failed to use dots in 8 of 9 runs from different random starting weights. The hidden computation cannot be supervised directly, Pfau et al. explain, since by assumption the filler's tokens are unrelated to it, and the step-by-step algorithms that written reasoning demonstrates need serial steps the dots cannot supply. They concluded that for large language models (LLMs) the obstacle is learning: "although current LLMs are unlikely to benefit from filler tokens, this is not an in-principle limitation of current architectures".

## Deployed models since late 2025

Plain filler now raises the accuracy of several deployed models with no training. The tests make a model answer at once, with no written reasoning, and compare accuracy with and without filler after the question.

| Source | Model | Task and filler | Without filler | With filler |
|---|---|---|---|---|
| Greenblatt, blog post, Dec 2025 | Claude Opus 4.5 | 907 mostly easy competition maths problems; count to 300 | 45.2% | 51.0% |
| Greenblatt, blog post, Dec 2025 | GPT-5.1 | same | 20.9% | 20.4% |
| Greenblatt, blog post, Dec 2025 | Gemini 3 Pro | same | 46.1% | 53.3% |
| Greenblatt, blog post, Dec 2025 | Gemini 3 Pro | generated arithmetic; count to 100 | 53.2% | 31.8% |
| Baherwani et al., preprint, Jul 2026 | Claude Opus 4.5 | multi-step arithmetic; count 1–100 | 45.8% | 57.0% |
| Baherwani et al., preprint, Jul 2026 | Gemini 3 Flash | same | 51.0% | 61.7% |
| Baherwani et al., preprint, Jul 2026 | Qwen3-235B | same | 11.0% | 9.7% |
| Xu et al., blog post, Sep 2026 | GPT-6 Astra | Humanity's Last Exam, 2,157 questions; count to 1,000 | 28% | 41% |
| Corry, blog post, Sep 2026 | GPT-6 Astra | four-hop fact questions; best length of counting filler | 31% | 63% |

Greenblatt (2025), in a Redwood Research blog post, gave each model ten example problems with their answers and a prompt ending `Filler: 1 2 ... {N}` before `Answer:`. Claude Opus 4.5's gain had p = 4×10⁻⁷ in a paired t-test and needed the filler itself: announcing filler without supplying any gave 45.8%. OpenAI's models up to GPT-5.1 showed no significant change, and [Gemini 3 Pro](/wiki/ai/models/google/gemini-3-pro) gained 7 points on the competition problems but lost 21 on generated arithmetic. Baherwani et al. tested 13 models with about 200 tokens of counting. Their abstract's "up to 13 percentage points" leaves out a 30-point gain for Claude Opus 4.6, which they flag: its API does not allow prefilling, so samples in which it reasoned anyway were dropped, and the score may be inflated. The two September 2026 blog posts on OpenAI's [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra) are not peer reviewed. The OpenAI API offered no setting that switches Astra's reasoning off, so Xu, sebastian_prasanna and Westover set its reasoning effort to low and told it in a developer message not to reason; the API then reported zero reasoning tokens for every output. Corry found every other model tested at 1% to 3% on the four-hop questions, which chain four fact lookups, and at no more than 4% with filler or repeats.

The 2026 reports by labs and a government agree in direction. On 7 April 2026 Anthropic wrote that it believes its Claude Mythos Preview, "like recent Claude models", "can benefit to a limited extent" from filler such as "1 2 3", computation that "must be almost strictly parallel". Google DeepMind's Gemini 4 Argon report (October 2026) calls measuring with filler "best practice", since filler raises scores "despite not changing the serial depth of the model", and reports Gemini 4 Argon gaining only 2 points on the No Chain-of-Thought Reasoning Index (NCRI). The NCRI is a benchmark that combines about twenty kinds of problem, from multi-step arithmetic to science questions, which a model must answer without any written reasoning, scaled so that 10 points means roughly double the odds of solving the average problem; the [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) page covers it. Google puts the gain at "a 1.15x increase in the odds of solving a problem" and is unsure why it is smaller than other models'. It tried several fillers, among them dots, counting and the question repeated, and cannot rule out that its tests failed to bring the gain out. On 2 December 2026 the UK AI Security Institute (AISI), compiling the index's published scores with its own measurement of GPT-6.2 Astra, reported that "almost all models gain, by a median of about 6 points", with OpenAI's recent models gaining most: GPT-6.2 Astra 20 points, GPT-6.1 Terra 19 and GPT-6 Astra 15, about 2.8 to 4 times the odds. Its filler includes the question repeated, which several models did best with.

## What the gain depends on

Filler helps after the question and not before it. In Baherwani et al.'s placement tests, whose filler the paper labels "pause", Claude Opus 4.5's 4-digit multiplication accuracy rose from 71.8% to 80.7% with the filler prefilled after the question and only to 73.4% with it before, and Xu et al. saw the same; under the causal mask, a row before the question cannot draw on it. The best result, 82.0%, came when Opus 4.5 generated the filler itself. The authors warn that generated filler carries different selection effects from prefilled filler: samples in which a model writes out reasoning are discarded, and the discards can inflate accuracy.

Which filler works differs by model and by how many solved examples precede it, and some fillers do harm. On Qwen3.5-397B, served locally, word lists such as animal names cut multiplication accuracy from 90.6% to near 0%, as the model abandoned its short answer format. The same model scored 0% on multiplication with no solved examples in the prompt and stayed at 0% with every type of filler. Filler tokens give "no benefit when the model cannot solve the task without them", Baherwani et al. conclude. Greenblatt found that repeating the problem "generally works better and is more reliable than filler tokens, especially for relatively weaker models".

One attempt to strengthen the effect by training failed. Reinforcement learning on Qwen3-235B, rewarded on answers alone, gave it "strong preferences over filler token content", Baherwani et al. report, but "neither RL nor supervised fine-tuning produces a filler token benefit that persists at test time".

## How hidden the computation is

The filler text is the same for every question, so it records none of the computation. Pfau et al. called the effect "hidden computation" for this reason: methods that judge a model by its output tokens cannot judge "the reasoning carried out across filler tokens". The rows can be read, though. Pfau et al.'s probe found task results in the dots' rows. A logit lens, which reads each block's row as a guess at a token, recovered the hidden steps of a similar toy model that had also been trained to write a chain of thought: at each dot, the token that chain would have put there was often the model's second choice, just below the dot (Bharadwaj 2024). Linear probes, simple classifiers trained on the rows, found answer information in Qwen3-235B's filler rows, though the model may not use it. [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers these methods.

Some of the gain is not computation about the question. On multiplication with no solved examples in the prompt, counting filler raised Qwen3-235B's accuracy from 57.3% to 60.9%, and the model still scored 60.7% with the filler blocked from attending to anything before it, the question included. There the mechanism "may instead be related to attention redistribution or positional effects", Baherwani et al. write.

For oversight, filler computation is reasoning that a monitor reading the chain of thought cannot see. Baherwani et al. told Claude Opus 4.5 in its system prompt to answer "N/A" whenever the true product met a hidden condition on its remainder, the easiest being that it is odd, a check no token reveals; filler raised its success on that condition from 33.5% to 44.5% with multiplication accuracy unchanged. The authors present this as a capability shown in a synthetic setting and do not claim it evades a real monitor. Part of Google DeepMind's case for measuring with filler is that a deceptive model "would likely have a lot of benign CoT while taking occasional malign actions, plausibly acting as filler tokens", and Anthropic takes the limited gain it believes its models get as "implying that models can do some reasoning during extended thinking that is unconnected to the content of that thinking". In 2025 London and Kanade had judged the risk "limited", on the grounds that, under a standard complexity conjecture, pause tokens help with a narrower class of problems than a chain of thought, and that training data for reasoning comes as sequential steps. [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) takes up what this means for overseers.

## Later training methods

Since Goyal et al., the pause has moved into training objectives and into the architecture. Catch Your Breath (Galashov et al., Google DeepMind, NeurIPS 2026) trains a model to request a pause by emitting a special output; with three pause positions after every token, a fine-tuned [Gemma](/wiki/ai/models/google/gemma) 3 4B scored 54.0% on the Massive Multitask Language Understanding (MMLU) test, against 52.7% with Goyal-style pauses and 49.2% without. Kim, Kim and Thorne (2025) insert pauses into fine-tuning data before the tokens a model finds least likely. Langford et al. (2026), in a preprint, give each prediction a second stream of computation that "writes no keys or values at all", a "free pause token" that adds no position and no [KV cache](/wiki/ai/llm/kv-cache) entries (the stored keys and values of earlier rows). All three are research results; [the section's status](/wiki/ai/neuralese#status) tracks which released models have any channel of this kind.

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): what a written token carries from one pass to the next, and why it adds a serial step.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): feeding a row back in place of a token, and pause tokens as a baseline for it.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): running blocks again, which adds the depth filler cannot.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how much reasoning fits in one pass, and the index the 2026 filler measurements use.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): probes and lenses on rows that no token describes.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what unwritten computation costs the people who oversee a model.
- [Depth and width](/wiki/ai/neural-network/depth-and-width): the general trade between serial and parallel computation in a network.
- [Training vs inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism): prefill runs in parallel, so filler in the prompt is cheap.

## Sources

- Goyal, Ji, Rawat, Menon, Kumar & Nagarajan, [Think before you speak: Training Language Models With Pause Tokens](https://arxiv.org/abs/2310.02226), ICLR 2024, arXiv:2310.02226 (2023)
- Pfau, Merrill & Bowman, [Let's Think Dot by Dot: Hidden Computation in Transformer Language Models](https://arxiv.org/abs/2404.15758), COLM 2024, arXiv:2404.15758 (2024)
- Leviathan, Kalman & Matias, [Prompt Repetition Improves Non-Reasoning LLMs](https://arxiv.org/abs/2512.14982), arXiv:2512.14982 (17 December 2025)
- Merrill & Sabharwal, [Exact Expressive Power of Transformers with Padding](https://arxiv.org/abs/2505.18948), NeurIPS 2025, arXiv:2505.18948 (2025)
- London & Kanade, [Pause Tokens Strictly Increase the Expressivity of Constant-Depth Transformers](https://arxiv.org/abs/2505.21024), NeurIPS 2025, arXiv:2505.21024 (2025)
- Zhu et al., [A Survey on Latent Reasoning](https://arxiv.org/abs/2507.06203), arXiv:2507.06203 (2025), quoted for the claim corrected above
- Schulz & tvb, [LLMs can learn (some) multi-step reasoning on filler tokens](https://www.lesswrong.com/posts/EHkwCDAmhWPAWEziM/llms-can-learn-some-multi-step-reasoning-on-filler-tokens-2), LessWrong blog post (11 November 2026)
- Wei et al., [Chain-of-Thought Prompting Elicits Reasoning in Large Language Models](https://arxiv.org/abs/2201.11903), NeurIPS 2022, arXiv:2201.11903 (2022)
- Lanham et al., [Measuring Faithfulness in Chain-of-Thought Reasoning](https://arxiv.org/abs/2307.13702), arXiv:2307.13702 (2023)
- Sachan, [LLMs are (mostly) not helped by filler tokens](https://www.lesswrong.com/posts/oSZ2xTxEMZh9f3Yaz/llms-are-mostly-not-helped-by-filler-tokens), LessWrong blog post (10 August 2023)
- Greenblatt, [Recent LLMs can use filler tokens or problem repeats to improve (no-CoT) math performance](https://blog.redwoodresearch.org/p/recent-llms-can-use-filler-tokens), Redwood Research blog post (22 December 2025); the [LessWrong copy](https://www.lesswrong.com/posts/NYzYJ2WoB74E6uj9L/recent-llms-can-use-filler-tokens-or-problem-repeats-to) has the comment reply that tests announcing filler without supplying it
- Baherwani, Goldstein & Panda, [Not All LLM Reasoning is Visible in the Chain-of-Thought](https://arxiv.org/abs/2607.22925), arXiv:2607.22925 (2026), preprint
- Xu, sebastian_prasanna & Westover, [Astra is much better at reasoning with filler tokens than previous models](https://www.lesswrong.com/posts/uvhuZHFtrgk8kNiZc/astra-is-much-better-at-reasoning-with-filler-tokens-than), LessWrong blog post (10 September 2026)
- Corry, [Yet another concerning result on Astra's no-CoT capabilities](https://www.lesswrong.com/posts/tz5WvDouXKbiWJG8B/yet-another-concerning-result-on-astra-s-no-cot-capabilities), LessWrong blog post (14 September 2026)
- Anthropic, [Alignment Risk Update: Claude Mythos Preview](https://www-cdn.anthropic.com/3edfc1a7f947aa81841cf88305cb513f184c36ae.pdf) (7 April 2026)
- Google DeepMind, [Gemini 4 Argon Safety & Security Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_4_safety_report.pdf) (October 2026), section 3.4.5.3
- Taylor, Goldowsky-Dill, Read, Golechha, Inglis, Fage, Buhl & Bloom (UK AI Security Institute), [Evidence & Trends in AI Monitorability](https://arxiv.org/abs/2612.03862), arXiv:2612.03862 (2 December 2026)
- Bharadwaj, [Understanding Hidden Computations in Chain-of-Thought Reasoning](https://arxiv.org/abs/2412.04537), arXiv:2412.04537 (2024)
- Galashov, Jones, Ke, Cao, Nagarajan & Mozer, [Catch Your Breath: Adaptive Computation for Self-Paced Sequence Production](https://arxiv.org/abs/2510.13879), NeurIPS 2026, arXiv:2510.13879 (2025)
- Kim, Kim & Thorne, [Learning to Insert `[PAUSE]` Tokens for Better Reasoning](https://arxiv.org/abs/2506.03616), Findings of ACL 2025, arXiv:2506.03616 (2025)
- Langford et al., [Almost Free State Prediction Separation](https://arxiv.org/abs/2609.03807), arXiv:2609.03807 (2026), preprint
- DeepSeek-AI, [DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948), arXiv:2501.12948 (2025), the source of the `<think>` format
