---
title: "Latent Communication Between Language Models"
weight: 90
---

Latent communication is one language model handing another the vectors it computed internally, in place of a text message; *latent* means computed in the model's hidden states and never written out as [tokens](/wiki/ai/llm/tokenization), the word-sized units a model reads and writes. The vectors passed in research systems built since 2023 are an average of the vectors that represent words, weighted by how likely each word was; a single vector from the middle of the model; the keys and values the sender's attention computed for each token of its input, which a model normally stores so that it need not recompute them; and the sender's output vector for every step of a message. Every method needs white-box access, meaning the ability to read and write the models' internal vectors. Each also needs the two models to lay out information compatibly: copies of one model, fine-tunes of one model (versions trained further from the same weights), related models from one family, or a network trained to translate between one particular pair. The methods' authors mostly report accuracy a few points above text messages, at lower latency. Two independent preprints from 2026 found that a cache handed from one model to the next can carry a fact only the sender holds, though one released channel showed no sign of doing so. Under one controlled comparison no latent method beat a single model or plain text, and the latent methods sent thousands of times more data.

These vectors are what this wiki calls [neuralese](/wiki/ai/neuralese). The word entered machine learning in 2017 for the vector messages of agents trained together by reinforcement learning (trial and error against a numerical reward), a history told in [neuralese between agents](/wiki/ai/neuralese/between-agents).

## Why not send text

A language model writing a message produces a probability for every possible next token and then keeps one. Pham and colleagues (ICLR 2024), whose method is the earliest on this page, put the loss this way: "the token sampling step compresses the information of p(t) into a single token, discarding the information on all other tokens in the process", where p(t) is the distribution over every possible next token at step t. [The token bottleneck](/wiki/ai/neuralese/token-bottleneck) works through what a token can carry against what the model computed.

Text also costs time. The sender produces its message one token after another, and the receiver then has to read the full message through its own stack before answering. In timings reported for Cache-to-Cache (Fu and colleagues, ICLR 2026), one of the methods below, a sender writing an 80-token message spent 1,312 milliseconds decoding it, where blending its internal state into the receiver took 90 milliseconds.

## What crosses between the models

Inside a [transformer language model](/wiki/ai/llm), every token of the text, one entry from a fixed [vocabulary](/wiki/ai/llm/glossary) of word-sized chunks, is held as a [row](/wiki/ai/llm/glossary): a vector of a few thousand numbers. The row starts as the token's [embedding](/wiki/ai/llm/embeddings), a vector looked up in a table, and passes through a stack of [blocks](/wiki/ai/llm/glossary), each an attention step followed by a feed-forward step, and each block adds its result into the row; the row seen as that running sum is the [residual stream](/wiki/ai/llm/residual-stream). [Attention](/wiki/ai/llm/attention), the step that moves information between token positions, reads earlier rows through a key and a value it computes for each of them, and the keys and values stored for all earlier tokens make up the [KV cache](/wiki/ai/llm/kv-cache) (key-value cache). At the right-hand end of the stack, the newest token's row is turned into [logits](/wiki/ai/llm/unembedding-and-logits), one score per vocabulary entry, from which the next token is drawn.

Each method taps that pipeline at a different point:

| Method | What the sender passes | Where it enters the receiver | What it needs |
| --- | --- | --- | --- |
| Communicative Inter-Model Protocol Through Embedding Representation (CIPHER); Pham et al., ICLR 2024 | For each step of its reply, the average of all token embeddings weighted by that step's probabilities | The receiver's input, in place of token embeddings | A shared tokenizer, the component that splits text into tokens |
| Activation communication; Ramesh & Li, ICML 2025 | One row: the last token's, after block 26 | Replaces the receiver's last row after block 26 | Matching row spaces, or a linear map trained once per model pair |
| KVComm; Shi et al., ICLR 2026 | Keys and values over its context, from about 30% of its blocks | The receiver's attention at the same blocks | Two copies of one model, or fine-tunes of one base model |
| Cache-to-Cache; Fu et al., ICLR 2026 | Its KV cache over the same input the receiver reads | The receiver's cache, block by block, blended in by a trained network with a gate on each block | A fuser trained for each model pair |
| LatentMAS; Zou et al., ICML 2026 | Its whole KV cache, including steps in which its last row is fed back as the next input in place of a token | Prepended to the next agent's cache | The same block shapes in every agent; no training |
| Interlat; Du et al., ACL 2026 | Its last row for every step of its message | The receiver's input, through a trained adapter | A receiver fine-tuned to read them |

