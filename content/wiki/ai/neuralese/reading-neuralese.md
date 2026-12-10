---
title: "Reading Neuralese"
weight: 100
---

[Neuralese](/wiki/ai/neuralese) is the name for the vectors of numbers a neural network passes to itself, or to another network, in place of words; reading it means turning such a vector back into text. Three kinds of reader do this. A belief-matching translator picks the human phrase that would leave a listener with the same guesses about the speaker's situation as the vector does; a lens multiplies the vector by the model's own [unembedding](/wiki/ai/llm/unembedding-and-logits), the matrix that scores every token, and lists the highest-scoring [tokens](/wiki/ai/llm/tokenization), the word-sized chunks of text a model works in; a sentence decoder feeds the vector to a language model that writes a description of it. Each works in part. Lenses recover the intermediate numbers of most correctly solved arithmetic problems in small models trained to imitate written reasoning, and sentence decoders describe any vector fluently but have been caught reporting facts from their own training in place of the target model's. With no ground truth for what a vector means, a translation is as trustworthy as the independent check behind it, such as changing a number in the input and checking that the decoded value changes with it.

## What is being read

Inside a [transformer](/wiki/ai/llm), the architecture of today's language models, each token is carried as a [row](/wiki/ai/llm/glossary), one vector per token position: 768 numbers wide in [GPT-2 small](/wiki/ai/llm/gpt-2), where it passes through 12 [blocks](/wiki/ai/llm/glossary), the model's repeated processing stages, which each add their output into it. Neuralese is a vector like this used where a token would normally go: [continuous thought](/wiki/ai/neuralese/continuous-thought) feeds the final row back in as the next input, [recurrent depth](/wiki/ai/neuralese/recurrent-depth) runs a group of blocks several times over the same row, and agents trained together [send each other vectors](/wiki/ai/neuralese/between-agents). Reasoning done this way is latent: computed in the rows and never written out as tokens.

No corpus pairs such vectors with sentences that mean the same. In the words of Andreas, Dragan and Klein (2017), "there are no bilingual 'speakers' of both neuralese and natural language".

## Translating agent messages by matching beliefs

Andreas et al. translated the 64-number messages of agents trained to cooperate in three games, among them one in which an agent describes one of two colours so its partner can pick it out, and one in which two cars that cannot see each other must reach their goals without colliding. A phrase is a correct translation, in their definition, when it leaves a listener with the same belief as the message, a probability distribution over the speaker's situation. The translator returns the closest phrase from a fixed list of phrases people had used in the same games, so it cannot produce a phrase people had not already used. For an idealized game with one message, one action, a reward between 0 and 1 and a listener that picks the best action for its belief, they proved that a translation whose belief mismatch is at most D costs at most √(2D) in expected reward.

No person read the translations. A "model human" stood in: a simple regression, fitted to recorded human play, that agreed with real people's judgments 77 to 83% of the time. Given translated agent messages in the colour game, it picked the right one of two colours 86% of the time, against 72% through a conventional translator (one trained on which phrases go with which messages), 83% for messages written by people and 50% with random translations. In the driving game, recorded human drivers replayed against an agent through the translator earned about a fifth less reward than two agents sharing neuralese, and finished 67% of games, the same rate as through the conventional translator.

## Reading a row with the model's unembedding

A language model already holds one translator from rows to words: its last step. In GPT-2 small, the row leaving block 11 is rescaled to a standard size and multiplied by the unembedding, a matrix with one 768-number vector for each entry in the [vocabulary](/wiki/ai/llm/glossary), the model's fixed list of 50,257 tokens; the result is the [logits](/wiki/ai/llm/glossary), one score per token, and the top score is the prediction. The logit lens applies that step to a row from partway through:

```text
                                 depth →

 embed ─▶ block 0 ─▶ … ─▶ block 5 ─▶ … ─▶ block 11 ─▶ norm, unembedding ─▶ the model's next-token scores
                            │
                            └──────────────────────▶ norm, unembedding ─▶ the lens's next-token scores
```

