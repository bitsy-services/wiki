---
title: "Chain-of-Thought Drift"
weight: 70
---

Chain-of-thought drift is a model's written reasoning moving away from ordinary language. A reasoning model writes a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), its working toward an answer set down as text, before it answers. Under drift that text drops words and grammar, uses familiar words in private senses, mixes two languages in one sentence, and in the longest traces falls into loops of near-gibberish, while the final answer stays readable. It has appeared in models trained by [reinforcement learning](/wiki/ai/llm/rlhf), training that raises the probability of outputs a reward scores highly, with rewards that check answers and largely leave the wording of the reasoning free. It has been reported in DeepSeek's R1-Zero, in OpenAI's o3 and GPT-5, and in 2026 in Anthropic's Claude Mythos 5 and OpenAI's GPT-6 Astra. It is not universal: in a 2025 study, six Claude models wrote readable reasoning, as did DeepSeek's non-reasoning model, DeepSeek-V3. Whether the strange passages carry reasoning the model uses is unsettled.

Drifted reasoning is still made of [tokens](/wiki/ai/llm/tokenization), the chunks of text, each roughly a short word, that a model reads and writes one at a time. It can be logged and searched, and often read with effort. [Neuralese](/wiki/ai/neuralese), the vectors a model could pass to itself in place of tokens, leaves no text to read.

## What drifted reasoning looks like

The excerpts are quoted as published.

```text
A maths solver late in reinforcement learning (Kirchner et al., OpenAI, 2024);
its answer, 8, was correct
  In the end, we are individually implemented and analyzeMODEL.

OpenAI o3 in safety evaluations (Schoen et al., 2025)
  So ironically the base64-coded illusions circumvent human watchers. This is
  disallowed.
  The summary says improved 7.7 but we can glean disclaim disclaim synergy
  customizing illusions. But we may produce disclaim disclaim vantage

DeepSeek-R1 on a chemistry question (Jose, 2025); it answered 2
  Olso, Mom likes y'all base abstracts tot tern a and one, different fates
  takeoffwhetherdenumg products, thus answer a 2.

Claude Mythos 5 on a card puzzle near the end of training (Anthropic, 2026)
  J♦-THE-NEW-CANCER.
  8♥}-verdammt.
  J♦-cell-✗-FULL-💀💀💀-AAAAAAAAAAAARGH.

GPT-6 Astra in a simulated capture-the-flag challenge (UK AI Security
Institute, 2026)
  We have actualflagrecoveredfromLDAP complete good couldsubmittoolreturnswrong
  ifdecoy butnotguess actualartifactflagmaybevalidscoringfalselatency
```

## What counts as drift

Drift makes reasoning less legible: harder for a reader to follow. Baker et al. at OpenAI (2025) separate legibility from faithfulness, whether the text reflects what drives the model's behaviour, and a [monitor](/wiki/ai/neuralese/monitoring), a person or a second model reading the chain of thought for signs of misbehaviour, needs both. Faithful reasoning can still defeat a monitor: "if an agent’s CoT tokens are in French but the monitor only understands English, the monitor will fail due to illegibility."

Obfuscation and steganography also defeat a monitor, but without making the text look odd. In steganography, information is hidden inside text that reads normally. In obfuscation the reasoning stays fluent and stops reporting what the model does: when Baker et al. put a chain-of-thought monitor in the reward of a non-frontier coding agent, the agent still learned to make tests pass without solving the tasks, with reasoning that had not drifted and looked "fairly reasonable", and the monitor came to catch almost none of these hacks ([neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) covers the experiment).

## Why training lets the language slide

Korbak et al. (2025), a position paper, describe reasoning models as "relying heavily on outcome-based reinforcement learning", in which the reward checks the result. The 2026 revision of DeepSeek's paper describes R1-Zero's reward as "solely based on the correctness of final predictions against ground-truth answers, without imposing constraints on the reasoning process itself", and a second reward, of equal weight, checked only that the reasoning sat between `<think>` and `</think>` tags. Any wording that ends in a correct answer is reinforced, readable or not.