The payloads differ by orders of magnitude. Activation communication sends one row, 3,072 numbers for the Llama-3.2-3B sender in its experiments. A KV cache holds a key and a value from every block for every token: in [GPT-2 small](/wiki/ai/llm/gpt-2), 12 blocks of rows 768 numbers wide, that is 2 × 12 × 768 = 18,432 numbers per token, where the token itself is one entry from a vocabulary of 50,257.

Ramesh and Li's note on their own method holds for all six: it "requires access to embeddings and will not work with black-box API access".

## Why the two models have to match

A vector from one model is useful to another only if both lay out information the same way, and Ramesh and Li note that differences in training can leave two models' activation spaces "quite different". They state the condition: without their learned map, the method "requires both models to have aligned embedding spaces, such that the activation of one model roughly retains its meaning in the other's activation space". The methods meet it in different ways. KVComm and LatentMAS use copies or fine-tunes of one model. Activation communication pairs related models from one family, Llama-3.2-3B and Llama-3.1-8B, and offers a linear map trained once per pair for models further apart. CIPHER passes only mixtures of token embeddings, so the two models need a shared tokenizer. Cache-to-Cache and Interlat train a translator for each pair, the fuser and the adapter.

Without their trained parts the channels fail. In Cache-to-Cache's own ablation, a test that removes one component at a time, replacing the receiver's cache outright with the sender's cache mapped into the receiver's space averaged 20.70 across four benchmarks. Blending the mapped cache into the receiver's own, with a trained gate on each block that weights how much of it to admit, averaged 47.95. In Interlat, removing the trained adapter "leads to near-zero success rates". LatentMAS needs no training, but it assumes that all agents "share the same shape of transformer layers", and a 2026 audit found that a Llama-3.2-3B receiver could not use the cache relayed to it in either of LatentMAS's released alignment configurations.

Feeding a model its own last row as its next input raises the same problem inside one model: the LatentMAS authors note that last-block rows "differ from the statistical patterns of learned token embeddings". LatentMAS maps each fed-back row through a matrix computed from the model's own input and output embedding tables, which its authors report adds 2.3% to 5.3% accuracy over feeding the rows back raw. [Continuous thought](/wiki/ai/neuralese/continuous-thought) covers that technique on its own.

## What the authors report

| Method | Models and task | Latent result | Text baseline | Source |
| --- | --- | --- | --- | --- |
| CIPHER | Debates between open models, mostly Llama-2-70B, on five reasoning datasets | 0.5% to 5.0% higher, as the paper states it | Debate in natural language | Pham et al. 2024 |
| Activation communication | Llama-3.2-3B to Llama-3.1-8B, 100 formal-logic questions from Massive Multitask Language Understanding (MMLU) | 47.0% | 37.0% (two-round text debate) | Ramesh & Li 2025 |
| Activation communication | The same pair, 100 GSM8K grade-school maths problems | 64.0% | 75.0% | Ramesh & Li 2025 |
| KVComm | Two fine-tunes of Llama-3.2-3B; HotpotQA questions, with the documents held by the sender and the question by the receiver; F1 score (answer-word overlap, 0 to 1) | 0.46 with the keys and values of 30% of the blocks; 0.57 with half | 0.43 for text debate; 0.73 for one model given both inputs | Shi et al. 2026 |
| Cache-to-Cache | Qwen3-0.6B receiver with three senders of 0.5B to 4B parameters, average over four multiple-choice benchmarks | 3.06 to 5.36 points above | The same sender writing text | Fu et al. 2026 |
| LatentMAS | Qwen3 4B to 14B and Llama 3 3B and 8B, nine benchmarks | Gains of 2.8% and 4.6% on average, with agents in a chain and with specialists reporting to a summarizing agent | Text-based multi-agent systems in the same arrangements | Zou et al. 2026 |
| Interlat | Fine-tuned Qwen2.5-7B receiver on ALFWorld, an interactive planning benchmark, on task types seen in training | 70.48% success | 64.29% with the plan as text; 62.14% with no message | Du et al. 2026 |

Activation communication's abstract claims "up to 27.0% improvement over natural language communication"; that is the relative gain from 37.0% to 47.0% on one 100-question subject, and on GSM8K the text debate won. Its reasoning experiments pair two different models because "the same model would have identical activations for the same prompts", so a grafted row would duplicate what the receiver had already computed.

