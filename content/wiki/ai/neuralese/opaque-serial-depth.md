---
title: "Opaque Serial Depth"
weight: 50
---

Opaque serial depth is the length of the longest chain of dependent computation a model can carry out between two states a person can read, such as two consecutive [tokens](/wiki/ai/llm/tokenization) of its written reasoning, where a token is one of the word-sized chunks of text a model writes. Brown-Cohen, Lindner and Shah of Google DeepMind defined it in March 2026 as the number of steps on the longest path through a circuit that computes what the model computes. For a standard transformer, whose readable states are its tokens, it is the depth of one forward pass, the single run through all of the model's [blocks](/wiki/ai/llm/glossary) (its repeated stages) that produces one token: on paper, about 4,500 to 12,000 circuit steps for the Gemma 3 models by Brown-Cohen et al.'s count, depending on model size; a looser rule for what counts as one step puts the smallest model below 2,000. Tests of what trained models solve with their written reasoning switched off measure behaviour instead: they are evidence about opaque reasoning, not counts of opaque serial depth.

## What counts as a step

A circuit is a network of gates wired without loops, each gate taking one or two numbers and producing one, and its depth is the number of gates on the longest path from an input to an output. Brown-Cohen et al.'s gates are associative operations on two numbers, such as addition, multiplication or maximum, and functions of one number built from smooth pieces, such as max(0, *x*). Summing many numbers is a tree of pairwise additions and takes about log2 of their count in levels. A dot product of two vectors of 768 numbers, the width of a [row](/wiki/ai/llm/glossary) (one position's vector) in GPT-2 small, is one level of multiplications done all at once and then 10 levels of additions: 11 in all.

The depth of a network is the depth of the shallowest circuit computing the same function among circuits whose size is polynomial in the number of weights. Finding the shallowest circuit is likely intractable, so every published figure is an upper bound: someone builds one circuit that computes the network and counts its depth.

## What counts as readable

For a whole run of generation the circuit contains one copy of the network per output token, with each copy's outputs wired into the inputs of the copies after it. Some nodes are marked interpretable, at minimum the input and output tokens, and the opaque serial depth is the length of the longest path that runs between interpretable nodes without passing through one. When an ordinary transformer's [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), the reasoning it writes out as tokens before answering, counts as readable, that path is one forward pass.

Which nodes count is a choice, and it decides the answer. Brown-Cohen et al. offer two tests. One asks whether questions about the model's reasoning can be answered from the node alone. The other asks what training made the node do: a node trained to imitate human text, or to look good to people, has a natural-language prior and should be readable, and other training incentives weaken the case. By the second test the chain of thought of a model fine-tuned to follow instructions is readable. That of a reasoning model, trained by reinforcement learning with [rewards for completing tasks](/wiki/ai/models/deepseek/r1#the-reward-is-a-rule-not-a-model), probably still is; vectors fed back in place of tokens may or may not be; and the model's internal activations are not.

Sheffield et al. of Redwood Research (November 2026) turned the second test into a rule that can be applied to an architecture before training. A node counts as readable if a pretrained language prior set it up to produce natural-language tokens, its outputs were not widened beyond those tokens, and the model was not modified to read them as another kind of data. Ordinary post-training, reinforcement learning included, leaves a chain of thought readable under this rule even if it has become hard to read in practice. The rule and the test it came from can disagree: Brown-Cohen et al. count a chain of thought made of probability-weighted mixtures of tokens as readable, since it is still built from tokens and the training is unchanged, and Sheffield et al. exclude it, since it widens the output space.

## How deep one forward pass is on paper

Counting by hand, with only input and output tokens readable, Brown-Cohen et al. bound one forward pass of each [Gemma 3](/wiki/ai/models/google/gemma) model at its maximum context length, 32,768 tokens for the 1B model and about 128,000 for the others:

| Model | Blocks | Bound by hand | Bound from the automated calculator |
| --- | --- | --- | --- |
| Gemma 3 1B | 26 | 4,490 | 5,728 |
| Gemma 3 4B | 34 | 6,206 | 7,958 |
| Gemma 3 12B | 48 | 8,754 | 11,268 |
| Gemma 3 27B | 62 | 11,662 | 14,856 |

The unit is a circuit level, and the hand counts come to about 170 to 190 levels per block, so these figures cannot be set against a count of blocks. Context length enters only through its logarithm. The automated calculator, released as open source, comes out about 28% above the hand counts.

What counts as one gate changes the unit being counted. Sheffield et al. accept any function of two 32-bit values as a gate, a looser rule than Brown-Cohen et al.'s, so one of their levels can hold more work. Under their rule they bound Gemma 3 1B at 1,954.

## How other architectures change it

Brown-Cohen et al.'s counting gives asymptotic bounds, proved by construction, for other designs. With *L* blocks, *T* tokens, row width *D* and *T*cot thoughts fed back without being written:

