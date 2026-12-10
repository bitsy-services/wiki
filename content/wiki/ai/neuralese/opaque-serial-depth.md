---
title: "Opaque Serial Depth"
weight: 50
---

Opaque serial depth is the length of the longest chain of dependent computation a model can carry out between two states a person can read, such as two consecutive [tokens](/wiki/ai/llm/tokenization) of its written reasoning, where a token is one of the word-sized chunks of text a model writes. Brown-Cohen, Lindner and Shah of Google DeepMind defined it in March 2026 as the number of steps on the longest path through a circuit that computes what the model computes. For a standard transformer, whose readable states are its tokens, it is the depth of one forward pass, the single run through all of the model's [blocks](/wiki/ai/llm/glossary) (its repeated stages) that produces one token: on paper, about 4,500 to 12,000 circuit steps for the Gemma 3 models by Brown-Cohen et al.'s count, depending on model size; a looser rule for what counts as one step puts the smallest model below 2,000. Tests of what trained models solve with their written reasoning switched off measure behaviour instead: they are evidence about opaque reasoning, not counts of opaque serial depth. On such tests Google DeepMind estimated in October 2026 that Gemini 4 Argon completes about 5.5 dependent steps of arithmetic in one forward pass half the time. In December 2026 the UK AI Security Institute (AISI) estimated that [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra), answering without written reasoning and with each problem repeated five times in its prompt, has a 50% chance of solving competition maths problems that take a strong student about 40 minutes (95% interval 28 to 64), where UK AISI's fit to earlier models predicted about 4 minutes. Astra solves 88% of the benchmark's problems, and UK AISI warns that so near the ceiling its fit "can overestimate the horizon". Both kinds of number depend on which states one agrees to call readable.

## What counts as a step