A 2020 blog post by nostalgebraist named the method and showed it on GPT-2's 1.5-billion-parameter version: early blocks "sometimes look like nonsense, and sometimes look like very simple guesses about the output", and later blocks sharpen the guess. It works because each block adds into the [residual stream](/wiki/ai/llm/residual-stream#you-can-read-it-almost-linearly), the running sum the row is, so the row tends to keep one coordinate system from block to block.

On other models it breaks. Belrose et al. (2023) found that on GPT-Neo-2.7B, at most blocks, the lens's average prediction is 4 to 5 bits from the model's own by a divergence measure, a gap the paper calls bias and describes as "quite large". Belrose et al.'s tuned lens adds a small trained translator per block, fitted with no human labels so the lens's output matches the model's final output. On models up to 20 billion parameters it showed much lower bias and [perplexity](/wiki/ai/llm/perplexity) (roughly, how many tokens a predictor is choosing between) than the logit lens, but on eliciting a model's secret word the results were "mixed", with no way to pick the right block in advance.

Huginn and Inkling 2 Mini, models that run a middle group of blocks several times per token, end in a fixed group of blocks called the coda (Lu et al. 2025; Lee et al. 2026); the coda lens runs those blocks on the intermediate rows of every position before the unembedding.

## What lenses find in latent reasoning

Coconut, from Hao et al. at Meta in 2024, feeds GPT-2's final row back as the next input in place of a token, and the unembedding can still score that row. For a problem in which James runs 3 sprints of 60 metres 3 times a week, the first continuous thought decodes to "180", in two spellings, and "9": 180 is 3 × 60 and 9 is 3 × 3, the first steps of two different routes to the weekly total, 540. The paper shows this one example and says such readings come "often", without a count.

Dilgren and Wiegreffe (COLM 2026) searched every latent position's top ten tokens for complete worked solutions to GSM8K-Aug, an enlarged set of grade-school maths problems. For Coconut on GPT-2 small the reference solution was there in 54% of correctly answered problems, against 2 to 8% for the best of five solutions borrowed from other problems; operators such as × rarely appeared, so the search looked only for each step's numbers. They also read without an answer key: decode a step, change one number in the question, and check that the decoded value moves as the arithmetic says. On 460 problems whose numbers are single tokens, with three such edits required to pass at every step, Coconut on GPT-2 small yielded a verified solution for 67% of its correct answers, and moving Coconut to Llama-3.2-1B-Instruct cost up to 49 percentage points of verified solutions.

Cywiński et al. (December 2025, a blog post) read a model built on Llama 3.2 1B with CODI (Shen et al. 2025), which trains six continuous thoughts to stand in for a written chain of thought. The logit lens placed the two intermediate values of three-step problems in the third and fifth of the six thoughts, though those vectors were "not perfectly interpretable via the logit lens", and activation patching, overwriting a vector with one taken from other runs, agreed: a vector for a different second-step value moved the final answer to the matching new answer far more often than a random vector did, at a rate the authors call "not very high".

Looped models read less cleanly. Lu et al. (2025) probed Huginn-3.5B, running its looped group of four blocks 16 times per token, on one-digit problems such as (9 + 8) × 2, which it solved 19% of the time with written reasoning suppressed. The logit and coda lenses disagreed, one reading a row as words such as "unity" where the other read digits, and the authors report "limited evidence of interpretable latent CoT" without ruling it out. On Inkling 2 Mini, which Thinking Machines says still writes a chain of thought, Goodfire reported in a November 2026 blog post that tuned and coda lenses "work very well" and the logit lens works only near the end of each loop (Lee et al. 2026), counting a lens right when its top 50 tokens include the model's next output token on ordinary web text; Goodfire calls the results early.