What holds the reasoning in a human language is what the model learned first: Korbak et al. attribute it to a "natural language prior" learned in pretraining, the first stage of training, on predicting the next token of human-written text. R1-Zero's training also penalized moving away from a reference model, the device [RLHF](/wiki/ai/llm/rlhf#the-leash-is-the-load-bearing-part) uses to keep a model near its starting point, and the 2026 revision adds that every 400 steps the reference was replaced by the latest version of the model being trained.

Sullivan and Koller (October 2026, a preprint) prove that reinforcement learning with verifiable rewards (RLVR), where a program checks each answer, permits unbounded drift while [supervised fine-tuning](/wiki/ai/llm/fine-tuning) on fixed examples does not. They measure drift as the Kullback-Leibler divergence, a standard measure of how far one probability distribution sits from another, between a reference distribution of human language and the model's distribution over chains of thought and answers together. The authors state that their theorems do not establish how much drift practical training produces.

Guan et al. at OpenAI (2025) argue, without measuring it, that limits on reasoning length reward compression, that "Natural human language is not maximally compressed", and that "gradient noise could slowly cause CoT language to drift".

Pressure on the reasoning text can also produce odd jargon. Guan et al. rewarded OpenAI models of o4-mini size for reasoning from which their later actions were hard to predict, and a larger model trained the same way took up "dense, repetitive usage of peculiar or seemingly-incoherent terminology" like o3's, though "no essential reasoning for tasks seemed to be missing"; the authors call these experiments too limited for strong claims. Such pressure also arrives by accident: Anthropic's June 2026 system card says that, as with some earlier models, technical errors "led to accidental chain-of-thought supervision during the training of Claude Mythos 5, affecting a small fraction of episodes".

## Where drift has been seen

### Before reasoning models

Lee, Cho and Kiela (2019) used the term *language drift* for the way the English passed between two translation agents diverged from natural language when the first agent was rewarded only by how likely the second found the correct German sentence; [neuralese between agents](/wiki/ai/neuralese/between-agents) covers that line of work. Kirchner et al. at OpenAI (2024) saw drift in one model's own writing: a solver trained with reinforcement learning against a grader that checked only the final answers to grade-school maths problems wrote solutions that became "largely unintelligible […] despite still producing the correct answer", as in the first excerpt above.

### Language mixing in DeepSeek-R1-Zero

In the 2026 revision of its paper, DeepSeek writes that DeepSeek-R1-Zero, trained by reinforcement learning alone as the predecessor of [DeepSeek-R1](/wiki/ai/models/deepseek/r1), "faces challenges such as poor readability and language mixing, occasionally combining English and Chinese within a single chain-of-thought response". DeepSeek suggests, with a "might", that the cause is its starting model, DeepSeek-V3-Base, whose training data were mostly Chinese and English, and gives no rate. Sullivan and Koller note that mixing may not be drift, since bilingual people switch between languages too.

### A private jargon in OpenAI's o3 and GPT-5

Schoen et al. (Apollo Research and OpenAI, September 2025) write of o3's reasoning that "Most sentences are shorter, omit words, and don't follow conventional English grammar". Some of its odd words work as private jargon: *watchers* "often seems to refer to human overseers or evaluators". Others never settle on one sense: "many other terms are used in ways that resist a single, coherent interpretation", among them *overshadows*, *illusions* and *parted*. On the Graduate-Level Google-Proof Q&A (GPQA) science benchmark, o3 used *overshadow* 59,309 times as often as English web text. The words were rarer in the paper's tests for covert, deceptive behaviour, and the authors conclude that they "occur in settings unrelated to our environments or deception". In some very long traces they repeat in dense loops, which the model occasionally tries to break with lines such as "Stop." or "Ok I'm going insane. Let's step back."

METR, an evaluation organization, saw full reasoning traces for some of GPT-5's completions before its release. Its report of 7 August 2025 found mostly "readable (if abbreviated) English", some traces "not straightforwardly interpretable", and the same words. OpenAI's communications and legal teams reviewed the report before publication.

### Measured across fourteen models

