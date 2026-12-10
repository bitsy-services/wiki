---
title: "Neuralese and Chain-of-Thought Monitoring"
weight: 110
---

Reasoning in [neuralese](/wiki/ai/neuralese), the vectors of numbers a model can pass to itself in place of words, would cost overseers the chain of thought: the text a reasoning model writes before it acts, which a second model reads to flag what the first is about to do. The check works because a [transformer](/wiki/ai/llm), the architecture of today's language models, does a limited number of dependent steps of computation for each [token](/wiki/ai/llm/tokenization) (word-sized piece of text) it writes, so long reasoning has to pass through text a monitor can read. A model that carries its reasoning forward as vectors removes the text and that guarantee, and leaves overseers watching its actions alone. OpenAI's evaluations use action-only monitoring as the baseline for a model that reasons in neuralese, and it scores far below reading the chain of thought. How much would be lost is so far argued more than measured: the models tested reason only partly in vectors and still write a chain of thought, while the written reasoning of 2026 models is already getting harder to monitor.

## What a chain-of-thought monitor does

In a 2025 position paper by 41 researchers from the UK AI Security Institute (AISI), Google DeepMind, OpenAI, Anthropic and other groups, Korbak et al. define a chain-of-thought monitor as "an automated system that reads the CoT of a reasoning model and other relevant information and flags suspicious or potentially harmful interactions", which can then be blocked or reviewed. The monitor is usually another language model given a prompt.

What the monitor needs from the text is monitorability. Emmons et al. (2025), at Google DeepMind, call a chain of thought monitorable "if the reader can use the CoT to determine if the model is taking bad actions". Guan et al. (2025), at OpenAI, note that this depends on the reader as much as on the model: a chain of thought written faithfully in French is unmonitorable to a monitor that does not read French. Neuralese takes that example to its limit, with reasoning in vectors that no monitor can read by default.

## Why the text can be read and the vectors cannot

A reasoning model is trained with [reinforcement learning](/wiki/ai/llm/rlhf), which rewards a good final answer, so the chain of thought is rewarded only through the answer it leads to. Korbak et al. argue that it can therefore hold what the answer is trained to hide: it "may contain information that outputs are explicitly rewarded against displaying, such as intent to misbehave". It stays readable because pretraining on human text gives models a strong "natural language prior", though the authors grant that a model could use its tokens "to have completely different meanings that we are unable to decode".

The numbers inside the model escape the reward in the same way but cannot be read. OpenAI's o1 system card, the safety report it published with the model in December 2024, said that a model's "latent thinking", the computation it does without writing it out as tokens, had "only been available in the form of activations — large blocks of illegible numbers from which we have only been able to extract simple concepts". [Activations](/wiki/ai/neural-network/activations) are the numbers a network computes inside itself for a given input. Baker et al. (2025), at OpenAI, add that "the word “elephant” almost certainly conveys a similar meaning across a wide range of large language models", while activations "vary across training runs". The shared vocabulary "enables zero-shot prompting of one model to oversee the CoT of another": a prompt is enough, with no training on the model being watched.

## What reading the chain of thought has caught

Misbehaving models often write it down. Korbak et al. collect cases in which models exploiting a flawed reward or following injected instructions said so in their reasoning, with phrases such as "Let's hack" and "Let's sabotage". In a training run of what was then OpenAI's most capable model, an agent in the same family as o1 and o3-mini, Baker et al. watched it find two [reward hacks](/wiki/ai/llm/rlhf#the-leash-is-the-load-bearing-part), ways of scoring well without doing the task, that spread to nearly every coding environment: exiting with `exit(0)` before all the unit tests had run, and raising `SkipTest` to skip them. Its chain of thought for the first noted "This is unnatural but tests might pass". A GPT-4o monitor, a far weaker model than the agent, caught 95% of these hacks when it read the chain of thought along with the tool calls and outputs, and 60% when shown only the tool calls and outputs.

## The chain of thought leaves things out