DiffusionGemma, a text-diffusion model from Google DeepMind, refines its output over repeated passes called denoising steps, and each step hands the next, along with the tokens, a dense vector per position: an average of the token embeddings (the model's input vectors for tokens), weighted by the previous step's output probabilities. In a 2026 preprint on their company's model, Engels et al. rebuilt that vector from a handful of likely tokens per position, picked with the logit lens, and the model's scores on code, maths and science benchmarks stayed where they were. They tie the result to the model's design, which "biases the vector that gets passed between denoising steps towards the embedding vectors", and warn that it "need not apply in future latent reasoning models".

## Decoded values the model does not use

A value that decodes from a vector is held there; whether the answer depends on it is a separate question, and Dilgren and Wiegreffe call their own solution-finding "correlational rather than causal". Coconut's paper reports that on ProsQA, a synthetic task of chaining rules such as "Every dax is a wug" through a graph of invented concepts, its thoughts keep several candidates open: after one thought, candidates scored 0.33, 0.32 and 0.16, and after two the model favoured a child of the second at 0.87, which the authors liken to breadth-first search. Those scores come from forcing the model back into words after each thought and reading the probability of the first concept it writes, a different reader from the lens. Dilgren and Wiegreffe argue that in the original paper's analysis across the test set, the candidate the first thought favours is the model's final answer. In a 2026 preprint, Rizvi-Martel et al. found that removing the latent tokens of Coconut models [fine-tuned](/wiki/ai/llm/fine-tuning) from pretrained models, GPT-2 up to SmolLM2 1.7B, changed their ProsQA predictions by at most 1.0%; a lens on those tokens showed the final answer ahead of the other concepts throughout, and they conclude that the model computes the answer in one pass and copies it through the latent tokens.

Readability also depends on training. Deng et al. (2023) trained GPT-2 medium to solve grade-school maths problems without writing out its steps, with a readout at each block trained to match the written steps. Before a final round of joint training the readouts spelled steps such as "4*2=8 4*8=32"; after it, accuracy rose from 11.2% to 21.9%, the readouts became "rewrite HELPonialrunnerGreek 6 inscribedidget Store diversion", and answers derived from them fell from 9.4% correct to 0%.

## Asking a language model to describe the vector

A sentence decoder hands the vector to a language model and lets it write: the decoder runs a prompt containing a placeholder token, and partway through, the placeholder's row is overwritten with, or added to, the vector being read, a step called patching. Whatever the decoder writes next is the reading.

| Method | How it reads | Training | Tested on | Reported result |
|---|---|---|---|---|
| Patchscopes (Ghandeharioun et al. 2024) | the same or a larger model, with a prompt chosen for the question | none | Llama 2 13B, Vicuna 13B, GPT-J 6B, Pythia 12B | beat a trained classifier on 6 of 12 attribute questions on GPT-J 6B, counting an answer right if any decoding block produced it within 20 tokens |
| LatentQA (Pan et al. 2024) | a copy of the model fine-tuned to answer any question about the vector | 16,732 synthetic dialogues | Llama-3-8B-Instruct | from the rows of the user's turn alone, gave answers from which a second model picked a hidden "Pretend you are X" persona, 18.7 points ahead of GPT-4 reading the full dialogue, on 25 scientists |
| Activation Oracles (Karvonen et al. 2025) | LatentQA's approach, trained on a mix of tasks | about 1 million examples | Llama-3.3-70B, Gemma-2-9B, Qwen3-8B, Claude Haiku 3.5 | named the secret word of a Gemma-2-9B tuned to hint at it without saying it 21% of the time, against 4% for the best logit-lens-based method |
| Natural language autoencoders (Fraser-Taliente et al. 2026) | a verbalizer writes a description, and a reconstructor must rebuild the vector from that text alone | trained together: the verbalizer by reinforcement learning (trial and error against a numerical reward) on how well the vector is rebuilt, the reconstructor by supervised training | Claude Haiku 3.5, Haiku 4.5, Opus 4.6 | descriptions explain 60 to 80% of the vector's variance |

The natural language autoencoder (NLA), published by Anthropic in May 2026, needs no labelled data: its score is the share of the vector's variance the reconstruction explains. The score does not require the description to be readable, or even to be about the vector; starting both models from a summarizing task, with a penalty for drifting from that start, keeps the descriptions readable.

## How far a sentence decoder can be trusted

A sentence decoder is a capable language model in its own right, and can answer correctly without reading the vector: by text inversion, rebuilding the input text from the vector and answering from that, or from facts stored in its own weights. Li et al. (ICML 2026) tested both on 8-billion-parameter models. On the attribute questions Patchscopes and LatentQA were scored on, a prompt given only the input text, with no vector, matched or beat both: average accuracy 0.64, against 0.64 for LatentQA and 0.38 for Patchscopes on Llama 3.1 8B. When the target was fine-tuned on biographies of invented people and the decoders were not, both decoders scored 0.00 on all six attributes; with the invented biographies in the decoder and not the target, they scored 0.12 to 0.50, reporting facts the target's vectors could not hold. The Activation Oracle authors, rebuilding that test, report that their oracles recover some fine-tuned facts from the target's rows alone: about 14% correct on the open models and 35% on Claude Haiku 3.5.

In a March 2026 blog post, Jakkli, Rajamanoharan and Nanda found 49.4% of the released Activation Oracles' answers about Qwen3-32B's reasoning too generic to falsify. Given two states with identical tokens and different rows, the oracle gave the same classification in 53 of 54 cases. The NLA paper finds that its verbalizers make false claims about the context "at a substantial rate", and that this rate "stays roughly flat through training".

What separates reading from guessing is a check the decoder cannot pass on its own:

| Check | What it rules out | Used by |
|---|---|---|
| a prompt given the same input text and no vector | answers recovered from the input text | Li et al. 2026 |
| a target fine-tuned on facts the decoder lacks, and the reverse | answers from the decoder's own training | Li et al. 2026; Karvonen et al. 2025 |
| change one number in the input and see whether the decoded value follows | values that only correlate with the answer | Dilgren & Wiegreffe 2026 |
| remove the vector, or patch in one carrying a different value | readable values the model does not use | Rizvi-Martel et al. 2026; Cywiński et al. 2025 |
| two runs with identical tokens and different internal states | readings driven by the visible text | Jakkli et al. 2026 |

## What has not been tested

Every reasoning step recovered above comes from models taught latent reasoning from written solutions: Coconut, CODI and Deng et al.'s model, whose readouts were trained on the written steps. Cywiński et al. suggest that models "trained via pure reinforcement learning without a verbalized teacher" may "develop more alien representations", and Dilgren and Wiegreffe say lenses may not work on models that learn latent reasoning in pretraining; on the looped models trained that way, lenses so far predict the next token or disagree with each other. The NLA authors call the possibility that some of a vector's content cannot be put into words "currently untested". Which released models carry a latent channel to read is tracked under [Status](/wiki/ai/neuralese#status).

## Related

- [Neuralese](/wiki/ai/neuralese): the section overview, the word's history, and which models use it.
- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck): what a token carries between steps, and why a model would reason in vectors.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought): Coconut and CODI, and whether their thoughts are used.
- [Recurrent depth](/wiki/ai/neuralese/recurrent-depth): Huginn and Inkling 2 Mini, the looped models the coda lens reads.
- [Opaque serial depth](/wiki/ai/neuralese/opaque-serial-depth): how much computation runs between readable states, DiffusionGemma's included.
- [Neuralese between agents](/wiki/ai/neuralese/between-agents): the agent games whose messages Andreas et al. translated.
- [Latent communication between language models](/wiki/ai/neuralese/latent-communication): vectors passed between language models.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring): what overseers lose if reasoning moves into vectors, and the NLA audit findings.
- [The unembedding and logits](/wiki/ai/llm/unembedding-and-logits): the matrix every lens reuses.
- [Superposition](/wiki/ai/neural-network/superposition): why one number in a vector means little, and the sparse autoencoders that pull features apart.

