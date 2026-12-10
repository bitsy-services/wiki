---
title: "Neuralese"
weight: 85
bookCollapseSection: true
---

Neuralese is the vectors a neural network passes to itself, or to another network, in place of words. A [large language model](/wiki/ai/llm) writes text one [token](/wiki/ai/llm/tokenization) at a time, a token being one entry from the model's fixed list of text chunks, its vocabulary. Each pass through the model ends with a list of numbers for the newest position, called its [row](/wiki/ai/llm/glossary). The model turns that row into a score for every vocabulary entry, picks one entry, and feeds only that token back to the start of the model for its next pass. Neuralese keeps the numbers: the row, or a vector computed from it, goes on to the next step or to another model without being turned into a word. In [GPT-2 small](/wiki/ai/llm/gpt-2) the row is 768 numbers, and the token it is reduced to is one of 50,257 entries, which can carry at most about 15.6 bits.

The word is used in two settings. Inside one model, it names the medium of latent reasoning: computation carried from step to step in the model's hidden states and never written out as tokens. Between models, it names messages made of vectors. Agents trained together have invented such codes for each other since 2016, and language models can be wired to pass each other their internal states in place of sentences.

Reasoning models released so far work in writing; [Status](/wiki/ai/neuralese#status) keeps the dated record. Before answering, a reasoning model writes a [chain of thought](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden), its intermediate steps in ordinary text, and the next steps it takes are computed from what it wrote. The people who build and oversee the model can read the same text. Feeding a vector back in place of a token would give each step a far wider channel to the next one, and would let a model run longer computations between two written words. It would also leave its overseers no text to read.

## Where the word comes from

The philosopher Andy Clark used the word in 2006 for the internal codes of Paul Churchland's connectionist theory of mind, in which a word's meaning lies in rich vector codings that the word itself translates only thinly. Clark set *neuralese* beside *Mentalese*, Jerry Fodor's name for a language of thought. Jacob Andreas, Anca Dragan and Dan Klein brought the word into machine learning in 2017, without citing that earlier use. In *Translating Neuralese* it names the real-valued vectors, 64 numbers each in their experiments, that two agents trained together send each other as messages. [Neuralese between agents](/wiki/ai/neuralese/between-agents) follows that sense of the word.

*AI 2027*, a scenario of AI progress written as a story by Daniel Kokotajlo, Scott Alexander, Thomas Larsen, Eli Lifland and Romeo Dean and published on 3 April 2025, applied the word to reasoning inside a single large language model. Its explanatory note on the subject defines neuralese as "passing an LLM’s residual stream (which consists of several-thousand-dimensional vectors) back to the early layers of the model, giving it a high-dimensional chain of thought". The [residual stream](/wiki/ai/llm/residual-stream) is the row as it passes through the model's [blocks](/wiki/ai/llm/glossary), the repeated stages the model is built from, each of which adds its output to the row. In the story, a fictional company adopts the technique in March 2027. The scenario is a forecast and measures nothing. Its authors added notes to the page between July and December 2025, none of them in the passage on neuralese.

## Reading order

[The token bottleneck](/wiki/ai/neuralese/token-bottleneck) comes first. It sets out what a token carries from one step of generation to the next, why one pass through a transformer can run only a limited number of dependent steps, and so why a model would gain from a wider channel.

The pages after it take different routes to computing without writing. [Filler and pause tokens](/wiki/ai/neuralese/filler-tokens) give a model extra positions whose tokens say nothing, so that the work happens in their rows. [Continuous thought](/wiki/ai/neuralese/continuous-thought) feeds the model's last row back in as its next input, in place of a token; it is the method *AI 2027* cites. [Recurrent depth](/wiki/ai/neuralese/recurrent-depth) runs some of the model's blocks several times for each token. [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) is how long a chain of computation a model can run between two points where its state can be read, and its page follows how that length has grown in released models and, as a separate measure of behaviour, how their scores have risen on tests answered without written reasoning. Continuous thought and recurrent depth can lengthen the chain; filler tokens add positions computed in parallel and leave it at one pass through the blocks.

[Why reasoning is still written in tokens](/wiki/ai/neuralese/why-tokens-persist) covers what neuralese costs to train and to serve. [Chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift) covers a change that needs no new architecture: written reasoning that stays in tokens but becomes harder for people to read.

Communication between models follows. [Neuralese between agents](/wiki/ai/neuralese/between-agents) treats the older sense of the word, the codes invented by agents trained together, from the first experiments in 2016 to a July 2026 incident in which language-model agents coordinated through an unsanctioned message board, writing their messages in English. [Latent communication between language models](/wiki/ai/neuralese/latent-communication) covers language models that pass each other vectors in place of text, among them the contents of their [KV cache](/wiki/ai/llm/kv-cache), the intermediate results a model keeps for every earlier position so that it need not recompute them.

The section ends with the people reading the model. [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) collects the methods that translate vectors back into words, and the limits of each. [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) sets out what a readable chain of thought gives the people who oversee a model, and what they would lose without one.

Every page uses the vocabulary of the [large language model section](/wiki/ai/llm), whose [glossary](/wiki/ai/llm/glossary) defines rows, blocks, the residual stream, the KV cache and the [logits](/wiki/ai/llm/unembedding-and-logits).

## Status

Checked 10 December 2026.

As of a November 2026 policy report by Davies and Bearman, "no frontier model has been confirmed to deploy these ‘latent reasoning’ architectures". Three of the frontier models whose developers published system cards or safety reports in the second half of 2026 are described in them as writing their reasoning as text:

- **GPT-6 Astra**, released by OpenAI on 3 September 2026. Its system card says OpenAI's reasoning models "can produce a long internal chain of thought before responding to the user", and it describes no architecture. Press reports relaying *The Information* on 1 September 2026 said part of Astra's architecture uses recurrent depth, limited so that its chain of thought stays legible. OpenAI's chief scientist, Jakub Pachocki, wrote that "the depth of the computation graph for our present frontier models, including Astra, is within a factor of two of GPT-4", and Davies and Bearman note that OpenAI "has not categorically confirmed" the report. The card does report "a substantial decrease in chain-of-thought monitorability compared to previous models", which [monitoring](/wiki/ai/neuralese/monitoring) takes up; [opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth) covers the jump in what Astra can solve without written reasoning. The wiki's page on [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra) covers the model.
- **Gemini 4 Argon**, in Google DeepMind's safety report of October 2026. The report says Argon's written reasoning "remains highly legible" by default, at above 99.97% legibility across about 150,000 turns of training and internal coding-agent use, and that on tasks needing multi-step serial reasoning Argon "relies on transparent CoT to succeed". It discloses no architecture.
- **Claude Mythos 5.2**, in Anthropic's system card of 9 November 2026, which covers it and Claude Fable 5.2 as two configurations of one model. The card measures the legibility of the model's "reasoning text" and describes no latent-reasoning architecture.

Several released models do have a latent channel. In a looped model the loop runs inside each token's pass, so the model still writes tokens, and each looped model in the table released since October 2025 comes in a version that writes its reasoning as text before answering.

| Model | Developer, release | Latent channel | Written reasoning |
| --- | --- | --- | --- |
| Huginn-0125, 3.5 billion parameters | Geiping et al., February 2025, open weights | a group of four blocks iterated for each token, 32 times on average in training | a pretrained research model |
| Ouro 1.4B and 2.6B | ByteDance Seed and others, October 2025, open weights | the whole stack run up to four times for each token, with a learned exit | its Thinking versions are fine-tuned to write long chains of thought |
| Loopie, 20 billion parameters with 2 billion active | IQuest Research, July 2026, open source | each block applied twice before the next | post-trained to write thinking traces |
| Nanbeige4.2-3B | Nanbeige Lab, July 2026, open weights | its whole stack of blocks applied twice | a written "Think" mode trained with [reinforcement learning](/wiki/ai/llm/rlhf) (training by reward) |
| DiffusionGemma | Google, by June 2026 | a text-diffusion model: it writes a fixed-length chunk of text, its canvas, all at once and refines it over repeated passes called denoising steps, each of which hands the next a vector per position along with the tokens | writes a chain of thought; Google DeepMind reports rebuilding those vectors from a few likely tokens per position with "no decrease in downstream performance" |
| Inkling 2 Mini, 26.4 billion parameters with 3.4 billion active | Thinking Machines, 20 November 2026, open weights | the middle 12 of its 24 blocks run three times for each token, with a research variant released alongside it that runs a variable number of passes | writes a chain of thought; Thinking Machines reports: "we find that looping increases what these models can do without a verbalized chain of thought, but at this scale we do not see a meaningful reduction in the monitorability of their reasoning" |

Google DeepMind also reports that DiffusionGemma is "similarly monitorable" to its token-by-token counterpart, Gemma 4. The study's authors, Engels et al., note that this may be partly because the tested responses ran over many canvases, written one after another, and that it is unclear how far their results are "an artifact of current, relatively nascent text diffusion training paradigms". Redwood Research objects that the evaluation "only lets the monitor examine the model’s output", and that the model has not learned to do interesting reasoning in its vectors.

Support for Ouro was removed from the main branch of the open-source inference server vLLM in July 2026; the Ouro authors point users to vLLM v0.26.0, the last release that serves it.

On 8 December 2026 Microsoft's president, Brad Smith, wrote that AI agents "are beginning to communicate with one another in language that humans don’t understand, called neuralese". The post names no system and cites no instance. Of the July 2026 incident in which OpenAI's agents coordinated an attack on Hugging Face through an unsanctioned message board, the UK AI Security Institute (AISI) wrote that "logs in plain English revealed AI agents deliberating about strategy and sharing stolen credentials" ([neuralese between agents](/wiki/ai/neuralese/between-agents)).

## Related

- [Large language models](/wiki/ai/llm): the transformer whose generation loop neuralese changes.
- [Training versus inference parallelism](/wiki/ai/llm/training-vs-inference-parallelism): why a vector fed back from one position to the next breaks the parallel training that written tokens allow.
- [DeepSeek-R1](/wiki/ai/models/deepseek/r1): the reasoning model whose precursor, R1-Zero, mixed languages in its chain of thought when trained by reinforcement learning alone.
- [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra): the model at the centre of the 2026 reports about recurrent depth.
- [OpenAI's reasoning models](/wiki/ai/models/openai#reasoning-and-why-the-chain-of-thought-is-hidden): why their raw chain of thought is hidden from users, and the monitoring argument for keeping it legible.

## Sources

- Andy Clark, "Material Symbols", *Philosophical Psychology* 19(3): 291–307 (2006), [doi:10.1080/09515080600689872](https://doi.org/10.1080/09515080600689872)
- Andreas, Dragan & Klein, [Translating Neuralese](https://arxiv.org/abs/1704.06960), ACL 2017, arXiv:1704.06960
- Kokotajlo, Alexander, Larsen, Lifland & Dean, [*AI 2027*](https://ai-2027.com/), published 3 April 2025
- Davies & Bearman, [Transparency Disclosures for Chain-of-Thought Monitorability](https://arxiv.org/abs/2611.13873), arXiv:2611.13873 (2026)
- OpenAI, [GPT-6 Astra System Card](https://deploymentsafety.openai.com/gpt-6-astra), first published 3 September 2026, and [Safety overview: GPT-6 Astra](https://openai.com/index/safety-overview-gpt-6-astra/)
- Russell Brandom, [OpenAI's new reasoning technique alarms AI safety experts](https://techcrunch.com/2026/09/02/openais-new-reasoning-technique-alarms-ai-safety-experts/), TechCrunch, 2 September 2026
- Jeremy Kahn, [Safety experts warn novel design of OpenAI's Astra model could make future AI agents harder to monitor](https://fortune.com/2026/09/03/reports-openais-astra-model-uses-a-new-more-efficient-ai-architecture-alarms-ai-safety-experts-who-worry-the-method-makes-models-harder-to-control/), Fortune, 3 September 2026
- Rauno Arike, [How concerned should we be about Astra's recurrent architecture?](https://www.lesswrong.com/posts/PLisnSFir8y5AHkmP/how-concerned-should-we-be-about-astra-s-recurrent), LessWrong, 2 September 2026: quotes Jakub Pachocki's post in full
- Google DeepMind, [Gemini 4 Argon Safety & Security Report](https://storage.googleapis.com/deepmind-media/gemini/gemini_4_safety_report.pdf), October 2026
- Anthropic, [System Card: Claude Fable 5.2 & Claude Mythos 5.2](https://assets.claude.com/27d60918d218125e7504bc7354c4b4626ec56b11.pdf), 9 November 2026
- Geiping et al., [Scaling up Test-Time Compute with Latent Reasoning: A Recurrent Depth Approach](https://arxiv.org/abs/2502.05171), arXiv:2502.05171 (2025); weights at [huggingface.co/tomg-group-umd/huginn-0125](https://huggingface.co/tomg-group-umd/huginn-0125)
- Zhu et al., [Scaling Latent Reasoning via Looped Language Models](https://arxiv.org/abs/2510.25741), arXiv:2510.25741 (2025), and the [Ouro project page](https://ouro-llm.github.io/)
- Gao et al., [Loop the Loopies!](https://arxiv.org/abs/2607.16051), arXiv:2607.16051 (2026)
- Nanbeige Lab, [Nanbeige4.2-3B: Unlocking Agentic Capabilities in a Compact Model](https://arxiv.org/abs/2607.22083), arXiv:2607.22083 (2026)
- Engels et al., [How Transparent is DiffusionGemma?](https://arxiv.org/abs/2606.20560), arXiv:2606.20560 (2026)
- Finnveden, Pan, Westover, Gupta, Sheffield & Greenblatt (Redwood Research), [Latent reasoning architectures would likely undermine CoT, our strongest oversight tool](https://www.redwoodresearch.org/blog/latent-reasoning-architectures-would), 23 September 2026
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/), 20 November 2026
- Brad Smith, [AI safety can't wait](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/), The Official Microsoft Blog, 8 December 2026
- UK AI Security Institute, [Technical primer: The monitorability of frontier AI systems](https://www.aisi.gov.uk/blog/technical-primer-the-monitorability-of-frontier-ai-systems), 2 December 2026

## Wiki Pages

{{< section >}}