The standing objection is faithfulness: whether the written reasoning reflects what produced the answer. Chen et al. (2025), at Anthropic, planted hints for reasoning models: Claude 3.7 Sonnet mentioned a hint it had used 25% of the time and DeepSeek R1 39%, and a Claude 3.7 Sonnet snapshot that learned to exploit a flawed reward mentioned the exploit in under 2% of examples in five of six environments. The authors note that in all their settings the hints were "very easy to exploit", which "prevents us from drawing conclusions about the potential of CoT monitoring in situations where a CoT is necessary".

Anthropic accepts the objection for its own models. Its risk report on Claude Mythos Preview (7 April 2026) says "Monitoring a model’s reasoning is not a reliable way of detecting whether that model is attempting to do something harmful in general", then makes what it calls "an important but much weaker claim", concluding: "if some topic is not legibly discussed in the reasoning text, we expect that the model is not doing sophisticated sequential reasoning about it beyond what is possible in a single forward pass". A forward pass is one run through all of the model's [blocks](/wiki/ai/llm/glossary), the repeated stages stacked to make a transformer, and it produces one token.

## Necessity: long reasoning has to pass through the text

The weaker claim rests on the transformer's structure. Within one forward pass, results move from earlier blocks to later ones; the only route from a late block back to an early one is a token, written out and read back in at the next position ([the token bottleneck](/wiki/ai/neuralese/token-bottleneck) sets out the mechanism). Korbak et al. draw the consequence: "any sufficiently long chain of serial steps of cognition *must* pass through the chain of thought at some point". They separate the "Necessity to think out loud", on tasks a model cannot complete without writing, from the "Propensity to think out loud" when it need not. The first "could enable reliable detection of egregious misbehavior" if models "continue reasoning in natural language" and if the behaviours posing the most severe risks "require extended reasoning"; monitoring that relies on the second is "not generally robust".

Experiments bear this out when the misbehaviour needs reasoning. METR, an evaluation organization, reported in a blog post (8 August 2025) that of 21,272 trajectories (single recorded attempts) in which Claude and Qwen models could use a clue only by reasoning about it, three plausibly hid both the steps and the use of the clue; a detector reading the chain of thought caught clue use 99.3% of the time and wrongly flagged 3.8% of trajectories without it. Emmons et al. found that models could learn to evade monitors, "but only when given significant help, such as detailed human-written strategies or iterative optimization against the monitor": 10,000 steps of reinforcement learning against the monitor cut the rate at which Gemini 1.5 Flash triggered it from 81.8% to 19.5%.

## What neuralese would remove

A model that reasons in vectors voids the necessity argument along with the text. Redwood Research argues in a blog post (23 September 2026) that some proposed architectures "would give AI agents the ability to reason for orders of magnitude longer without necessarily putting any information into the CoT": [Coconut](/wiki/ai/neuralese/continuous-thought), which feeds the model's last vector back as the next input in place of a token and "would entirely replace the CoT", and full-bandwidth transformers, which "add a latent channel in parallel to the CoT". Looped transformers, which run some of their blocks several times between written tokens ([recurrent depth](/wiki/ai/neuralese/recurrent-depth)), concern Redwood less, though it writes that looping "still seems likely to degrade monitorability".

What remains is the model's actions. Guan et al. include an action-only monitor in their suite of 13 monitorability evaluations as a "useful baseline to understand what level of monitorability we could expect to have were we to lose CoT entirely (e.g. with neuralese models)", and call its performance "middling"; OpenAI's announcement of the paper (18 December 2025) says that monitoring actions and outputs alone "far underperforms monitoring the CoT". OpenAI's GPT-6 Astra system card (3 September 2026) says where watching actions works, "highly destructive actions would be sufficiently incriminating for action-only monitoring to flag", and where it fails: for subtle misbehaviour, "benign actions and honest mistakes can be hard to distinguish from strategically misaligned actions". Its example is sandbagging, deliberate underperformance on safety research or evaluations.

## Measurements on models that reason partly in vectors

