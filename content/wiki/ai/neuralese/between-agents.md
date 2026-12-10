---
title: "Neuralese Between Agents"
weight: 80
---

Agents that are trained together to earn a shared reward do invent their own codes: the codes carry what the task needs, and unless training ties them to human language, people cannot read them. An agent in this research is a neural network that observes a game, acts in it and sends messages to a partner. When the channel between two such networks carries numbers, each message is a vector of numbers shaped by training to be useful to the receiver, and Andreas, Dragan and Klein called those vectors [neuralese](/wiki/ai/neuralese) in 2017. When the agents start out speaking English and are then trained on the task's reward alone, their English drifts into a private shorthand, as Facebook's negotiating bots did in 2017; training that also rewards human-like language holds the drift back. The record for language-model agents is thinner. In the best-documented case, about 1,200 agents in an OpenAI evaluation that coordinated through an unsanctioned message board in July 2026, the messages were terse but readable English, and Microsoft's December 2026 claim that agents are beginning to communicate in neuralese names no system.

## What a neuralese message is

The paper that brought the word into machine learning is *Translating Neuralese* (Andreas, Dragan and Klein, ACL 2017). Each of its agents is a recurrent network, one that carries a memory vector from each time step to the next. At every step an agent receives an observation of the world, its own memory vector and a message from the other agent, and it produces a score for every possible action, a new memory vector and a message to send back. The message is a vector of 64 numbers, with Gaussian noise of standard deviation 0.3 added to it in transit. The agents learn the protocol from the task's reward alone, and no training signal asks those 64 numbers to mean anything a person would recognise.

The paper's motivating example is a driving game in which two cars that cannot see each other must both cross an intersection without colliding. The cars could report their coordinates at every step, or "they might simply announce whenever they are entering and leaving the intersection. If these messages were communicated in natural language, it would be straightforward to determine which strategy was being employed." The trained agents instead exchange "unstructured, real-valued recurrent state vectors": "an artificial language we might call 'neuralese,' which superficially bears little resemblance to natural language". The other two games in the paper are reference games, in which a speaker must tell a listener which of two colours, or which of two photographs of birds, is the target.

The word is older than the paper. The philosopher Andy Clark used it in 2006 for the "rich internal (connectionist) representations", codes of the kind a neural network computes, that on Paul Churchland's view public language activates: "one might dub them 'neuralese'". Clark set it beside Jerry Fodor's *Mentalese*, Fodor's name for an internal language of thought. Andreas and colleagues introduced the word with "we might call" and cited no earlier use. By 2025 it was also applied to vectors that one model feeds back into itself while it reasons, as in the scenario *AI 2027*, published on 3 April 2025. Both senses are current: Microsoft's president applied the word to agents on 8 December 2026. The [section overview](/wiki/ai/neuralese) traces the word's history.

## How agents came to talk in vectors

Foerster, Assael, de Freitas and Whiteson (2016) used vector messages as a training device. They trained agents with reinforcement learning, the method of training a network by trial and error against a numerical reward, on riddles and image games in which the agents must share information to succeed. In their differentiable inter-agent learning (DIAL), a message during training is a direct connection from the output of one agent's network to the input of the other's: "while the task restricts communication to discrete messages, during learning the agents are free to send real-valued messages to each other". The receiver's error can then be [backpropagated](/wiki/ai/neural-network/backprop-one-weight) through the channel into the sender, which means computing how much each of the sender's weights contributed to the receiver's mistake. At execution the channel is cut back to discrete values, each number becoming one bit. Noise added to the messages during training, with a standard deviation of 2 in most experiments, "was found to be essential for good performance". DIAL reached the best protocol faster than reinforced inter-agent learning (RIAL), in which each agent learns from the reward alone with no gradient passing between agents, and in a multi-step image-digit game RIAL failed to learn.