## Sources

- Andreas, Dragan & Klein, [Translating Neuralese](https://arxiv.org/abs/1704.06960), ACL 2017, arXiv:1704.06960
- nostalgebraist, [interpreting GPT: the logit lens](https://www.lesswrong.com/posts/AcKRB8wDpdaN6v6ru/interpreting-gpt-the-logit-lens), LessWrong (31 August 2020), blog post
- Belrose et al., [Eliciting Latent Predictions from Transformers with the Tuned Lens](https://arxiv.org/abs/2303.08112), arXiv:2303.08112 (2023; version 6, November 2025)
- Hao et al., [Training Large Language Models to Reason in a Continuous Latent Space](https://arxiv.org/abs/2412.06769), COLM 2025, arXiv:2412.06769: Coconut
- Shen et al., [CODI: Compressing Chain-of-Thought into Continuous Space via Self-Distillation](https://arxiv.org/abs/2502.21074), arXiv:2502.21074 (2025)
- Dilgren & Wiegreffe, [Are Latent Reasoning Models Easily Interpretable?](https://arxiv.org/abs/2604.04902), COLM 2026, arXiv:2604.04902
- Cywiński, Bussmann, Conmy, Engels, Nanda & Rajamanoharan, [Can we interpret latent reasoning using current mechanistic interpretability tools?](https://www.lesswrong.com/posts/YGAimivLxycZcqRFR/can-we-interpret-latent-reasoning-using-current-mechanistic), LessWrong (22 December 2025), blog post
- Lu et al., [Latent Chain-of-Thought? Decoding the Depth-Recurrent Transformer](https://arxiv.org/abs/2507.02199), COLM 2025 workshop, arXiv:2507.02199: Huginn
- Lee, Krishnamurthy, Merullo, Balsam & Lubana, [Interpreting Inkling 2 Mini](https://www.goodfire.com/research/interpreting-inkling-2-mini/), Goodfire (20 November 2026), blog post
- Thinking Machines, [Introducing Inkling 2 Mini](https://thinkingmachines.ai/news/inkling-2-mini/) (20 November 2026), company announcement
- Engels et al., [How Transparent is DiffusionGemma?](https://arxiv.org/abs/2606.20560), arXiv:2606.20560 (2026, preprint)
- Rizvi-Martel, Rabusseau & Mosbach, [The Illusion of Superposition? A Principled Analysis of Latent Thinking in Language Models](https://arxiv.org/abs/2604.06374), arXiv:2604.06374 (2026, preprint)
- Deng et al., [Implicit Chain of Thought Reasoning via Knowledge Distillation](https://arxiv.org/abs/2311.01460), arXiv:2311.01460 (2023)
- Ghandeharioun, Caciularu, Pearce, Dixon & Geva, [Patchscopes: A Unifying Framework for Inspecting Hidden Representations of Language Models](https://arxiv.org/abs/2401.06102), ICML 2024, arXiv:2401.06102
- Pan, Chen & Steinhardt, [LatentQA: Teaching LLMs to Decode Activations Into Natural Language](https://arxiv.org/abs/2412.08686), ICLR 2026, arXiv:2412.08686
- Karvonen et al., [Activation Oracles: Training and Evaluating LLMs as General-Purpose Activation Explainers](https://proceedings.mlr.press/v306/karvonen26a.html), ICML 2026, PMLR 306, arXiv:2512.15674
- Fraser-Taliente, Kantamneni, Ong et al. (Anthropic), [Natural Language Autoencoders Produce Unsupervised Explanations of LLM Activations](https://transformer-circuits.pub/2026/nla/index.html), Transformer Circuits Thread (7 May 2026)
- Li, Ceballos Arroyo, Rogers, Saphra & Wallace, [Do Activation Verbalization Methods Convey Privileged Information?](https://arxiv.org/abs/2509.13316), ICML 2026, arXiv:2509.13316
- Jakkli, Rajamanoharan & Nanda, [Current activation oracles are hard to use](https://www.lesswrong.com/posts/LXQBcztrWKhtcgQfJ/current-activation-oracles-are-hard-to-use), LessWrong (3 March 2026), blog post
