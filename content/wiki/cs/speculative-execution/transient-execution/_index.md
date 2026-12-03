---
title: "Transient Execution Attacks"
weight: 40
bookCollapseSection: true
---

A transient execution attack reads data through instructions that a processor executes and then discards. Processors run instructions before it is settled that the program needs them, which is [speculative execution](/wiki/cs/speculative-execution): at a branch they follow a predicted direction before the condition is computed, and they run on past a load whose permission check has not completed. When the prediction proves wrong or the check fails, the processor flushes those instructions, and none of their results reaches a register or memory. An instruction that executes but never retires, meaning its result never becomes visible to the program, is a transient instruction. It can still read data that correct execution would never touch, and use that data to choose which memory is fetched into the cache. The flush leaves the cache as it is, so the attacker recovers the data by timing memory accesses.

An attack therefore pairs transient execution with a channel, most often the cache: transient instructions send, and the attacker's code receives by timing loads. [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) and [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown), made public in January 2018, were the first attacks of this kind and name the two families of the class. When Spectre steers a victim's own code, the senders are the victim's instructions, which puts the channel between a [side channel](/wiki/cs/cache-side-channels#side-channel-or-covert-channel), where the sender is a victim going about its work, and a covert channel, where the attacker runs both ends. When the attacker's code runs sandboxed in the victim's process, as in the Spectre paper's JavaScript demonstration, and in Meltdown, the senders are the attacker's own, which makes the channel covert outright.

The attacks are filed here, beside the mechanisms they exploit. Handling keys and credentials on a machine is in [Security](/wiki/security), and [trusted execution environments](/wiki/economics/defi/smart-contract/tee), processor enclaves whose memory even the operating system cannot read, have a page of their own. Fault-injection and power attacks, which need no transient execution, are not covered.

## Transient instructions

The term comes from the Spectre paper (Kocher et al.) and the Meltdown paper, released on 3 January 2018 by the same ten authors; the published versions list twelve, adding Jann Horn and Anders Fogh. The Meltdown paper defines a transient instruction as one "executed out of order and leaving measurable side effects"; this wiki uses Intel's definition, "an instruction that is executed but does not retire". Instructions retire in program order, and the academic literature also calls retiring commit.