Brown-Cohen et al. take circuit depth from complexity theory. A circuit is a network of gates wired without loops, each gate taking one or two numbers and producing one, and its depth is the number of gates on the longest path from an input to an output. The allowed gates are associative operations on two numbers, such as addition, multiplication or maximum, and functions of one number built from smooth pieces, such as max(0, *x*). Summing many numbers is a tree of pairwise additions and takes about log2 of their count in levels. A dot product of two vectors of 768 numbers, the width of a [row](/wiki/ai/llm/glossary) (one position's vector) in GPT-2 small, is one level of multiplications done all at once and then 10 levels of additions: 11 in all. Depth counts what must happen in sequence; in the authors' words, it quantifies "the minimum serial computation needed to compute *f*, while allowing vast parallel reasoning."

The depth of a network is the depth of the shallowest circuit computing the same function among circuits whose size is polynomial in the number of weights; the size limit rules out a circuit that looks every input up in a table. Finding the shallowest circuit is likely intractable, so every published figure is an upper bound: someone builds one circuit that computes the network and counts its depth.

## What counts as readable

For a whole run of generation the circuit contains one copy of the network per output token, with each copy's outputs wired into the inputs of the copies after it. Some nodes are marked interpretable, at minimum the input and output tokens, and the opaque serial depth is the length of the longest path that runs between interpretable nodes without passing through one. When an ordinary transformer's [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), the reasoning it writes out as tokens before answering, counts as readable, that path is one forward pass.

Which nodes count is a choice, and it decides the answer. The authors write that "there is not a clean, formal definition that captures what we want, and these determinations will likely involve significant judgment calls." They offer two tests. One asks whether questions about the model's reasoning can be answered from the node alone. The other asks what training made the node do: a node trained to imitate human text, or to look good to people, has a natural-language prior and should be readable, and other training incentives weaken the case. By the second test the chain of thought of a model fine-tuned to follow instructions is readable. That of a reasoning model, trained by [reinforcement learning](/wiki/ai/llm/rlhf) with rewards for completing tasks, probably still is; vectors fed back in place of tokens may or may not be; and the model's internal activations are not.

Sheffield, Westover, Finnveden, Pan, Stastny and Greenblatt of Redwood Research (November 2026) turned the second test into a rule that can be applied to an architecture before training. A node counts as readable if a pretrained language prior set it up to produce natural-language tokens, its outputs were not widened beyond those tokens, and the model was not modified to read them as another kind of data. Ordinary post-training, reinforcement learning included, leaves a chain of thought readable under this rule even if it has become hard to read in practice. The two rules can disagree: Brown-Cohen et al. count a chain of thought made of probability-weighted mixtures of tokens as readable, since it is still built from tokens, and Sheffield et al. exclude it, since it widens the output space.

## How deep one forward pass is on paper

Counting by hand, with only input and output tokens readable, Brown-Cohen et al. bound one forward pass of each [Gemma 3](/wiki/ai/models/google/gemma) model at its maximum context length, 32,768 tokens for the 1B model and about 128,000 for the others:

| Model | Blocks | Bound by hand | Bound from the automated calculator |
| --- | --- | --- | --- |
| Gemma 3 1B | 26 | 4,490 | 5,728 |
| Gemma 3 4B | 34 | 6,206 | 7,958 |
| Gemma 3 12B | 48 | 8,754 | 11,268 |
| Gemma 3 27B | 62 | 11,662 | 14,856 |

The unit is a circuit level, and the hand counts come to about 170 to 190 levels per block, so these figures cannot be set against a count of blocks. Context length enters only through its logarithm, in the sums over earlier positions inside attention: the 1B model's bound is 4,370 + 8 log2 *T* for a context of *T* tokens. The automated calculator, released as open source, reads a model's implementation in Google's JAX numerical library and comes out about 28% above the hand counts, because it misses rearrangements such as folding a bias into a sum.

What counts as one gate changes the unit being counted. Sheffield et al. accept any function of two 32-bit values as a gate, a looser rule than Brown-Cohen et al.'s, so one of their levels can hold more work, and their counts are in a different unit from Brown-Cohen et al.'s. Their rule lets them pack two 16-bit activations into each 32-bit word and fold the weight multiplications into the first level of additions; with normalizations also deferred, they bound Gemma 3 1B at 1,954. Their approximation for a standard transformer with full attention, under the same rule, gives about 790 levels for GPT-2 small, 66 per block, a count that cannot be compared with the 170 to 190 per block above:

```text
depth ≈ L × (3⌈log2 d⌉ + ⌈log2(d/h)⌉ + ⌈log2 m⌉ + ⌈log2 S⌉ + 8)

GPT-2 small: L = 12 blocks, d = 768, h = 12 heads, m = 3,072, S = 1,024
depth ≈ 12 × (30 + 6 + 12 + 10 + 8) = 12 × 66 = 792
```

Here *L* is the number of blocks, *d* the row width, *h* the number of [attention heads](/wiki/ai/llm/multi-head-attention), *m* the width of the [MLP](/wiki/ai/llm/the-mlp) and *S* the context length; the authors say the added constant depends on details such as numeric precision.

Brown-Cohen et al. also ran the calculator on a [mixture-of-experts](/wiki/ai/llm/mixture-of-experts) transformer, one that routes each token through a few of many parallel MLPs, built for the test with 28 blocks, 11B of 91B parameters active per token and a 512-token context. It came out at 4,096, against 11,268 for the 48-block Gemma 3 12B at full context, and the authors conclude that mixture of experts "likely decreases serial depth relative to dense architectures." A later Google DeepMind paper reports one pair the other way round, at a 256,000-token context: 21,235 for the mixture-of-experts Gemma 4 26B `A4B` and 13,750 for the dense Gemma 4 31B. Its authors note that for a mixture-of-experts model the calculator also counts a sort of the tokens by expert, done only for efficiency, which "does not actually contribute to the serial depth". The calculator cannot remove the sort, and its cost grows with context length, so the pair does not show that mixture of experts adds depth.

## How other architectures change it

The same counting gives asymptotic bounds, proved by construction, for other designs. With *L* blocks (Brown-Cohen et al. count attention and the MLP separately, which changes only a constant factor), *T* tokens, row width *D* and *T*cot thoughts fed back without being written:

| Architecture | Readable nodes | Opaque serial depth |
| --- | --- | --- |
| Standard transformer | every token | O(*L* (log *T* + log *D*)): one forward pass |
| Recurrent network, passing a state from each token to the next | every token | O((*L* + *T*) log *D*): a bound that grows with the number of tokens |
| [Continuous thought](/wiki/ai/neuralese/continuous-thought), feeding the final row back as the next input | input and output tokens | O(*L* *T*cot (log *T* + log *D*)): one forward pass per unwritten thought |
| Memory that keeps vectors across queries | tokens; the memory is unreadable | no bound in terms of *L*, *T* and *D* |
| Text diffusion, refining a block of tokens over several steps | the tokens at every step | the depth of one step |

The continuous-thought row assumes the fed-back vectors are unreadable; the authors note that a logit lens, which reads an intermediate vector as if it were the final row, might make them readable. The recurrent row's bound comes from computing the state one token after another; Sheffield et al. point out that some recurrent designs, such as Mamba, can also be evaluated in parallel at a logarithmic cost in depth, which leaves them only moderately deeper than a comparable transformer. They also add looping: a transformer that repeats its whole forward pass *k* times between tokens has *k* times the depth ([recurrent depth](/wiki/ai/neuralese/recurrent-depth)).

Two designs with the same depth can still differ in how much of their reasoning a reader can follow. In Brown-Cohen et al.'s example, a text diffusion model's intermediate state changes from "The answer is 8" to "The answer is 7": a reader sees the guess change, but "we would have to do more work to understand the reasoning that drove the change."

## Tests with written reasoning switched off

A circuit count bounds what an architecture permits. What a trained model does with it is measured by switching off its written reasoning and testing it. Where the API offers no setting that switches reasoning off, as for GPT-6 Astra, UK AISI set reasoning effort to low and instructed the model that its reasoning "must be a fixed boilerplate paragraph followed by the answer", scoring any other reasoning as wrong. By late 2026 the tests rested on these instruments:

- Google DeepMind, following Neel Nanda (2026), counts serial steps per pass. It takes synthetic tasks whose problems need a known number of serial steps, fits a sigmoid of success against the number of steps with a difficulty parameter per problem, and reads off how many steps the model completes with 50% probability.
- The No Chain-of-Thought Reasoning Index (NCRI), also Nanda's, is one score that combines about twenty kinds of problem, "from multi-step arithmetic, sudoku and shortest paths to maths word problems and science questions", which a model must answer without any written reasoning. One of its datasets, Brew, is "a task about repeatedly applying lookup tables provided in the prompt, framed as brewing color-changing potions." The score is scaled so that 10 points mean roughly double the odds of solving the average problem.
- The no-chain-of-thought time horizon gives ability in human time: the length of task, by how long a person needs, that a model completes at 50% reliability. UK AISI uses Redwood Research's maths version, 907 competition problems, each with an estimate of how long a median participant in the AIME, a competition for strong high-school students, needs.

Scores in brackets below were taken with filler tokens, text such as counting from 1 to 512 placed after the question, which Google DeepMind says can raise a score "despite not changing the serial depth of the model" and treats as best practice to include ([filler tokens](/wiki/ai/neuralese/filler-tokens)).

| Measure | Model | Result | Source, date | Conditions |
| --- | --- | --- | --- | --- |
| Serial steps of arithmetic per pass, at 50% | Gemini 4 Argon | 5.5 | Google DeepMind, October 2026 | Google's own models: Gemini 3.8 Flash 4.2, Gemini 3.1 Pro 3.6 |
| NCRI | GPT-6 Astra | 159 (173.9) | Nanda (2026), as reported by Google DeepMind | |
| NCRI | Gemini 4 Argon | 150.3 (152.1) | Google DeepMind, October 2026 | UK AISI lists 151.2 from the benchmark's published scores |
| NCRI | Claude Mythos 5.2 | 150.6 | UK AISI, December 2026 | measured by UK AISI on Claude Fable 5.2, the general-use configuration of the same model, with a paragraph added to the benchmark's instructions that no other model's score uses; Anthropic's system card reports 144.6, with each response forced to begin "Answer:" |
| NCRI | Claude Fable 5.1 | 128 (129.6) | Nanda (2026), as reported by Google DeepMind | |
| NCRI | Gemini 3.8 Flash | 125.8 (130.2) | Google DeepMind, October 2026 | |
| No-chain-of-thought maths horizon | GPT-6 Astra | 30.9 minutes | UK AISI, in OpenAI's Astra system card, September 2026 | GPT-5.6 Sol 3.6 minutes; "some chance" that contamination inflated the estimate |
| No-chain-of-thought maths horizon | GPT-6 Astra | about 40 minutes, 95% interval 28 to 64 | UK AISI report, December 2026 | each problem repeated five times in the prompt, as for every model in the report, a setting UK AISI says Astra in particular seems to benefit from; Astra solves 88% of the problems, so the fit rests on the sparse hard tail, where a logistic fit "can overestimate the horizon" |
| No-chain-of-thought maths horizon | Claude Mythos 5.1 | 6.4 minutes | UK AISI report, December 2026 | the best model UK AISI tested before Astra; each problem repeated five times in the prompt |

UK AISI warns: "Comparisons between models are much more meaningful than the precise horizons." Its human solve times were estimated by Claude Opus 4.5 and only roughly validated.

Other tests agree in direction. With reasoning disabled or at its minimum budget, the accuracy of GPT-5.2 and Gemini 2.5 Pro "rapidly degrades to random guessing" as instances of majority, triplet matching and graph reachability grow from 5 to 101 elements (Tomlinson et al., 2026); [the token bottleneck](/wiki/ai/neuralese/token-bottleneck) has the lower bound they proved for those tasks.

None of these sources converts circuit levels into task steps or minutes. The paper count is an upper bound on what an architecture permits, and a test result is what testers could elicit; Thinking Machines notes of its own tests that other techniques, such as fine-tuning, "might yield higher no-CoT performance".

## How depth and test results have changed

### Scaling the standard transformer

Within one architecture the depth moves slowly. Sheffield et al. found that across open-weight models it tracks the number of blocks closely, with some exceptions, and grows roughly as the 0.26 power of active parameters, and that no open-weight model that writes a chain of thought exceeded 17,000 levels under their rule; they "would find it surprising" if a closed model had more than twice that. They forecast growth of about 1.22 times a year, a doubling every three to four years, on three assumptions: that depth keeps growing as roughly the quarter power of active parameters, that parameters grow with the square root of training compute, and that training compute keeps growing five-fold a year.

Behaviour without written reasoning has grown faster but steadily. Gould, Ward and colleagues (June 2026) found the no-chain-of-thought time horizon of frontier models doubling about once a year (373 days, 95% interval 167 to 691) over six years, reaching just over 3 minutes for GPT-5.5, while horizons with written reasoning on agentic tasks, multi-step work with tools, have grown about twice as fast since GPT-4. Across 35 open-weight models, doubling the horizon took about 1.3 times as many blocks or 4.2 times as many total parameters, and dense and mixture-of-experts models shared one slope against block count. Merrill and Sabharwal (2025) tied ability to depth in a controlled experiment. In transformers 512 wide, trained to track the running product of even permutations of five items, the longest input tracked at 95% accuracy, by the best of several training runs at each depth, doubled for every 4.8 blocks added (fitted as *d* = 4.8 log2 *n* − 15.8, r² = 0.93, over depths from 6 to 24): a fixed number of blocks per doubling, where the open-weight fit needed a fixed multiple.

OpenAI's study of its own training pipeline (10 November 2026) found no-chain-of-thought capability rising as the base model's [perplexity](/wiki/ai/llm/perplexity), a measure of how well it predicts text, falls, and on multi-hop planning and serial computation questions "certain architectures (e.g. Architecture 2) perform better than base model perplexity predicts." The architectures are not described.

### The 2026 jump

GPT-6 Astra, released by OpenAI on 3 September 2026, left the trend. UK AISI's two measurements of its maths horizon, in the table above, are 30.9 and about 40 minutes, where UK AISI's own fit to earlier models predicted about 4 minutes. OpenAI's system card says that when reasoning is prevented, "the set of tasks Astra is able to accomplish without the use of CoT is greatly expanded compared to prior models." UK AISI lists independent replications, including on multi-hop factual questions, where each lookup's answer is the key to the next. Christine Corry's replication (LessWrong, 14 September 2026) uses questions such as "What element has atomic number (the age at which Tesla died)?", a two-hop example. Without reasoning or filler, Astra answered 31% of her four-hop questions, against 1 to 3% for every other model she tested; in their own setup Xu and colleagues measured about 10 to 20% (10 September 2026). UK AISI finds opaque reasoning rising sharply with Astra and with GPT-6.2 Astra, and to a lesser extent with Gemini 4 Argon and Claude Mythos 5.2.

What caused Astra's jump is not settled. OpenAI's November study finds Astra "not off-trend with respect to perplexity": its no-chain-of-thought gain is in line with its base model's lower perplexity. The system card adds that the rise in Astra's control over its own chain of thought is "not differentially due to any architectural changes" and correlates with its no-chain-of-thought gains. Reports that Astra loops part of its architecture, and OpenAI's statement about its depth, are collected under [Status](/wiki/ai/neuralese#status).

### Latent channels

A latent channel carries vectors computed in the hidden states and never written out as tokens, and unless those vectors count as readable it raises opaque serial depth. DiffusionGemma, a Google text-diffusion model that refines a whole block of output tokens, its canvas, over repeated passes called denoising steps, passes dense vectors between steps alongside the tokens. Engels and colleagues at Google DeepMind (June 2026) computed its bound with the open-source calculator. With those vectors counted as unreadable and 48 denoising steps, the worst case, the bound is 608,016 levels, "28.6X higher than the corresponding autoregressive Gemma 4 model" (21,235); in practice adaptive stopping uses 12 to 16 steps. They then restricted the vectors, read through a logit lens, to the few most probable tokens at each position "with no decrease in downstream performance", and counting the vectors as readable on that basis brings the bound to 1.1 times Gemma 4's. The authors tie the result to a projection in DiffusionGemma that pulls those vectors toward token embeddings, and warn that it "need not apply in future latent reasoning models". [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers how the vectors were read.

Looping blocks adds depth directly. Thinking Machines reports that the no-chain-of-thought time horizon of TML-d24-varloop-research, a variable-loop research model it released alongside its looped Inkling 2 Mini, more than doubled from one pass to three and then levelled off; [recurrent depth](/wiki/ai/neuralese/recurrent-depth) gives the measurement and its conditions.

## Why it matters, and what has been proposed

Reading a model's chain of thought is a useful check on it partly because of necessity: a task that needs more dependent steps than one forward pass allows has to put them in the written reasoning, where a monitor (a person or a second model reading for signs of misbehaviour) can read them. Opaque serial depth puts a number on "more than one pass allows". OpenAI's Astra card says no-chain-of-thought ability "decreases the surface available to monitoring – effectively resulting in action-only monitoring", and UK AISI and OpenAI each concluded in late 2026 that models are becoming harder to monitor through their chain of thought; [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) covers the argument and those assessments.

Proposals that use the measure:

- Rohin Shah and Anca Dragan of Google DeepMind propose a cap. They wrote in a September 2026 essay that "Regulations or AI developers themselves could set a reasonable limit on the opaque serial depth", and that a developer departing from standard chain of thought should show its new method is "comparably monitorable". They estimate that limiting future models to 10 times current depth would still allow an overall compute scale-up of more than 10,000 times with current architectures. Neither the essay nor Brown-Cohen et al.'s paper derives that figure, and the essay's publisher, the DeepMind Institute, a platform started by researchers from Google and Google DeepMind, says its pieces are not Google's official view.
- Sheffield et al. propose reporting it: developers should "track and report" depth under their rule, as a complement to direct measurements of monitorability, since it can be computed from an architecture before training begins.
- Gould, Ward and colleagues propose tracking the behaviour, recommending that frontier developers track no-chain-of-thought time horizons explicitly.

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): why the token is the only route back to the first block, and the theory that bounds one pass.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): extra positions that raise no-chain-of-thought scores without adding depth.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): the design whose depth multiplies with each unwritten thought.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): looping blocks, the other way to add depth per token.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): how DiffusionGemma's vectors and looped models' passes were decoded.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what the depth figures mean for oversight.
- [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra): the model behind the 2026 jump.
- [Gemma](/wiki/ai/models/google/gemma): the open-weight models the circuit bounds were computed for.
- [Depth and width](/wiki/ai/neural-network/depth-and-width#what-depth-buys-composition): what depth buys a network in general.

## Sources

- Brown-Cohen, Lindner & Shah, [Quantifying the Necessity of Chain of Thought through Opaque Serial Depth](https://arxiv.org/abs/2603.09786), arXiv:2603.09786 (2026); calculator at [google-deepmind/serial_depth](https://github.com/google-deepmind/serial_depth)
- Sheffield, Westover, Finnveden, Pan, Stastny & Greenblatt, [An Operationalization of Opaque Serial Depth](https://arxiv.org/abs/2611.17495), arXiv:2611.17495 (2026); first posted on the Redwood Research blog, 10 September 2026
- Google DeepMind, [Gemini 4 Argon Safety & Security Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_4_safety_report.pdf), October 2026, section 3.4.5.3
- Taylor, Goldowsky-Dill, Read, Golechha, Inglis, Fage, Buhl & Bloom (UK AI Security Institute), [Evidence & Trends in AI Monitorability](https://arxiv.org/abs/2612.03862), arXiv:2612.03862 (2 December 2026)
- UK AI Security Institute, [How AI systems are becoming harder to monitor](https://www.aisi.gov.uk/blog/how-ai-systems-are-becoming-harder-to-monitor), blog, 2 December 2026
- OpenAI, [GPT-6 Astra System Card](https://deploymentsafety.openai.com/gpt-6-astra), 3 September 2026, section 9, including UK AISI's external evaluation
- Wang, Low, Che, Mui, Sikchi et al. (OpenAI), [What affects chain-of-thought monitorability across the model lifecycle?](https://openai.com/safety-alignment/cot-monitorability-model-lifecycle/), 10 November 2026
- Gould, Ward et al., [Think Fast: Estimating No-CoT Task-Completion Time Horizons of Frontier AI Models](https://arxiv.org/abs/2606.07157), arXiv:2606.07157 (2026)
- Merrill & Sabharwal, [A Little Depth Goes a Long Way: The Expressive Power of Log-Depth Transformers](https://arxiv.org/abs/2503.03961), NeurIPS 2025, arXiv:2503.03961
- Tomlinson, Schnabel, Swaminathan & Neville, [Reasoning about Reasoning: BAPO Bounds on Chain-of-Thought Token Complexity in LLMs](https://arxiv.org/abs/2602.02909), arXiv:2602.02909 (2026), accepted to ICML 2026
- Engels et al. (Google DeepMind), [How Transparent is DiffusionGemma?](https://arxiv.org/abs/2606.20560), arXiv:2606.20560 (2026)
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026
- Shah & Dragan, [The case for reasoning transparency](https://institute.deepmind.com/essays/the-case-for-reasoning-transparency/), DeepMind Institute essay, 16 September 2026
- Corry, [Yet another concerning result on Astra's no-CoT capabilities](https://www.lesswrong.com/posts/tz5WvDouXKbiWJG8B/yet-another-concerning-result-on-astra-s-no-cot-capabilities), LessWrong, 14 September 2026
- Xu, sebastian_prasanna & Westover, [Astra is much better at reasoning with filler tokens than previous models](https://www.lesswrong.com/posts/uvhuZHFtrgk8kNiZc/astra-is-much-better-at-reasoning-with-filler-tokens-than), LessWrong, 10 September 2026
- Nanda, [nocot-bench](https://github.com/neelnanda-io/nocot-bench), the NCRI code and scores, 2026; cited here through Google DeepMind's and UK AISI's reports, not read directly