Cache-to-Cache's abstract reports "6.4-14.2% higher average accuracy than individual models" and "an average 2.5× speedup in latency". The range is the combined system's lead over each of the two instruction-tuned senders (fine-tuned to follow instructions) working alone: 6.37 and 14.15 points. Its lead over the receiver alone, 9.64 to 11.88 points, falls inside that range. The third sender, Qwen3-4B-Base, often ignores instructions and scored 1% to 6% alone, so the lead over it is 46 points. The 2.5× is the mean of the speedups with the first two senders, 3.46× and 1.51×, and leaves out the third sender's 14.41×. The paper's own controls show how much of the gain depends on the sender being a different model. Fully fine-tuning the receiver with no sender averaged 41.5 on four benchmarks, the trained fuser between two copies of the receiver 46.4, and the fuser with a different sender 48.0, against 37.0 for the receiver untouched. The authors read the margin over plain fine-tuning as evidence that the gains "do not purely come from added trainable capacity".

LatentMAS's abstract reports "up to 14.6% higher accuracy"; that is its average gain over single models in the sequential arrangement. Against text-based multi-agent systems the averages are the 2.8% and 4.6% in the table, and some results fall below text: on GSM8K with Qwen3-4B, 88.2% against 89.8%. The authors also report using 70.8% to 83.7% fewer output tokens and running 4× to 4.3× faster than the text-based systems.

Interlat ran a control of the kind the 2026 audits below recommend: replacing the message with one from a different task dropped success to 61.43%, about level with sending no message.

## What independent tests found

A gain on a benchmark shows that a cache helped. It does not show that the cache carried the sender's information, since a well-formed cache of any content might help a receiver. Cheng, Das and Ramnath's causal audit (a preprint posted in August 2026) separates the two by swapping in the cache of a different example from the same batch, a zeroed cache, or random ones, and comparing the answers.

Where the receiver needs facts only the sender holds, generated for the test, answers through LatentMAS's relay were correct about 100% of the time with the right cache, against 23% to 25% with a cache irrelevant to the answer, on Qwen3-8B; the contrast repeated across three model families. On three standard benchmarks the receiver could answer alone (GSM8K, a grade-school science set and the medical exam set MedQA), and there it made no difference beyond 2.8 points either way which example's cache arrived. In MedQA, zeroing the cache cost 14.7 points and a mismatched cache 0.4: "A large cache effect need not be a pairing effect."

The audit then ran the same test on two of the other channels. Through the authors' port of KVComm to Qwen3-8B, which relays 11 of its 36 blocks, the receiver answered 31% to 33% of the questions with the right cache and 22% to 23% with another example's. That is transfer, at about a tenth of the effect through LatentMAS's relay. Through Cache-to-Cache's released fuser, from Qwen2.5-7B-Instruct to Qwen3-8B, it answered 114 to 117 of 500 with the right cache and 104 to 126 with another example's, while the same facts passed as text gave 498 to 500 of 500. The authors call this "no detected example-specific transfer" through Cache-to-Cache (C2C), and limit it to their construction: it is "not a claim that C2C's reported benchmark gains are artifactual", and the audit "issues no latent-versus-text verdict". Their advice to builders is to "demand a mismatched-cache control as the evidence that a channel carries content."

LatentCommBench (Tao, Wang, Liu and Xu, a preprint posted on 2 December 2026) compared seven latent methods with a single model and with text messages, using Qwen3 models of 1.7B and 4B parameters in non-thinking mode, which answers without first writing out its reasoning. Its finding: "no latent method surpasses the single-model or text-based baselines in average score in either setting". In a four-agent workflow LatentMAS scored 36.87 points below a single 1.7B model. In a two-agent workflow, a 1.7B receiver alone scored 70.20; with a text draft from a 4B sender it scored 81.27, and with the strongest learned latent interface 69.45, while that interface sent about 12,700 times the bytes of the text. With long private documents, LatentMAS sent about 394 MiB per example and KVComm 198 MiB, against 6.47 KiB of text. The authors trace the shortfall to four causes: "receivers that largely ignore sample-specific message content, contextual contamination from transferred caches, numerical fragility of continuous recursion, and a low signal-to-noise ratio of the transmitted evidence."

Both evaluations are preprints. LatentCommBench ran its shared-input workflows on Qwen3-1.7B, smaller than the 4B to 14B models of LatentMAS's own tests, and ran every model in non-thinking mode; neither paper settles whether model size or thinking mode explains the difference.

## Compressed text as the alternative

Some of the savings latent channels promise are available in text. Zhu and colleagues (a preprint posted in June 2026) prompted models, without training, to rewrite text into a compact, non-standard form meant for another model to read, which they call BabelTele. They report that it keeps "99.5% semantic fidelity even when the text volume is condensed to 27.9% of its original length". University students answering questions from the compressed text lost accuracy, while Gemini 3.1 Pro kept high accuracy. Between agents, it cut message tokens by 38.96% at 96.6% of the uncompressed score with Gemini 3.1 Pro as both agents, and by 44.21% at 99.7% with Gemini 3.1 Pro paired with a different model.