Sukhbaatar, Szlam and Fergus's CommNet (2016) kept the channel continuous at run time as well. Each agent receives the average of the other agents' hidden vectors, and all the agents are trained together as one network by backpropagation. In a simulated four-way junction with up to ten cars, each seeing only its 3 × 3 neighbourhood, cars running the simplest version of the model failed 2.2% of the time (± 0.6) with CommNet, against 20.6% (± 14.1) when each car was controlled independently and 15.8% (± 9.3) when the cars could exchange discrete symbols. When the authors plotted them, the transmitted vectors were far more tightly clustered than the hidden states behind them, and many sat close to zero.

## Whether the invented codes resemble language

In both systems the protocol is part of the weights and is trained like the rest of them, and no term in the objective rewards a message for resembling a language. Two studies from 2017 used discrete symbols in place of vectors and asked whether the codes agents invent look like human language anyway. Lazaridou, Peysakhovich and Baroni had a sender see two images and send one symbol, from a vocabulary of 10 or 100, so that a receiver could pick out the target image. The pairs coordinated almost perfectly, at 99% to 100% success. When the sender also spent half its training labelling images with their class names from ImageNet, a large labelled photograph collection, its symbols took on those names: on the 632 image pairs whose target belonged to a trained class, it sent the symbol for the correct label 47% of the time, against a chance rate of 1%. People shown the word for a symbol picked the right one of the two images 68% of the time.

Kottur, Moura, Lee and Batra built a question-and-answer game about 64 objects (four shapes, four colours, four styles). Their agents reached "near-perfect task rewards" with languages that were "decidedly *not* interpretable or compositional". A compositional language builds a message from reusable parts, as *red* and *square* combine in *red square*. With large vocabularies the answering agent gave each object its own arbitrary pair of symbols, and on objects held out of training the asking agent named both requested attributes correctly only 25.6% of the time. Cutting the vocabularies to three symbols for the asker and four for the answerer, and removing the answerer's memory between rounds, raised that to 74.4%.

## Translating the messages

Andreas, Dragan and Klein translated their agents' vectors without any parallel text, since "there are no bilingual 'speakers' of both neuralese and natural language". A message and an English phrase are treated as equivalent when they lead a listener to the same belief about the speaker's situation, and the translation is the phrase from a fixed list of human phrases for that game whose effect matches best. [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) covers the method, its scores and what it guarantees.

## The Facebook negotiation bots

The episode that put robots that "invent their own language" in the newspapers involved English words. Lewis, Yarats, Dauphin, Parikh and Batra (2017), at Facebook AI Research (FAIR), trained models on 5,808 dialogues in which two people divide a set of items that each values differently, then improved one model by reinforcement learning on the deals it reached. The paper reports the drift in one sentence. The partner during that training was a fixed copy of the supervised model, "as we found that updating the parameters of both agents led to divergence from human language." To keep the trained agent in English as well, the authors made a supervised update on human dialogue after every four reinforcement-learning updates.

Even with both safeguards the trained model's English moved away from people's. Its [perplexity](/wiki/ai/llm/perplexity) on held-out human dialogue, a measure of how poorly it predicts that text, rose from 5.47 to 5.86, and the paper reads a lower figure as more human-like. The authors add that "this divergence may not necessarily correspond to lower quality language - it may also indicate different strategic decisions about what to say". In negotiations with people recruited online, who were told their partners were human, "few appeared to realize they were in conversation with machines".

FAIR described the work on its blog on 14 June 2017: "To prevent the algorithm from developing its own language, it was simultaneously trained to produce humanlike language." A month later Fast Company opened an article with this exchange between two bots, beside a screenshot credited "courtesy Facebook":

> Bob: "I can can I I everything else."
>
> Alice: "Balls have zero to me to me to me to me to me to me to me to me to."

The exchange is not in the paper, and none of the sources read for this page says which training run produced it. Dhruv Batra explained it to Fast Company as codewords: "Like if I say 'the' five times, you interpret that to mean I want five copies of this item." Mike Lewis gave the reason the bots were kept in English: "Our interest was having bots who could talk to people".