Transient instructions follow one of three events. One is a misprediction: by [branch prediction](/wiki/cs/speculative-execution/branch-prediction); by [memory disambiguation](/wiki/cs/speculative-execution/memory-disambiguation), which predicts that a load does not depend on an older store whose address is not yet known; or by a [load value predictor](/wiki/cs/speculative-execution/memory-disambiguation#predicting-the-value), which guesses the value a load will return. Another is a fault. An [out-of-order](/wiki/cs/speculative-execution/out-of-order-execution) processor, which runs instructions as their inputs become ready rather than in program order, raises a fault only when the faulting instruction reaches retirement, so the instructions behind it run in the meantime. The third is a microcode assist, a slow path, run in microcode (the processor's updatable internal firmware), that a load can need in an unusual case and that flushes the pipeline as a fault does. Attacks that start from a misprediction are called Spectre-type, and those that start from a fault or an assist, Meltdown-type.

## Architectural and microarchitectural state

The instruction set architecture (ISA) is the interface between hardware and software: it defines the instructions, the registers and the execution model. The state it defines, the contents of registers and memory, is the architectural state, and a program observes it by executing instructions.

Everything else is microarchitectural state: the caches, the translation lookaside buffer that caches recent virtual-to-physical address translations, the branch predictors' tables, and the buffers that carry data into and out of the cache, such as the store buffer and the fill buffers. The instruction set defines none of it, and these elements "can not be observed directly, only indirectly" (Canella et al., in their 2019 systematic evaluation). The usual indirect route is time: a load served from the cache completes faster than one that goes to main memory.

A flush restores the architectural state, but the cache keeps what the transient instructions loaded, and removing the loaded line again would not erase the trace: loading it evicted another line, which an attacker [watching that cache set](/wiki/cs/cache-side-channels#primeprobe) detects.

Research designs go further. InvisiSpec (MICRO 2018) keeps speculative loads out of the cache until they are safe; CleanupSpec (MICRO 2019) undoes the fill and makes the eviction uninformative; speculative taint tracking (MICRO 2019) delays any instruction that could leak speculatively loaded data. Simulated on the CPU2006 benchmarks of the Standard Performance Evaluation Corporation, they cost 5 to 18 percent over an unprotected processor, depending on the design and on whether it protects only loads behind unresolved branches or every speculative load. Later papers found leaks in all three, and the caches of current processors still keep what wrong-path loads bring in (ElAtali and Asokan, 2025). Kocher et al. conclude that sound solutions need fixes to processor designs and an instruction set that states "what computation state CPU implementations are (and are not) permitted to leak."

## Anatomy of an attack

The pages in this section use three terms for what an attack handles: the secret, the data the attacker wants; the probe array, an array whose cache state will encode the secret; and the gadget, a piece of victim code that the attacker steers speculation into. Canella et al. describe every transient execution attack as five phases:

1. **Prepare.** The attacker evicts the probe array from the cache and, for a Spectre-type attack, trains the predictor.
2. **Trigger.** An instruction executes whose successors will be flushed, such as a mispredicted branch, a load mispredicted as independent of an older store, or a load that faults or needs a microcode assist.
3. **Encode.** Before the trigger completes, transient instructions read the secret and load from the slot of the probe array that it selects, which brings a line of that slot into the cache.
4. **Flush.** The trigger resolves: the prediction is checked, the faulting load reaches retirement, or the assisted load is re-issued as a microcode routine. The processor flushes the transient instructions and restores the registers. The line stays cached.
5. **Decode.** The attacker [times a load from every slot](/wiki/cs/cache-side-channels#reading-a-byte-back) of the probe array. The fast one was cached, and its index is the secret.

In the [bounds-check example](/wiki/cs/speculative-execution/transient-execution/spectre#variant-1-bounds-check-bypass) on the Spectre page, the trigger is the check `x < array1_size` mispredicted for an out-of-bounds `x`, the secret is the byte at `array1[x]`, and the probe array is `array2`, indexed in steps of 4,096 bytes, a page, so that each of the 256 values of a byte selects its own slot.

## Spectre-type and Meltdown-type

Canella et al. classify attacks by the cause of the transient execution, phases 1 and 2, and set the channel aside: Spectre-type attacks "exploit transient execution following control or data flow misprediction", Meltdown-type attacks "exploit transient execution following a faulting instruction", and the authors of ZombieLoad, a 2019 attack, added microcode assists to the second family.

The family decides what the transient instructions can reach. Spectre-type transient instructions "can only compute on data which the application is also allowed to access architecturally", so the attacker has to steer the victim's own code past its checks. Meltdown-type ones receive data that the faulting or assisted load was not entitled to, such as kernel memory, and in Meltdown itself the attacker's own code performs every phase. [Load Value Injection](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#load-value-injection) reverses the direction: the victim's faulting or assisted load transiently receives the attacker's data, and the victim's own code computes on it.

Canella et al. write that mitigating Spectre "requires careful hardware-software co-design", whereas "merely replacing the data of a faulting instruction with a dummy value suffices to block Meltdown-type leakage in silicon". AMD says no AMD processor "has been designed with" the behaviour Meltdown needs, and [Intel processors](/wiki/cs/speculative-execution/transient-execution/meltdown#which-processors-were-affected) that report `RDCL_NO`, the capability bit with which a processor declares it is not susceptible to rogue data cache load, that is, Meltdown, pass the instructions that depend on a faulting load a zero instead of its data. That stops Meltdown itself, not every Meltdown-type leak: on such Intel processors, the Core i9-9900K among them, a load that faults or needs an assist can still pass on stale data from the store buffer or fill buffers instead of the zero, which the [Microarchitectural Data Sampling](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#microarchitectural-data-sampling) attacks of 2019 read; Canella et al. ran a Meltdown-type attack through the x86 `bound` instruction on an AMD Ryzen Threadripper; and a variant of Load Value Injection injects the zero that Intel's fix passes on.

Canella et al. name each variant after the predictor or the check it exploits:

| Systematic name | Earlier names | The transient execution follows |
|---|---|---|
| Spectre-PHT | variant 1, bounds check bypass | a conditional branch mispredicted by the [pattern history table (PHT)](/wiki/cs/speculative-execution/branch-prediction#branch-history), the conditional-branch predictor |
| Spectre-BTB | variant 2, [branch target injection](/wiki/cs/speculative-execution/transient-execution/spectre#variant-2-branch-target-injection) | an indirect branch, whose target comes from a register or memory, mispredicted by the [branch target buffer (BTB)](/wiki/cs/speculative-execution/branch-target-prediction#the-branch-target-buffer), the target predictor |
| Spectre-RSB | [ret2spec](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants), SpectreRSB | a return mispredicted by the [return stack buffer (RSB)](/wiki/cs/speculative-execution/branch-target-prediction#returns), the return-address predictor |
| Spectre-STL | variant 4, [Speculative Store Bypass](/wiki/cs/speculative-execution/memory-disambiguation#speculative-store-bypass) | a load run ahead of an older store to the same address (STL: store-to-load) |
| Meltdown-US | variant 3, rogue data cache load | a load from a memory page that the page table, the operating system's record of each page's mapping and permissions, marks supervisor-only: the kernel's |
| Meltdown-P | [Foreshadow](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#foreshadow-and-l1-terminal-fault), L1 Terminal Fault | a load through a page-table entry marked not present |

## Timeline

Jann Horn of Google Project Zero reported variants 1 and 2 to Intel, AMD and Arm on 1 June 2017, and variant 3 later. Other researchers, among them authors of both papers, reported them too. Project Zero published on 3 January 2018; the first three issues are CVE-2017-5753, CVE-2017-5715 and CVE-2017-5754 (variants 1 to 3). The table adds a selection of later disclosures:

| Year | Attack | What it leaked |
|---|---|---|
| 2018 | [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) variants 1 and 2 | a victim process's memory, through its own mispredicted branches |
| 2018 | [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) | kernel memory, from user space |
| 2018 | [Speculative Store Bypass](/wiki/cs/speculative-execution/memory-disambiguation#speculative-store-bypass) | stale data, through a load run ahead of an older store |
| 2018 | [Foreshadow, or L1 Terminal Fault](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#foreshadow-and-l1-terminal-fault) | the memory of Software Guard Extensions (SGX) enclaves, including the keys of Intel's own enclaves; generalized, the L1 data cache across kernel and hypervisor boundaries |
| 2019 | [Microarchitectural Data Sampling](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#microarchitectural-data-sampling): Rogue In-Flight Data Load (RIDL), Fallout, ZombieLoad | data passing through the fill buffers, store buffer and load ports, across processes, the kernel, virtual machines and SGX |
| 2020 | [Load Value Injection](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#load-value-injection) | SGX enclave secrets, by injecting attacker data into the victim's transient execution |
| 2022 | [Branch History Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on Intel processors whose hardware isolates branch targets between user and kernel mode |
| 2022 | [Retbleed](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on Intel and AMD systems protected by [retpoline](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered), which turns indirect branches into returns, through returns that under some conditions are predicted like indirect branches |
| 2023 | [Downfall](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#downfall) | data across user-kernel, process, virtual machine and SGX enclave boundaries, through the gather instruction, which collects scattered values from memory into one vector register |
| 2023 | [Inception](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on AMD Zen 4, despite all deployed defences against transient control-flow hijacks |
| 2025 | [FLOP](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) (False Load Output Predictions) | data from other web pages on an Apple M3, through a mistrained load value predictor: in Safari from other sites, and in Chrome, which keeps each site in a process of its own, from pages under the attacker's own site |
| 2025 | [Branch Privilege Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on six generations of Intel processors, through predictions injected from user mode with kernel privilege |
| 2026 | [TONTOU](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) (time-of-neutralization to time-of-use) | kernel memory on AMD Zen 2, by retraining the predictor after a defence clears it and before the kernel uses it |

Each paper from RIDL onward reports its attack working against the defences of its day.

## Why defences are layered

Preventing speculative execution would stop Spectre but "would cause a significant degradation in the performance of the processor", and Kocher et al. found no processor of the time that let software switch it off. Each Spectre countermeasure instead "addresses one or more of the features that the attack relies upon", in their words. The features sit in different layers of a machine, and so do the defences:

- [processors](/wiki/cs/speculative-execution/transient-execution/mitigations#fixed-in-silicon) that no longer pass a faulting load's data on, which stops Meltdown itself;
- [microcode updates](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered) that added controls over indirect-branch prediction;
- [operating systems](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach) that stopped mapping most of the kernel into user processes, each in its own variant of the KAISER design, such as Linux's kernel page-table isolation (KPTI);
- [compilers](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered) that turn indirect calls and jumps into retpolines;
- [browsers](/wiki/cs/speculative-execution/transient-execution/mitigations#weaken-the-timing-channel), which all coarsened their timers, and Chrome, which by May 2018 ran each site in [a process of its own](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach) on "as many platforms as possible"; its V8 team wrote in 2019 that software mitigations help but "are not efficient or comprehensive".

[Spectre and Meltdown mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations) takes them one at a time, with what each costs.

## Trusted execution environments

SGX, one of Intel's trusted execution environments, encrypts enclave memory outside the processor, but "enclave secrets always reside as plaintext inside the caches", the Foreshadow authors note. Foreshadow read them there, extracting "full cryptographic keys from Intel's vetted architectural enclaves" and using them to forge attestation responses, the signed statements that vouch for an enclave's code and hardware. Designs that rest on SGX attestation, such as [proof of elapsed time](/wiki/economics/defi/sybil-resistance/proof-of-elapsed-time#why-it-did-not-last) and the confidential smart contracts of [Sapphire](/wiki/economics/defi/chains/sapphire), inherit the exposure.

## Reading order

[Cache Side Channels](/wiki/cs/cache-side-channels), a page under Computer Science because the channel is older than these attacks, is the place to start: the attack pages use it to read the secret back, and it explains why a cached load is faster, how Flush+Reload and Prime+Probe measure that, how an attack reads a byte back from the probe array, and what timers it needs. In this subsection, [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) works through the bounds-check gadget, branch target injection and the later variants that mistrain other predictors. [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) covers the first fault-based attack: why the kernel was mapped into every process, and the attack step by step. [Meltdown-Type Attacks](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks) covers its relatives Foreshadow, Microarchitectural Data Sampling, Load Value Injection and Downfall. [Spectre and Meltdown mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations) groups the defences by what they act on and what each costs, and [Checking Spectre and Meltdown Mitigations](/wiki/cs/speculative-execution/transient-execution/checking-mitigations) closes the section with how to check a Linux or Windows machine and what `mitigations=off` gives up.

## Sources

- Kocher, P., Horn, J., Fogh, A., Genkin, D., Gruss, D., Haas, W., Hamburg, M., Lipp, M., Mangard, S., Prescher, T., Schwarz, M. and Yarom, Y., "Spectre Attacks: Exploiting Speculative Execution", IEEE Symposium on Security and Privacy, 2019 ([PDF](https://spectreattack.com/spectre.pdf))
- Lipp, M. et al. (the same twelve authors), "Meltdown: Reading Kernel Memory from User Space", 27th USENIX Security Symposium, 2018 ([PDF](https://www.usenix.org/system/files/conference/usenixsecurity18/sec18-lipp.pdf))
- The first releases of both papers, with ten authors: arXiv [1801.01203v1](https://arxiv.org/abs/1801.01203v1) (Spectre) and [1801.01207v1](https://arxiv.org/abs/1801.01207v1) (Meltdown), 3 January 2018
- Horn, J., "Reading privileged memory with a side-channel", Google Project Zero, 3 January 2018 ([post](https://googleprojectzero.blogspot.com/2018/01/reading-privileged-memory-with-side.html))
- CVE Program, records [CVE-2017-5753](https://www.cve.org/CVERecord?id=CVE-2017-5753), [CVE-2017-5715](https://www.cve.org/CVERecord?id=CVE-2017-5715), [CVE-2017-5754](https://www.cve.org/CVERecord?id=CVE-2017-5754) and [CVE-2018-3639](https://www.cve.org/CVERecord?id=CVE-2018-3639)
- Canella, C., Van Bulck, J., Schwarz, M., Lipp, M., von Berg, B., Ortner, P., Piessens, F., Evtyushkin, D. and Gruss, D., "A Systematic Evaluation of Transient Execution Attacks and Defenses", 28th USENIX Security Symposium, 2019 ([paper](https://www.usenix.org/conference/usenixsecurity19/presentation/canella))
- Intel, "Refined Speculative Execution Terminology", updated 11 March 2022 ([article](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/best-practices/refined-speculative-execution-terminology.html))
- Intel, software security guidance, the table of `IA32_ARCH_CAPABILITIES` bits, whose bit 0 is `RDCL_NO` ([article](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/cpuid-enumeration-and-architectural-msrs.html))
- AMD, "Software Techniques for Managing Speculation on AMD Processors", white paper revision 3.8.22, 2022 ([PDF](https://www.amd.com/content/dam/amd/en/documents/resources/software-techniques-for-managing-speculation.pdf))
- Xiong, W. and Szefer, J., "Survey of Transient Execution Attacks", arXiv:2005.13435, 2020, published as "Survey of Transient Execution Attacks and Their Mitigations" in ACM Computing Surveys 54(3), 2021 ([arXiv](https://arxiv.org/abs/2005.13435))
- Van Bulck, J. et al., "Foreshadow: Extracting the Keys to the Intel SGX Kingdom with Transient Out-of-Order Execution", 27th USENIX Security Symposium, 2018 ([PDF](https://www.usenix.org/system/files/conference/usenixsecurity18/sec18-van_bulck.pdf))
- Koruyeh, E. M., Khasawneh, K. N., Song, C. and Abu-Ghazaleh, N., "Spectre Returns! Speculation Attacks using the Return Stack Buffer", 12th USENIX Workshop on Offensive Technologies (WOOT), 2018 ([paper](https://www.usenix.org/conference/woot18/presentation/koruyeh))
- van Schaik, S. et al., "RIDL: Rogue In-Flight Data Load", IEEE Symposium on Security and Privacy, 2019 ([PDF](https://mdsattacks.com/files/ridl.pdf))
- Canella, C. et al., "Fallout: Leaking Data on Meltdown-resistant CPUs", ACM CCS, 2019 ([PDF](https://mdsattacks.com/files/fallout.pdf))
- Schwarz, M. et al., "ZombieLoad: Cross-Privilege-Boundary Data Sampling", ACM CCS, 2019 ([PDF](https://zombieloadattack.com/zombieload.pdf))
- Van Bulck, J. et al., "LVI: Hijacking Transient Execution through Microarchitectural Load Value Injection", IEEE Symposium on Security and Privacy, 2020 ([PDF](https://lviattack.eu/lvi.pdf))
- Barberis, E., Frigo, P., Muench, M., Bos, H. and Giuffrida, C., "Branch History Injection: On the Effectiveness of Hardware Mitigations Against Cross-Privilege Spectre-v2 Attacks", 31st USENIX Security Symposium, 2022 ([PDF](https://www.usenix.org/system/files/sec22-barberis.pdf))
- Wikner, J. and Razavi, K., "Retbleed: Arbitrary Speculative Code Execution with Return Instructions", 31st USENIX Security Symposium, 2022 ([PDF](https://comsec.ethz.ch/wp-content/files/retbleed_sec22.pdf))
- Moghimi, D., "Downfall: Exploiting Speculative Data Gathering", 32nd USENIX Security Symposium, 2023 ([PDF](https://www.usenix.org/system/files/usenixsecurity23-moghimi.pdf))
- Trujillo, D., Wikner, J. and Razavi, K., "Inception: Exposing New Attack Surfaces with Training in Transient Execution", 32nd USENIX Security Symposium, 2023 ([PDF](https://www.usenix.org/system/files/usenixsecurity23-trujillo.pdf))
- Kim, J., Chuang, J., Genkin, D. and Yarom, Y., "FLOP: Breaking the Apple M3 CPU via False Load Output Predictions", 34th USENIX Security Symposium, 2025 ([PDF](https://predictors.fail/files/FLOP.pdf))
- Rüegge, S., Wikner, J. and Razavi, K., "Branch Privilege Injection: Compromising Spectre v2 Hardware Mitigations by Exploiting Branch Predictor Race Conditions", 34th USENIX Security Symposium, 2025 ([PDF](https://comsec-files.ethz.ch/papers/bprc_sec25.pdf))
- Trujillo, D. and Yan, M., "TONTOU: On the Exploitability of Time-of-Neutralization to Time-of-Use Windows", 35th USENIX Security Symposium, 2026 ([PDF](https://people.csail.mit.edu/mengjia/data/2026.USENIX.TONTOU.pdf))
- Yan, M., Choi, J., Skarlatos, D., Morrison, A., Fletcher, C. W. and Torrellas, J., "InvisiSpec: Making Speculative Execution Invisible in the Cache Hierarchy", 51st IEEE/ACM International Symposium on Microarchitecture (MICRO), 2018; the cost figures are from the authors' corrected version ([PDF](https://iacoma.cs.uiuc.edu/iacoma-papers/corrected_micro18.pdf))
- Saileshwar, G. and Qureshi, M. K., "CleanupSpec: An 'Undo' Approach to Safe Speculation", 52nd IEEE/ACM International Symposium on Microarchitecture (MICRO), 2019 ([PDF](https://fast.cc.gatech.edu/papers/MICRO_2019_3.pdf))
- Yu, J., Yan, M., Khyzha, A., Morrison, A., Torrellas, J. and Fletcher, C. W., "Speculative Taint Tracking (STT): A Comprehensive Protection for Speculatively Accessed Data", 52nd IEEE/ACM International Symposium on Microarchitecture (MICRO), 2019 ([PDF](https://iacoma.cs.uiuc.edu/iacoma-papers/micro19_2.pdf))
- Fu, B. et al., "AMuLeT: Automated Design-Time Testing of Secure Speculation Countermeasures", ASPLOS 2025 ([arXiv](https://arxiv.org/abs/2503.00145)), whose introduction lists the later attacks on all three designs
- ElAtali, H. and Asokan, N., "CacheSquash: Making caches speculation-aware", arXiv:2406.12110, version 2, 8 May 2025 ([arXiv](https://arxiv.org/abs/2406.12110))
- The Linux kernel documentation, "Spectre Side Channels" ([page](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html)) and "Page Table Isolation (PTI)" ([page](https://docs.kernel.org/arch/x86/pti.html))
- Titzer, B. L. and Sevcik, J., "A year with Spectre: a V8 perspective", V8 blog, 23 April 2019 ([post](https://v8.dev/blog/spectre))
- Oasis Protocol Foundation, "Set up Trusted Execution Environment (TEE)", Oasis documentation, on the Intel SGX requirement of its ParaTimes, Sapphire among them ([page](https://docs.oasis.io/node/run-your-node/prerequisites/set-up-tee))

## Wiki Pages

{{< section >}}
