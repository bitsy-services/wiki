---
title: "Computer Science"
weight: 20
bookCollapseSection: true
---

The durable ideas underneath the rest of the wiki -- the ones that keep resurfacing in different clothes. Not a survey: each page exists because the concept turned out to matter somewhere concrete, and the theory is easier to write down once than to re-derive every time it comes up.

Cryptographic *theory* lives here; the operational business of handling keys and secrets on a real machine is in [Security](/wiki/security). Agreement among machines that do not trust one another is distributed-systems theory as much as anything on this page, but it is filed under DeFi, beside the ledgers that run it: [Consensus](/wiki/economics/defi/consensus) for the protocols, and [Sybil resistance](/wiki/economics/defi/sybil-resistance) for proof of work and its relatives.

## Structure and representation

[Directed acyclic graphs](/wiki/cs/dag) get a section of their own: acyclicity is a single constraint that buys topological ordering, memoisation, and incremental rebuilds, which is why build systems, schedulers, version control, and distributed ledgers all converge on the same shape.

[Entity addressing](/wiki/cs/entity-addressing) names a tension that runs through databases, domain modelling, language design, and web architecture: are entities rows inside a container, or first-class objects with their own identity? The mismatch between layers that answered differently is what object-relational mapping (ORM) impedance and REST-over-RPC adapters are made of.

[Citation order](/wiki/cs/citation-order) is the sequence in which the facets of a compound subject are written when they have to share one string -- `software/microsoft` or `microsoft/software` -- and a tree forces one on every path it holds. The section covers why the choice is forced, what it costs, the rules proposed for making it, [why the two orders are not symmetric](/wiki/cs/citation-order/logic-of-division), and [the mechanisms that give a reader the other facet](/wiki/cs/citation-order/escapes-from-the-tree).

[IPFS](/wiki/cs/ipfs) is what content addressing looks like when it is the whole design: name data by the hash of its contents rather than by where it sits, and a [Merkle DAG](/wiki/cs/dag) follows necessarily. It sits here rather than under DeFi because the durable idea is the addressing scheme, not the storage market built on it -- though most of the pages that link here are on the DeFi side, and [Arweave](/wiki/economics/defi/chains/arweave) is its natural sibling. The section covers the addressing scheme itself ([CIDs](/wiki/cs/ipfs/cid), [UnixFS](/wiki/cs/ipfs/unixfs), [routing](/wiki/cs/ipfs/content-routing)) and then the retention layer that had to be bolted on top of it, because a hash names bytes without obliging anyone to keep them: [pinning](/wiki/cs/ipfs/pinning) and the [services](/wiki/cs/ipfs/pinning/pinning-services) that sell it.

[Erasure coding](/wiki/cs/erasure-coding) is computed redundancy: data is cut into *k* pieces, *m* more are calculated from them, and any *k* of the total rebuild the original. It follows IPFS because it answers the question content addressing leaves open, how to keep bytes retrievable when the machines holding them fail. Ethereum's [PeerDAS](/wiki/economics/defi/chains/ethereum/blobs#peerdas) uses the same codes so that a node can sample a block's data without downloading all of it.

[Stylometry](/wiki/cs/stylometry) attributes a text to an author by counting the words nobody chooses on purpose. Mosteller and Wallace settled the disputed Federalist Papers on function-word rates in 1963, and the same measurements are what a language model's [pastiche](/wiki/ai/pastiche) fails to reproduce sixty years later.

[Homoiconicity](/wiki/cs/homoiconicity) is the property of a language whose programs are written in its own data structures -- code and data sharing one form, so the language can rewrite itself with ordinary tools.

## Cryptography

[Zero-knowledge proofs](/wiki/cs/zero-knowledge-proofs) let a prover convince a verifier that a statement is true while revealing nothing else. This is the theory behind [Groth16](/wiki/economics/defi/development/groth16) and, more broadly, behind the ZK-rollups that most [Ethereum](/wiki/economics/defi/chains/ethereum) scaling now runs through.

## Canonicalization

Two pages on one class of bug. A [canonicalization attack](/wiki/cs/canonicalization-attack) exploits two components disagreeing about what an input *means* -- one normalises, the other doesn't, or they normalise differently, and an attacker crafts something that reads as safe to the checker and dangerous to the executor. [Canonicalization attacks on signed XML](/wiki/cs/canonicalization-attacks-on-signed-xml) is the worked case, and the reason so many SAML (Security Assertion Markup Language) implementations have been broken the same way: the signature covers what the canonicaliser saw, and the application acts on what the parser produced.

## Processors

A [cache side channel](/wiki/cs/cache-side-channels) times memory loads to learn which memory another program touched. It is older than the speculative execution attacks and needs no speculation: in 2005 it already recovered keys from software implementing the Advanced Encryption Standard (AES). The attacks in the next paragraph read their secrets out through it.

[Speculative execution](/wiki/cs/speculative-execution) is a processor running instructions before it has computed whether they are needed -- most often past a branch whose condition has not been computed yet -- and discarding the results if the prediction it followed was wrong. The section covers the machinery that makes this work: [branch prediction](/wiki/cs/speculative-execution/branch-prediction) supplies the guess, [out-of-order execution](/wiki/cs/speculative-execution/out-of-order-execution) holds results back until the guess is confirmed, and [memory disambiguation](/wiki/cs/speculative-execution/memory-disambiguation) lets a load run before older stores whose addresses are not yet known. Discarded work still leaves traces in the cache, and [transient execution attacks](/wiki/cs/speculative-execution/transient-execution), [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) and [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) among them, read secrets out of those traces. The attacks are filed beside the mechanism they exploit rather than under [Security](/wiki/security), whose subject is handling keys and credentials on a developer machine. The same pattern of guessing ahead and checking afterwards is what [speculative decoding](/wiki/ai/llm/speculative-decoding) does for language models, and its authors describe it as a generalization of speculative execution.

A GPU meets the same wait for memory the other way round. Instead of hiding it within one thread, each of its cores keeps many groups of threads resident and issues instructions from another group while one waits, and Nvidia's GPU cores neither reorder instructions nor predict branches. [How a GPU runs code](/wiki/gpu/execution-model) covers it, in [GPU Programming](/wiki/gpu), beside the code written against it.

## Wiki Pages

{{< section >}}