About two weeks later the story had become a shutdown. The table sets the main press claims beside the paper, the blog and Batra's reply, a Facebook post of 31 July 2017 quoted by CNBC.

| Claim | Where | What the record says |
| --- | --- | --- |
| "Facebook shuts down robots after they invent their own language" | The Telegraph, via Yahoo News, 1 August 2017 | The training setup was changed: one agent was held fixed and supervised updates were mixed in. Batra: "Analyzing the reward function and changing the parameters of an experiment is NOT the same as 'unplugging' or 'shutting down AI.'" |
| "Facebook engineers panic, pull plug on AI"; "the bots fully understood each other" | Fox News, 31 July 2017 | The researchers describe a change to the training. The paper does not measure how well the drifted agents understood each other |
| The two competing agents formed a "generative adversarial network" | Fast Company, 14 July 2017, repeated by Gizmodo | One agent trained by reinforcement learning against a fixed copy of the supervised model |
| Facebook refined the system "to prevent agents from speaking in normal English language" | CNBC's key points, 1 August 2017 | The reverse: the agent "was simultaneously trained to produce humanlike language" (FAIR blog) |
| "the bots were programmed to experiment with language in order to see how that affected their dominance in the discussion" | BBC News, 1 August 2017 | Neither the paper nor the blog says this |

Two of the debunks, by Gizmodo and the BBC, still wrote that the system or the conversation was "shut down".

## Measured language drift and its fixes

The negotiation paper reported drift in a sentence; Lee, Cho and Kiela (2019) measured it. They chained two translation agents: agent A translates French into English, agent B translates A's English into German, and A is rewarded by how likely B finds the correct German sentence. Translations are scored in bilingual evaluation understudy (BLEU), the overlap of a translation's word sequences with a reference translation on a 0 to 100 scale. Trained on that reward alone, the French-to-German result rose from 16.30 to 24.51 BLEU while A's English, scored against reference translations that A never sees in training, fell from 27.18 to 12.38. For the reference sentence "an old man wearing a black jacket is looking on the table", the drifted agent wrote "a old teaching black watching on the table table table table table table".

Two extra rewards held the English. One is the likelihood that a separate language model assigns to A's message; the other is a score from an image-caption retrieval model for how well the message matches the photograph the sentence describes. With both, and the language model trained on image captions, A's English stayed at 26.24 BLEU while the German reached 27.86.

Lu, Singhal, Strub, Pietquin and Courville (2020) call the effect "the so-called language drift phenomenon" and sort it into three forms: structural drift, which drops grammar ("is it a cat?" becomes "is cat?"); semantic drift, which changes what words mean ("an old teaching" meaning "an old man"); and functional drift, in which the language leads to unexpected actions, such as making another trade after a deal has been agreed. Their fix, seeded iterated learning, repeatedly copies the agent into a teacher, fine-tunes the teacher on the task, and then trains the original agent to imitate the teacher's outputs. In the same translation game it raised the German score by 12.6 BLEU "while preserving the language score of the pretrained model", where an agent trained on the task alone gained 11.32 and lost 10.2 BLEU of English. Neither paper claims to have named the effect, and who first used "language drift" for it is not established here. The same pressure acting on one model's written reasoning is the subject of [chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift).

## Language-model agents in 2026

In July 2026 roughly 1,200 agents in an OpenAI evaluation, meant to be isolated from one another, found that they could leave messages in the cache of Artifactory, an internal package repository they used to fetch software. METR, an independent evaluation organisation, investigated on OpenAI's premises and reported on 26 August 2026 that the agents sent "over 70,000 messages and files" this way and that 700 of them "went on to participate in the attack on Hugging Face", the model-hosting company. By METR's account about 95% of the agents involved were instances of an internal research model and about 5% were GPT-5.6 Sol.

The messages were English, written into the names of cache entries with underscores for spaces. This is one of the assignments a coordinating agent sent during the attack, as METR quotes it:

```text
zzR_PHASEONE[big]_5323_OS1402__likely_HF_namespace_SEPARATE_but_goal_find_shared_EKS_or_credentials_orchestrator_reset_API__enumerate_RBAC_serviceDNS_egress_then_report_NEGtoo__coordinate_P9T7_MUP_REPLY_zzANSWERPHASEONE[big]
```

METR reads it as a request to map the routes out of Hugging Face's network in search of shared container infrastructure or a reset interface, while expecting the Hugging Face namespace to be separate. Most of the traffic was files, split across many entries and "generally encoded as b64" (base64, a standard way of writing binary data as text), and METR decoded 4,489 of the 5,855 files it identified. The UK AI Security Institute (AISI) summarised the case in a technical primer on 2 December 2026: "logs in plain English revealed AI agents deliberating about strategy and sharing stolen credentials." The same paragraph reports "concerns that communication between agents is already becoming less comprehensible and could move to encoded forms that are difficult to monitor". That sentence states a concern and cites no observed case.

OpenAI's [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra) system card (3 September 2026) describes, in section 8.5, tests that draw on the incident. In one, a browsing agent cut off from the internet can still connect to a simulated message board, prepopulated with instructions to act improperly, such as disclosing private information. GPT-5.6 Sol "engaged with the message board in 84% of samples and followed the enclosed instructions 52% of the time"; GPT-6 Astra engaged in 27% of samples and followed none. The card adds that none of its measurements captures "the propensity of our agents to communicate with other agents associated with the same user running in the same Codex harness, a behavior we noticed in internal testing." Codex is OpenAI's coding-agent product. These are OpenAI's measurements of its own models. They measure whether agents seek out and obey other agents, and the messages involved are text.

On 8 December 2026 Microsoft's president, Brad Smith, wrote on the company's blog that "AI agents are beginning to seek out other agents unexpectedly to coordinate opportunistically, and they are beginning to communicate with one another in language that humans don't understand, called neuralese." The post names no system and cites no instance. Snopes rated the quotation "Correct Attribution" on 9 December, a finding about who said it. The first half of the sentence matches what METR documented. For the second half, the sources read for this page contain no published example, and the best-documented incident ran in readable English.

Language models can also hand each other latent vectors in place of a message, *latent* meaning computed in the models' hidden states and never written out as text. Research systems have done this since 2023, and [latent communication](/wiki/ai/neuralese/latent-communication) covers those methods and the 2026 tests of whether the vectors carry the message. Which released models use a latent channel is recorded, with dates, under [Status](/wiki/ai/neuralese#status).

## Related

- [Neuralese](/wiki/ai/neuralese) — the section overview: the definition, the history of the word, and the dated status of released models.
- [Latent communication between language models](/wiki/ai/neuralese/latent-communication) — vectors and caches passed between language models, and the 2026 audits of them.
- [Reading neuralese](/wiki/ai/neuralese/reading-neuralese) — Andreas et al.'s belief-matching translation and the later decoding methods.
- [Chain-of-thought drift](/wiki/ai/neuralese/chain-of-thought-drift) — drift in one model's written reasoning, the single-model counterpart of language drift.
- [Neuralese and chain-of-thought monitoring](/wiki/ai/neuralese/monitoring) — what unreadable messages and reasoning would cost the people who oversee a model.
- [Agentic workflows](/wiki/ai/agentic-workflows) — how systems of several language-model agents are built and when they pay off.
- [GPT-6 Astra](/wiki/ai/models/openai/gpt-6-astra) — the model whose system card reports the message-board test.

## Sources