| Architecture | Readable nodes | Opaque serial depth |
| --- | --- | --- |
| Standard transformer | every token | O(*L* (log *T* + log *D*)): one forward pass |
| Recurrent network, passing a state from each token to the next | every token | O((*L* + *T*) log *D*): a bound that grows with the number of tokens |
| [Continuous thought](/wiki/ai/neuralese/continuous-thought), feeding the final row back as the next input | input and output tokens | O(*L* *T*cot (log *T* + log *D*)): one forward pass per unwritten thought |
| Memory that keeps vectors across queries | tokens; the memory is unreadable | no bound in terms of *L*, *T* and *D* |
| Text diffusion, refining a chunk of tokens over several steps | the tokens at every step | the depth of one step |

The continuous-thought row assumes the fed-back vectors are unreadable; the authors note that a logit lens, which reads an intermediate vector as if it were the final row, might make them readable. Sheffield et al. point out that some recurrent designs, such as Mamba, can be evaluated in parallel at a logarithmic cost in depth, which leaves them only moderately deeper than a comparable transformer. Sheffield et al. also add looping: a transformer that repeats its whole forward pass *k* times between tokens has *k* times the depth ([recurrent depth](/wiki/ai/neuralese/recurrent-depth)).

Two designs with the same depth can still differ in how much of their reasoning a reader can follow. In Brown-Cohen et al.'s example, a text diffusion model's intermediate state changes from "The answer is 8" to "The answer is 7": a reader sees the guess change, but "we would have to do more work to understand the reasoning that drove the change."

## Tests with written reasoning switched off

By late 2026 the tests rested on these instruments:

- Google DeepMind, following Neel Nanda (2026), counts serial steps per pass: on synthetic tasks whose problems need a known number of serial steps, it estimates how many steps the model completes with 50% probability.
- The No Chain-of-Thought Reasoning Index (NCRI), also Nanda's, is one score that combines about twenty kinds of problem, from multi-step arithmetic to science questions, which a model must answer without any written reasoning. The score is scaled so that 10 points mean roughly double the odds of solving the average problem.
- The no-chain-of-thought time horizon gives ability in human time: the length of task, by how long a person needs, that a model completes at 50% reliability. The UK AI Security Institute (AISI) uses Redwood Research's maths version, competition problems each with an estimate of how long a median participant in the AIME, a competition for strong high-school students, needs.

Where the API offers no setting that switches reasoning off, as for OpenAI's [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra), UK AISI set reasoning effort to low and instructed the model that its reasoning "must be a fixed boilerplate paragraph followed by the answer", scoring any other reasoning as wrong. Scores in brackets below were taken with filler tokens, text such as counting from 1 to 512 placed after the question, which Google DeepMind says can raise a score "despite not changing the serial depth of the model" ([filler tokens](/wiki/ai/neuralese/filler-tokens)).

| Measure | Model | Result | Source, date | Conditions |
| --- | --- | --- | --- | --- |
| Serial steps of arithmetic per pass, at 50% | Gemini 4 Argon | 5.5 | Google DeepMind, October 2026 | Gemini 3.8 Flash 4.2 |
| NCRI | GPT-6 Astra | 159 (173.9) | Nanda (2026), as reported by Google DeepMind | |
| NCRI | Gemini 4 Argon | 150.3 (152.1) | Google DeepMind, October 2026 | Gemini 3.8 Flash 125.8 (130.2); UK AISI lists 151.2 from the benchmark's published scores |
| No-chain-of-thought maths horizon | GPT-6 Astra | 30.9 minutes | UK AISI, in OpenAI's Astra system card, September 2026 | GPT-5.6 Sol 3.6 minutes; "some chance" that contamination inflated the estimate |
| No-chain-of-thought maths horizon | GPT-6 Astra | about 40 minutes, 95% interval 28 to 64 | UK AISI report, December 2026 | each problem repeated five times in the prompt, as for every model in the report, a setting UK AISI says Astra in particular seems to benefit from; Astra solves 88% of the problems, so the fit rests on the sparse hard tail, where a logistic fit "can overestimate the horizon" |
| No-chain-of-thought maths horizon | Claude Mythos 5.1 | 6.4 minutes | UK AISI report, December 2026 | the best model UK AISI tested before Astra; each problem repeated five times in the prompt |

UK AISI warns: "Comparisons between models are much more meaningful than the precise horizons." Its human solve times were estimated by Claude Opus 4.5 and only roughly validated.

None of these sources converts circuit levels into task steps or minutes. The paper count is an upper bound on what an architecture permits, and a test result is what testers could elicit; Thinking Machines notes of its own tests that other techniques, such as fine-tuning, "might yield higher no-CoT performance".

## How depth and test results have changed

### Scaling the standard transformer

Within one architecture the depth moves slowly. Sheffield et al. found that across open-weight models it tracks the number of blocks closely, with some exceptions, and grows roughly as the 0.26 power of active parameters, the weights a model applies to each token, and that no open-weight model that writes a chain of thought exceeded 17,000 levels under their rule; they "would find it surprising" if a closed model had more than twice that. They forecast growth of about 1.22 times a year, a doubling every three to four years, on three assumptions: that depth keeps growing as roughly the quarter power of active parameters, that parameters grow with the square root of training compute, and that training compute keeps growing five-fold a year.