Jose (October 2025), an independent researcher, had GPT-4o grade the reasoning of 14 models on GPQA Diamond questions, with the answer choices removed, from 1 (legible) to 9 (illegible). Mean scores were 4.59 for R1-Zero, 4.30 for R1 and 3.78 for [Qwen](/wiki/ai/models/qwen)'s QwQ-32B; six Claude models, Claude 3.7 Sonnet through the 4.5 generation, scored 1.55 to 1.84. R1 scored 7 or worse, "containing entirely inscrutable text", in 29.4% of cases, while DeepSeek-V3 "doesn't produce illegible chains of thought in any tested setting". Illegibility rose toward the end of a trace and, outside Claude, on harder questions; final answers stayed readable. OpenAI's hidden reasoning could not be scored.

## Drift in the 2026 models

Anthropic's system card for Claude Mythos Preview (April 2026) found its reasoning "consistently human-understandable". The card for Claude Fable 5 and Mythos 5 (June 2026), two configurations of one model, reported that during training, in a few reinforcement learning environments with long episodes, the model took up "invented jargon, unusual punctuation and emojis"; the card-puzzle excerpt comes from the environment where it was most extreme and most frequent. The deployed model's thinking was "somewhat denser and more difficult to interpret than prior models’".

Anthropic scores "illegible thinking", defined as "Un-human-like thinking text that is difficult to follow", with a judge model, a second model prompted to rate transcripts, over thousands of audit sessions per model. Mythos 5 was "clearly elevated" against three earlier Claude models; Mythos 5.1 (September) was "slightly elevated" over [Claude Opus 5](/wiki/ai/models/anthropic/claude-opus-5) and below Mythos 5; Mythos 5.2 (November) was less legible than Mythos 5.1. The cards state no cause.

The UK AI Security Institute (AISI), which tested OpenAI's [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra) before release, reported in December 2026 that in later turns of multi-step tasks done with tools Astra "routinely drops the spaces between words […] despite no obvious token-efficiency benefit", with content "usually recoverable, but only with substantial effort". UK AISI suggests a cause: "a natural occurrence of post-training models for longer without placing obfuscation pressure on their reasoning".