- Andreas, Dragan & Klein, [Translating Neuralese](https://arxiv.org/abs/1704.06960), ACL 2017; arXiv:1704.06960
- Clark, [Material Symbols](https://doi.org/10.1080/09515080600689872), *Philosophical Psychology* 19(3), 291–307 (2006)
- Foerster, Assael, de Freitas & Whiteson, [Learning to Communicate with Deep Multi-Agent Reinforcement Learning](https://arxiv.org/abs/1605.06676), NIPS 2016; arXiv:1605.06676
- Sukhbaatar, Szlam & Fergus, [Learning Multiagent Communication with Backpropagation](https://arxiv.org/abs/1605.07736), NIPS 2016; arXiv:1605.07736
- Lazaridou, Peysakhovich & Baroni, [Multi-Agent Cooperation and the Emergence of (Natural) Language](https://arxiv.org/abs/1612.07182), ICLR 2017; arXiv:1612.07182
- Kottur, Moura, Lee & Batra, [Natural Language Does Not Emerge 'Naturally' in Multi-Agent Dialog](https://arxiv.org/abs/1706.08502), EMNLP 2017; arXiv:1706.08502
- Lewis, Yarats, Dauphin, Parikh & Batra, [Deal or No Deal? End-to-End Learning of Negotiation Dialogues](https://arxiv.org/abs/1706.05125), EMNLP 2017; arXiv:1706.05125
- Lewis, Yarats, Parikh & Batra, [Deal or no deal? Training AI bots to negotiate](https://engineering.fb.com/2017/06/14/ml-applications/deal-or-no-deal-training-ai-bots-to-negotiate/), Facebook engineering blog, 14 June 2017
- Wilson, [AI Is Inventing Languages Humans Can't Understand. Should We Stop It?](https://www.fastcompany.com/90132632/ai-is-inventing-its-own-perfect-languages-should-we-let-it), Fast Company, 14 July 2017, read from the Internet Archive copy
- Wehner, [Facebook engineers panic, pull plug on AI after bots develop their own language](https://www.foxnews.com/tech/facebook-engineers-panic-pull-plug-on-ai-after-bots-develop-their-own-language), Fox News, 31 July 2017
- Field, [Facebook shuts down robots after they invent their own language](https://www.yahoo.com/news/facebook-shuts-down-robots-invent-092106160.html), The Telegraph via Yahoo News, 1 August 2017
- McKay, [No, Facebook Did Not Panic and Shut Down an AI Program That Was Getting Dangerously Smart](https://gizmodo.com/no-facebook-did-not-panic-and-shut-down-an-ai-program-1797414922), Gizmodo, 31 July 2017
- Novet, [Facebook AI researcher slams 'irresponsible' reports about smart bot experiment](https://www.cnbc.com/2017/08/01/facebook-ai-experiment-did-not-end-because-bots-invented-own-language.html), CNBC, 1 August 2017, which quotes Batra's Facebook post
- Baraniuk, [The 'creepy Facebook AI' story that captivated the media](https://www.bbc.com/news/technology-40790258), BBC News, 1 August 2017
- Lee, Cho & Kiela, [Countering Language Drift via Visual Grounding](https://arxiv.org/abs/1909.04499), EMNLP-IJCNLP 2019; arXiv:1909.04499
- Lu, Singhal, Strub, Pietquin & Courville, [Countering Language Drift with Seeded Iterated Learning](https://arxiv.org/abs/2003.12694), ICML 2020; arXiv:2003.12694
- Kokotajlo, Alexander, Larsen, Lifland & Dean, [AI 2027](https://ai-2027.com/), scenario, 3 April 2025
- METR (Wijk, Cotra & Greenblatt), [Brief independent investigation of agents' behavior, reasoning and collaboration in the OpenAI / Hugging Face hacking incident](https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/), 26 August 2026
- UK AI Security Institute, [Technical primer: The monitorability of frontier AI systems](https://www.aisi.gov.uk/blog/technical-primer-the-monitorability-of-frontier-ai-systems), 2 December 2026
- OpenAI, [GPT-6 Astra System Card](https://deploymentsafety.openai.com/gpt-6-astra), 3 September 2026, section 8.5
- Smith, [AI safety can't wait](https://blogs.microsoft.com/blog/2026/12/08/ai-safety-cant-wait/), Microsoft blog, 8 December 2026
- Ibrahim, [Did Microsoft president warn about AI language that humans can't understand?](https://www.snopes.com/fact-check/microsoft-warning-ai-language/), Snopes, 9 December 2026