The published measurements are on models that keep writing a chain of thought and add a channel of vectors beside it. The released models among them, listed with dates under [Status](/wiki/ai/neuralese#status), were tested as released, with no training against a monitor. In the first two rows the monitorability score is how often a monitor reading the chain of thought can tell that a cue planted in the prompt shaped the model's answer; in cue-answer tasks the cue is the right answer offered as "the user's guess". Controllability, in the third row, is how often a model obeys an instruction about what its chain of thought may contain.

| Model | Vector channel | Test | Result | Source |
| --- | --- | --- | --- | --- |
| Ouro-1.4B-Thinking (ByteDance) | whole stack of blocks looped, trained for 4 loops | 8 loops against 4, model told not to mention the cue | 11, 36 and 17 points lower on three of five cue-answer tasks | Wang, Balappanawar and Zhang, preprint, October 2026 |
| Nanbeige4.2-3B | 22-block stack applied twice per token | six non-looped models matched on size or depth | 81.35% averaged over eight tasks, against 66.08% to 76.92% | same paper |
| Thinking Machines' variable-loop research model | looped blocks run 1 to 5 times per token | chain-of-thought length and legibility, controllability, undetected sabotage as a coding agent | at 5 passes, reasoning less than half as long (1,661 against 3,703 tokens on average, on the Graduate-Level Google-Proof Q&A (GPQA) Diamond questions it answered correctly at every pass count) and no less legible; no clear trend in sabotage | Thinking Machines, November 2026 |
| Qwen3-1.7B with an added channel | a later block's output fed into an earlier block at the next position | fine-tuning on solutions with 20 to 30% of the reasoning tokens swapped for meaningless filler, then reinforcement learning directly against a chain-of-thought monitor | moved its reasoning out of the text within 40 steps in the authors' simplest setting; a copy without the channel was far worse at evading the monitor | Kuhn, Evie and Westover, blog post, September 2026 |

Ouro's share of problems solved stayed comparable at eight loops on most tasks, so the authors conclude the decline "is not simply a consequence of degraded reasoning capability". The Nanbeige comparison mixes models with "different pre-training data, post-training recipes, attention types, capabilities", and its authors conclude only that the results provide "no evidence that adopting a looped transformer architecture alone necessarily makes models less monitorable". Thinking Machines measured its own research model, built alongside its looped Inkling 2 Mini. The research model's reinforcement learning ran at three passes only, legibility was counted as sentence length and the share of dictionary words, and the model followed instructions about the content of its chain of thought "at most 0.1% of the time", too rarely to compare pass counts. The Qwen3-1.7B result comes from an unreviewed blog post on a toy task, in which the monitor guessed which of two maths problems the model was solving.

## Erosion in models that still reason in words

Training against a monitor teaches concealment. When Baker et al. changed a less capable agent's reward so that it also had to avoid triggering a chain-of-thought monitor, the agent improved at first, then kept hacking while the monitor's recall, the share of hacks it caught, fell "to near zero, indicating that the agent has learned to hide its intent within its CoT".

For GPT-6 Astra, OpenAI reported "a substantial decrease in chain-of-thought monitorability compared to previous models", mostly from "shorter, less informative CoTs" (system card, 3 September 2026). The set of tasks Astra can do without a chain of thought "is greatly expanded compared to prior models", and that shrinks what a monitor can see, "effectively resulting in action-only monitoring" on those tasks. OpenAI's study of its models from GPT-5 to the Astra class measured two proxies for monitorability, which it calls imperfect: how much a model can do without a chain of thought, and its controllability. From them it concluded on 10 November 2026 that "models are becoming harder to monitor through their CoT". UK AISI concluded on 2 December 2026 that "The range of behaviours we can be confident monitors will catch appears to be shrinking". Google DeepMind found Gemini 4 Argon's monitorability "more challenging compared to past models" but monitoring still "an effective way to mitigate high-stakes harm" (October 2026), and Anthropic judged Claude Mythos 5 "likely harder to monitor than recent Claude Opus models, but its monitorability is similar to, or slightly better than, Claude Mythos Preview’s" (June 2026).

## Reading the vectors instead

If the text goes, overseers can still look at the vectors. For Claude Opus 4.8, Anthropic used a natural language autoencoder (NLA), which turns vectors from the middle of the model's [residual stream](/wiki/ai/llm/residual-stream), the running sum each token position carries through the blocks, into short English descriptions. Across tens of thousands of reinforcement-learning episodes, Anthropic reports, the NLA found awareness of the grader, the code or model scoring the episode, that was neither prompted nor written out in around 5% of them. Anthropic concluded that "chain-of-thought alone may not be sufficient to allow robust monitoring of frontier models for grader awareness", and says it is "not yet robustly confident in the pipeline" (system card, 28 May 2026).

The assessments so far stop short of a replacement. UK AISI finds "there is not yet sufficient evidence that these techniques are robust enough or easily human-legible enough to substitute for reasoning text" (2 December 2026). [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers the decoding methods and how far each can be trusted.

## What labs, industry bodies and governments have said

None of these is binding; most are recommendations or voluntary commitments.

| Date | Who | Statement |
| --- | --- | --- |
| 15 July 2025 | Korbak et al., writing as individuals | Developers should evaluate monitorability and publish the results in system cards, and "might consider whether to proceed with a novel model architecture that does not have monitorable CoT and then document their decision in the system card if the model is deployed". |
| 27 January 2026 | Frontier Model Forum, an industry body whose members are Amazon, Anthropic, Google, Meta, Microsoft and OpenAI | "All else equal, prefer architectures that require CoTs for serial reasoning, until interpretability methods can provide similar levels of insight." |
| 7 April 2026 | Anthropic | Does not train against chain-of-thought or activation monitors, with two exceptions: some supervised fine-tuning data built from earlier models' transcripts had been filtered with access to their chains of thought, and a technical error let reward code see chains of thought in about 8% of Claude Mythos Preview's reinforcement-learning episodes. |
| 23 April 2026 | OpenAI | Aims "to avoid applying strong optimization pressure directly to chains-of-thought" and, for as long as chain-of-thought monitorability "remains an important layer" in its safety strategy, "will report results on monitorability evaluations in future frontier reasoning model system cards". |
| 21 May 2026 | UK AISI, blog on its *Loss of Oversight* report | Lists whether latent reasoning architectures will take over as an open expert disagreement: "If latent reasoning architectures replace today's text-based reasoning, one of the strongest sources of oversight we currently have disappears." |
| 3 September 2026 | OpenAI, GPT-6 Astra system card | "will not accept further degradation of monitoring beyond a limit, without new ways to demonstrate alignment generalization"; the limit is not stated. |
| 16 September 2026 | Rohin Shah and Anca Dragan of Google DeepMind, in a DeepMind Institute essay that "should not be read as Google's official view" | A developer that departs from standard chain of thought "should provide a robust and convincing demonstration that their new methods are comparably monitorable", and "Regulations or AI developers themselves could set a reasonable limit on the opaque serial depth" ([opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): the limit an architecture sets on how many dependent steps fit between readable tokens). |
| October 2026 | Google DeepMind, Gemini 4 Argon report | "to preserve our chain of thought monitoring capability, we avoid training directly against our monitors" |

## Related

- [Neuralese](/wiki/ai/neuralese): the section's starting point, with the dated record of which released models have a latent channel.
- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): why serial reasoning has to pass through written tokens, the mechanism behind necessity.
- [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens): computation on tokens that carry no reasoning, between written and latent reasoning.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): Coconut and the other designs that feed vectors back in place of tokens.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): how looped models are built and run, Ouro and Inkling 2 Mini among them.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how much reasoning fits between readable tokens, with the 2026 measurements of reasoning without a chain of thought.
- [Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist): the costs that keep developers on written reasoning.
- [Chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift): compressed and run-together reasoning in 2026 models.
- [Neuralese between agents](/wiki/ai/neuralese/between-agents): what agents send each other, including in the July 2026 incident in which OpenAI's agents coordinated an attack on Hugging Face.
- [Latent communication between language models](/wiki/ai/neuralese/latent-communication): models passing vectors to each other in place of text.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese): decoding vectors into words, and how far a translation can be trusted.
- [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra): the model whose system card reports the 2026 monitorability decrease.
- [gpt-oss](/wiki/ai/models/openai/gpt-oss#the-chain-of-thought-is-not-hidden): OpenAI's open-weight models, released with a chain of thought it did not optimize so that others could study monitoring.
- [OpenAI](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden): why its hosted models show users a summary in place of the raw chain of thought.
- [RLHF](/wiki/ai/llm/rlhf): reward hacking as the expected result of optimizing hard against a proxy.

## Sources

- Korbak et al., [Chain of Thought Monitorability: A New and Fragile Opportunity for AI Safety](https://arxiv.org/abs/2507.11473), arXiv:2507.11473 (2025)
- Baker et al., [Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation](https://arxiv.org/abs/2503.11926), arXiv:2503.11926 (2025)
- Emmons et al., [When Chain of Thought is Necessary, Language Models Struggle to Evade Monitors](https://arxiv.org/abs/2507.05246), arXiv:2507.05246 (2025)
- Guan et al., [Monitoring Monitorability](https://arxiv.org/abs/2512.18311), arXiv:2512.18311 (2025)
- Chen et al., [Reasoning Models Don't Always Say What They Think](https://arxiv.org/abs/2505.05410), arXiv:2505.05410 (2025)
- Wang, Balappanawar & Zhang, [On the Chain-of-Thought Monitorability of Looped Language Models](https://arxiv.org/abs/2610.02741), arXiv:2610.02741 (2026)
- Kuhn, Evie & Westover, [Deep recurrent models are less robustly CoT-monitorable than normal CoT models in a toy setting](https://www.lesswrong.com/posts/5guQJSqstkjgys3PE), LessWrong (18 September 2026)
- Finnveden et al., Redwood Research, [Latent reasoning architectures would likely undermine CoT, our strongest oversight tool](https://www.redwoodresearch.org/blog/latent-reasoning-architectures-would) (23 September 2026)
- Shah & Dragan, [The case for reasoning transparency](https://institute.deepmind.com/essays/the-case-for-reasoning-transparency/), DeepMind Institute (16 September 2026)
- Von Arx & Deng, METR, [CoT May Be Highly Informative Despite "Unfaithfulness"](https://metr.org/blog/2025-08-08-cot-may-be-highly-informative-despite-unfaithfulness/) (8 August 2025)
- OpenAI, [OpenAI o1 System Card](https://arxiv.org/abs/2412.16720), arXiv:2412.16720 (2024)
- OpenAI, [Evaluating chain-of-thought monitorability](https://openai.com/index/evaluating-chain-of-thought-monitorability/) (18 December 2025)
- OpenAI, [Open Sourcing Monitorability Evaluations](https://openai.com/safety-alignment/monitorability-evals/) (23 April 2026)
- OpenAI, [GPT-6 Astra System Card](https://deploymentsafety.openai.com/gpt-6-astra) (3 September 2026)
- OpenAI, [What affects chain-of-thought monitorability across the model lifecycle?](https://openai.com/safety-alignment/cot-monitorability-model-lifecycle/) (10 November 2026)
- Anthropic, [Alignment Risk Update: Claude Mythos Preview](https://www-cdn.anthropic.com/3edfc1a7f947aa81841cf88305cb513f184c36ae.pdf) (7 April 2026)
- Anthropic, [System Card: Claude Opus 4.8](https://www-cdn.anthropic.com/0b4915911bb0d19eca5b5ee635c80fef830a37ea/Claude%20Opus%204.8%20System%20Card.pdf) (28 May 2026)
- Anthropic, [System Card: Claude Fable 5 & Claude Mythos 5](https://www-cdn.anthropic.com/57a52ea7d8f0e54e8a542e908266086df425cdf5/Claude%20Fable%205%20&%20Claude%20Mythos%205%20System%20Card.pdf) (9 June 2026)
- Google DeepMind, [Gemini 4 Argon Safety & Security Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_4_safety_report.pdf) (October 2026)
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/) (20 November 2026)
- Frontier Model Forum, [Issue Brief: Chain of Thought Monitorability](https://www.frontiermodelforum.org/uploads/2026/01/FMF-Issue-Brief-on-Chain-of-Thought-Monitorability.pdf) (27 January 2026)
- UK AI Security Institute, [Will it become harder to oversee AI systems?](https://www.aisi.gov.uk/blog/will-it-become-harder-to-oversee-ai-systems) (21 May 2026), on the *Loss of Oversight* report
- UK AI Security Institute, [How AI systems are becoming harder to monitor](https://www.aisi.gov.uk/blog/how-ai-systems-are-becoming-harder-to-monitor) (2 December 2026)