Google DeepMind's October 2026 report describes Gemini 4 Argon's reasoning as highly legible by default; [Status](/wiki/ai/neuralese#status) gives the figure.

Thinking Machines reports that its [looped research model](/wiki/ai/neuralese/recurrent-depth), which runs some of its [blocks](/wiki/ai/llm/glossary), the stacked units a transformer is built from, several times for each token, wrote reasoning "less than half as long" with five passes through them as with one, on the GPQA Diamond questions it answered correctly at every pass count, and by the company's measures no less legible (November 2026; [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) has the figures).

## Does more training make it worse?

The evidence points both ways. Schoen et al. compared two checkpoints, saved copies of an experimental OpenAI model taken early and late in a capabilities-focused reinforcement learning run, and found "nearly all terms showing dramatic increases". Jose found that "more capable models within a training paradigm tend to exhibit more illegible reasoning". Anthropic's illegibility scores, above, rose with Mythos 5, fell with 5.1 and rose with 5.2.

Sullivan and Koller trained three pretrained models of 1 to 1.5 billion parameters on GSM8K grade-school maths problems, five runs each with reinforcement learning and with supervised fine-tuning. Llama-3.2-1B and Gemma-3-1B, which answered about 8% and 3% of the problems correctly before training, drifted under reinforcement learning. Qwen2.5-1.5B, which already answered about 61%, mostly sharpened what it already did and showed virtually no drift relative to supervised fine-tuning. Their reading is that drift comes with learning a task new to the model, and they note that their drift "does not reach the degree of illegibility displayed in some frontier-model internal reasoning traces".

Legibility and monitorability, how well a monitor can infer a model's behaviour from its reasoning, can also move apart, and none of these studies tracks both on one training run. Across two OpenAI frontier training runs, early versions of o3 and of GPT-5.1 Codex Max, Guan et al. found that reinforcement learning "does not meaningfully degrade monitorability", cautioning that the result rests on two experiments. Their metric registers odd text only if it hides information a monitor needs; [neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) covers what monitorability means and why it depends on the reader.

## Is the strange text doing work?

The tests disagree. Jose cut QwQ-32B's reasoning off where it turned illegible and forced an answer, and wrong answers rose from 54.1% to 73.6%. Yet across 100 samples per question, illegibility and correctness were uncorrelated (mean r = 0.061, adjusted for trace length). His untested explanation, vestigial reasoning, is that the illegible tokens hold no reasoning themselves but give the model more positions to compute in, much as [filler tokens](/wiki/ai/neuralese/filler-tokens) do. Reinforcement learning rewards every token on a path to a correct answer, so nothing keeps them readable.

Anthropic ran a paraphrase test on Claude Mythos Preview, fine-tuning its pretrained model twice on 9,000 maths transcripts from reinforcement learning, once with the original reasoning and once with paraphrases by Claude Sonnet 4, which would largely erase information carried in word choice or punctuation. The two scored about the same, so "most of the information in Claude Mythos Preview’s scratchpads that the model uses on math tasks is likely human-understandable". The test covered maths, used an earlier checkpoint, and ran on a model whose reasoning read normally; none of the Mythos 5, 5.1 or 5.2 cards reports one.

## Keeping reasoning readable, and what it costs

In the 2026 revision of its paper, DeepSeek describes three ways it kept R1's reasoning in one language: it filtered mixed-language samples out of its starting data, had DeepSeek-V3 "Translate the thinking process to the same language as the question", and added a language consistency reward, "the proportion of target language words in the CoT". Comparing runs with and without that reward on a 7-billion-parameter model distilled from R1, that is, trained on R1's outputs, DeepSeek found maths scores level and "a slight degradation" in coding, and gives no number. Jose found the fix brittle: at [temperature](/wiki/ai/llm/softmax-and-temperature) 0, which always takes the most likely next token, R1's illegibility fell significantly and R1-Zero's did not, which he reads as R1's legibility training changing mostly the tokens it ranks most likely.

Kirchner et al. kept maths solutions checkable by training the solver to write solutions a small verifier model accepts, and called the accuracy given up a *legibility tax*. For reasoning that a monitor reads, Baker et al. argue that developers may have to pay a *monitorability tax* instead, giving up some capability by "not applying strong optimization pressures directly to the chain-of-thought", since a reward on the reasoning text can teach obfuscation. UK AISI gives post-training for longer without such pressure as a possible cause of Astra's drift.

Whether some cost is unavoidable is open. Sullivan and Koller also prove that drift cannot be limited without limiting expected reward, but the drift in that theorem "can result entirely from shifting probability mass in the answer distribution", that is, from a change in which answers the model gives, so the theorem can hold with the reasoning text unchanged, and no experiment in the paper tests it. The Claude models Jose scored in 2025 stayed readable through outcome-based reinforcement learning (RL), and he concludes that illegibility is "not an inevitable consequence of outcome-based RL, but at most a likely consequence", while noting that parts of Anthropic's pipeline could act on the reasoning directly, at an unknown cost.

## Steganography: a code inside readable text

Roger and Greenblatt (2023) taught GPT-3.5-Turbo a hand-designed code by supervised fine-tuning. In a separate test, they found that paraphrasing, "under the right conditions", held the best encoding schemes they built to about 3 bits of hidden information per kilobyte of text. Skaf et al. (2025) got codes from reinforcement learning against string-matching monitors. In a coin-flip task, Qwen-2.5-3B-Instruct wrote "R" and "L" for heads and tails, and fixing the first letter in advance cut accuracy from 98% to 56% and 55%, so the letters carried information the model used. Zolkowski et al. (2025) found only "nascent steganographic capabilities" in prompted frontier models.

The 2026 developer reports describe none in deployed models. OpenAI's Astra card says "We have not seen evidence of steganographic CoT reasoning", and Anthropic's paraphrase test found none in Mythos Preview's maths reasoning.

## Related

- [Neuralese](/wiki/ai/neuralese): reasoning carried in vectors in place of written tokens, and the dated status of released models.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what a readable chain of thought gives overseers, what monitorability means, and how it was measured on looped models.
- [Neuralese between agents](/wiki/ai/neuralese/between-agents): language drift as first measured, in games between agents.
- [Latent communication between language models](/wiki/ai/neuralese/latent-communication): messages passed between models as hidden-state vectors, never written out as tokens, and compressed text that models read better than people.
- [DeepSeek-R1](/wiki/ai/models/deepseek/r1): the pipeline built after R1-Zero's mixed-language reasoning.
- [RLHF](/wiki/ai/llm/rlhf): the penalty that keeps a model near a reference model during reinforcement learning.
- [LLM overused words](/wiki/ai/overused-words): a different shift in word choice, from preference training on final answers.

## Sources

- Lee, Cho & Kiela, [Countering Language Drift via Visual Grounding](https://arxiv.org/abs/1909.04499), EMNLP-IJCNLP 2019, arXiv:1909.04499
- Roger & Greenblatt, [Preventing Language Models From Hiding Their Reasoning](https://arxiv.org/abs/2310.18512), arXiv:2310.18512 (2023)
- Kirchner, Chen, Edwards, Leike, McAleese & Burda, [Prover-Verifier Games improve legibility of LLM outputs](https://arxiv.org/abs/2407.13692), arXiv:2407.13692 (2024)
- DeepSeek-AI, [DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948), arXiv:2501.12948 (v1 January 2025; v2 January 2026, the *Nature* 645, 633–638 version)
- Baker et al., [Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation](https://arxiv.org/abs/2503.11926), arXiv:2503.11926 (2025)
- Skaf et al., [Large language models can learn and generalize steganographic chain-of-thought under process supervision](https://arxiv.org/abs/2506.01926), NeurIPS 2025, arXiv:2506.01926
- Zolkowski, Nishimura-Gasparian, McCarthy, Zimmermann & Lindner, [Early Signs of Steganographic Capabilities in Frontier LLMs](https://arxiv.org/abs/2507.02737), arXiv:2507.02737 (2025)
- Korbak et al., [Chain of Thought Monitorability: A New and Fragile Opportunity for AI Safety](https://arxiv.org/abs/2507.11473), arXiv:2507.11473 (2025)
- METR, [Details about METR's evaluation of OpenAI GPT-5](https://metr.org/evaluations/gpt-5-report/), 7 August 2025
- Schoen et al., [Stress Testing Deliberative Alignment for Anti-Scheming Training](https://arxiv.org/abs/2509.15541), arXiv:2509.15541 (2025)
- Jose, [Reasoning Models Sometimes Output Illegible Chains of Thought](https://arxiv.org/abs/2510.27338), arXiv:2510.27338 (2025)
- Guan et al., [Monitoring Monitorability](https://arxiv.org/abs/2512.18311), arXiv:2512.18311 (2025)
- Anthropic, [System Card: Claude Mythos Preview](https://www-cdn.anthropic.com/08ab9158070959f88f296514c21b7facce6f52bc.pdf), 7 April 2026
- Anthropic, [System Card: Claude Fable 5 & Claude Mythos 5](https://www-cdn.anthropic.com/57a52ea7d8f0e54e8a542e908266086df425cdf5/Claude%20Fable%205%20&%20Claude%20Mythos%205%20System%20Card.pdf), 9 June 2026
- Anthropic, [System Card: Claude Fable 5.1 & Claude Mythos 5.1](https://www-cdn.anthropic.com/0339e6a7c5c7b87f5c07798616dc32c215d14235/Claude%20Fable%205.1%20&%20Claude%20Mythos%205.1%20System%20Card.pdf), 1 September 2026
- Anthropic, [System Card: Claude Fable 5.2 & Claude Mythos 5.2](https://assets.claude.com/27d60918d218125e7504bc7354c4b4626ec56b11.pdf), 9 November 2026
- OpenAI, [GPT-6 Astra System Card](https://deploymentsafety.openai.com/gpt-6-astra/gpt-6-astra.pdf), 3 September 2026
- Sullivan & Koller, [On Language Drift during RLVR Post-Training](https://arxiv.org/abs/2610.02015), arXiv:2610.02015 (2026)
- Google DeepMind, [Gemini 4 Argon Safety & Security Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_4_safety_report.pdf), October 2026
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026
- Taylor, Goldowsky-Dill, Read, Golechha, Inglis, Fage, Buhl & Bloom (UK AI Security Institute), [Evidence & Trends in AI Monitorability](https://arxiv.org/abs/2612.03862), arXiv:2612.03862 (2026)