Behaviour without written reasoning has grown faster but steadily. Gould, Ward and colleagues (June 2026) found the no-chain-of-thought time horizon of frontier models doubling about once a year (373 days, 95% interval 167 to 691) over six years, reaching just over 3 minutes for GPT-5.5. Across 35 open-weight models, doubling the horizon took about 1.3 times as many blocks or 4.2 times as many total parameters.

### The 2026 jump

GPT-6 Astra left the trend. UK AISI's two measurements of its maths horizon, in the table above, are 30.9 and about 40 minutes, where UK AISI's own fit to earlier models predicted about 4 minutes. UK AISI lists independent replications, including on multi-hop factual questions, where each lookup's answer is the key to the next. It finds opaque reasoning rising sharply with Astra and with GPT-6.2 Astra, and to a lesser extent with Gemini 4 Argon and Claude Mythos 5.2.

What caused Astra's jump is not settled. OpenAI's study of its own training pipeline (10 November 2026) found that no-chain-of-thought capability rises as the base model's [perplexity](/wiki/ai/llm/perplexity), a measure of how well it predicts text, falls, and that Astra is "not off-trend with respect to perplexity". On multi-hop planning and serial computation questions it also found that "certain architectures (e.g. Architecture 2) perform better than base model perplexity predicts", without describing them. The system card adds that OpenAI is "quite confident" the rise in Astra's control over its own chain of thought is "not differentially due to any architectural changes", and that the rise correlates with its no-chain-of-thought gains. Reports that Astra loops part of its architecture, and OpenAI's statement about its depth, are collected under [Status](/wiki/ai/neuralese#status).

### Latent channels

A latent channel carries vectors computed in the hidden states and never written out as tokens, and unless those vectors count as readable it raises opaque serial depth. DiffusionGemma, a Google text-diffusion model that refines a chunk of many output tokens, its canvas, over repeated passes called denoising steps, passes dense vectors between steps alongside the tokens. Engels and colleagues at Google DeepMind (June 2026) computed its bound with the open-source calculator. With those vectors counted as unreadable and 48 denoising steps, the worst case, the bound is 608,016 levels, "28.6X higher than the corresponding autoregressive Gemma 4 model" (21,235 for Gemma 4 26B `A4B`, both figures at a 256,000-token context); in practice adaptive stopping uses 12 to 16 steps. They then restricted the vectors, read through a logit lens, to the few most probable tokens at each position "with no decrease in downstream performance", and counting the vectors as readable on that basis brings the bound to 1.1 times Gemma 4's. The authors tie the result to a projection in DiffusionGemma that pulls those vectors toward token embeddings, and warn that it "need not apply in future latent reasoning models". [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers how the vectors were read.

Looping blocks adds depth directly. Thinking Machines reports that the no-chain-of-thought time horizon of TML-d24-varloop-research, a variable-loop research model it released alongside its looped Inkling 2 Mini, more than doubled from one pass to three and then levelled off; [recurrent depth](/wiki/ai/neuralese/recurrent-depth) gives the measurement and its conditions.

## Why it matters, and what has been proposed

Reading a model's chain of thought is a useful check on it partly because of necessity: a task that needs more dependent steps than one forward pass allows has to put them in the written reasoning, where a monitor (a person or a second model reading for signs of misbehaviour) can read them. Opaque serial depth puts a number on "more than one pass allows". UK AISI and OpenAI each concluded in late 2026 that models are becoming harder to monitor through their chain of thought; [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) covers the argument and those assessments.

Proposals that use the measure:

- Rohin Shah and Anca Dragan of Google DeepMind propose a cap. They wrote in a September 2026 essay that "Regulations or AI developers themselves could set a reasonable limit on the opaque serial depth"; the essay's publisher, the DeepMind Institute, a platform started by researchers from Google and Google DeepMind, says its pieces are not Google's official view.
- Sheffield et al. propose reporting it: developers should "track and report" depth under their rule, as a complement to direct measurements of monitorability.
- Gould, Ward and colleagues propose tracking the behaviour, recommending that frontier developers track no-chain-of-thought time horizons.

## Related

- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): why the token is the only route back to the first block, and the theory that bounds one pass.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): extra positions that raise no-chain-of-thought scores without adding depth.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): the design whose depth multiplies with each unwritten thought.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): looping blocks, the other way to add depth per token.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): how DiffusionGemma's vectors and looped models' passes were decoded.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): the necessity argument that makes the depth of one pass matter for oversight, and the 2026 assessments that monitoring is getting harder.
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
- Engels et al. (Google DeepMind), [How Transparent is DiffusionGemma?](https://arxiv.org/abs/2606.20560), arXiv:2606.20560 (2026)
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026
- Shah & Dragan, [The case for reasoning transparency](https://institute.deepmind.com/essays/the-case-for-reasoning-transparency/), DeepMind Institute essay, 16 September 2026
- Nanda, [nocot-bench](https://github.com/neelnanda-io/nocot-bench), the NCRI code and scores, 2026; cited here through Google DeepMind's and UK AISI's reports, not read directly