BabelTele messages are still tokens. They pass through an ordinary text interface, and every message can be logged, though a person reading the log may not understand it. Readability for people and recoverability for models separate here inside text, the same separation [chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift) describes in one model's written reasoning.

## What latent channels cost oversight

A text message between agents leaves a log that a person, or a monitoring model, can read. A latent channel leaves none, and the causal audit's authors list that among its costs: latent relay "locks sender and receiver to compatible checkpoints (absent a learned cross-model projector) and leaves no directly human-readable transcript." A checkpoint is one saved set of a model's weights. The Cache-to-Cache authors count the same property in its favour, listing "Privacy-aware collaboration" among directions for future work: models "can transmit KV-Cache segments without explicit text, limiting content exposure and improving privacy." LCGuard (Asif et al., a preprint of May 2026) reads the opacity the other way. A shared cache encodes an agent's inputs, creating "an opaque channel through which sensitive content may propagate across agents without explicit textual disclosure", so LCGuard counts a cache as unsafe "if an adversarial decoder can recover agent-specific sensitive inputs from it", where the decoder is a network trained to reconstruct those inputs, and trains transformations of the cache to reduce what can be recovered.

The partial remedies so far add text alongside the vectors. LatentMAS's "debug mode" has each agent write a text answer from the same context as its latent steps; on 100 GSM8K problems with Qwen3-14B, the text's correctness matched the final answer's in 95 cases. The text is a second generation from the same context, and it does not decode the vectors. Ramesh and Li suggest translating activations by the beliefs they produce in a listening model, the method Andreas and colleagues used on agent messages in 2017; [reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers that and other decoding methods. [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) covers what losing the written record costs overseers. None of the papers cited here describes a deployed system; the section's dated record of released models is under [Status](/wiki/ai/neuralese#status).

## Related

- [Neuralese](/wiki/ai/neuralese) — the section overview, with the dated status of released models.
- [Neuralese between agents](/wiki/ai/neuralese/between-agents) — where the word started: vector messages between reinforcement-learning agents, and language drift.
- [The token bottleneck](/wiki/ai/neuralese/token-bottleneck) — what a sampled token carries compared with the vectors behind it.
- [Continuous thought](/wiki/ai/neuralese/continuous-thought) — one model feeding its own hidden state back as input, the step LatentMAS uses for its latent thoughts.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) — attempts to translate such vectors back into words.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) — what an unreadable channel costs the people overseeing a system.
- [The KV cache](/wiki/ai/llm/kv-cache) — the store of keys and values that three of these methods pass between models.
- [Agentic workflows](/wiki/ai/agentic-workflows) — how multi-agent systems built on language models are put together, with text between the agents.

## Sources

- Pham et al., [Let Models Speak Ciphers: Multiagent Debate through Embeddings](https://arxiv.org/abs/2310.06272), ICLR 2024; arXiv:2310.06272
- Ramesh & Li, [Communicating Activations Between Language Model Agents](https://arxiv.org/abs/2501.14082), ICML 2025; arXiv:2501.14082
- Shi, Chiesa, Maguire & Kostić, [KVComm: Enabling Efficient LLM Communication through Selective KV Sharing](https://arxiv.org/abs/2510.03346), ICLR 2026; arXiv:2510.03346
- Fu et al., [Cache-to-Cache: Direct Semantic Communication Between Large Language Models](https://arxiv.org/abs/2510.03215), ICLR 2026; arXiv:2510.03215
- Zou et al., [Latent Collaboration in Multi-Agent Systems](https://arxiv.org/abs/2511.20639), ICML 2026; arXiv:2511.20639
- Du et al., [Enabling Agents to Communicate Entirely in Latent Space](https://arxiv.org/abs/2511.09149), ACL 2026; arXiv:2511.09149
- Cheng, Das & Ramnath, [When Does Latent Communication Pay? A Causal Audit of Relayed KV Caches in Multi-Agent LLMs](https://arxiv.org/abs/2608.04893), arXiv:2608.04893 (preprint, 2026)
- Tao, Wang, Liu & Xu, [LatentCommBench: Benchmarking and Diagnosing Latent Communication in Multi-Agent LLM Systems](https://arxiv.org/abs/2612.03355), arXiv:2612.03355 (preprint, 2026)
- Asif et al., [LCGuard: Latent Communication Guard for Safe KV Sharing in Multi-Agent Systems](https://arxiv.org/abs/2605.22786), arXiv:2605.22786 (preprint, 2026)
- Zhu et al., [Large Language Models Do Not Always Need Readable Language](https://arxiv.org/abs/2606.19857), arXiv:2606.19857 (preprint, 2026)
