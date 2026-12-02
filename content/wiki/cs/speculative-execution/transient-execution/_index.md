---
title: "Transient Execution Attacks"
weight: 40
bookCollapseSection: true
---

A transient execution attack reads data through instructions that a processor executes and then discards. Processors run instructions before it is settled that the program needs them: at a branch they follow a predicted direction before the condition is computed, which is [speculative execution](/wiki/cs/speculative-execution), and they run on past a load whose permission check has not completed. When the prediction proves wrong or the check fails, the processor flushes those instructions, and none of their results reaches a register or memory. An instruction that executes but never retires, meaning its result never becomes visible to the program, is a transient instruction. It can still read data that correct execution would never touch, and use that data to choose which memory is fetched into the cache. The flush leaves the cache as it is, so the attacker recovers the data by timing memory accesses.

An attack therefore pairs transient execution with a [covert channel](/wiki/cs/speculative-execution/transient-execution/cache-side-channels#side-channel-or-covert-channel), a channel whose sending and receiving ends the attacker both controls, most often in the memory system, such as the caches. [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) and [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown), made public in January 2018, were the first attacks of this kind, and the two families of the class are named after them.

## Transient instructions

The term comes from the Spectre and Meltdown papers, which share their twelve authors. Kocher et al. call the instructions transient "as the effects of these instructions on the nominal CPU state are eventually reverted"; Lipp et al. define a transient instruction as one "executed out of order and leaving measurable side effects"; Intel's terminology defines it as "an instruction that is executed but does not retire". An instruction retires when its result becomes architecturally visible, that is, visible to the program, and instructions retire in program order; the academic literature also says commit.

Transient instructions come after one of two events. One is a misprediction, either by [branch prediction](/wiki/cs/speculative-execution/branch-prediction) or by [memory disambiguation](/wiki/cs/speculative-execution/memory-disambiguation), which predicts that a load does not depend on an earlier store. The other is a fault. An [out-of-order](/wiki/cs/speculative-execution/out-of-order-execution) processor, which starts an instruction as soon as its inputs are ready even if earlier ones have not finished, raises a fault only when the faulting instruction reaches retirement, so the instructions behind it run in the meantime. Since "virtually any instruction can raise a fault" (Canella et al.), transient instructions occur even where nothing is predicted.

## Architectural and microarchitectural state

The instruction set architecture (ISA) is the interface between hardware and software: it defines the instructions, the registers and the execution model. The state it defines, the contents of registers and memory, is the architectural state, and a program observes it by executing instructions. Retiring instructions in program order keeps this state "consistent with the intended program behavior", as the authors of [Foreshadow](/wiki/cs/speculative-execution/transient-execution/meltdown#foreshadow-and-l1-terminal-fault), a 2018 attack, put it. A flushed instruction leaves nothing there.

Everything else is microarchitectural state: the caches, the translation lookaside buffer that caches recent virtual-to-physical address translations, the branch predictors' tables, and the buffers that carry data into and out of the cache. The instruction set defines none of it, and these elements "can not be observed directly, only indirectly" (Canella et al.). The usual indirect route is time: a load served from the cache completes faster than one that goes to main memory.

A flush restores the architectural state, but the cache keeps what the transient instructions loaded. When out-of-order work is discarded, Lipp et al. write, "the register and memory contents are never committed. Nevertheless, the cached memory contents are kept in the cache." Kocher et al. conclude that sound solutions need fixes to processor designs and an instruction set that states "what computation state CPU implementations are (and are not) permitted to leak."

## Anatomy of an attack

The pages in this section name three parts of an attack: the secret, the data the attacker wants; the probe array, an array whose cache state will encode the secret; and the gadget, a piece of victim code that the attacker steers speculation into. Canella et al. describe every transient execution attack as five phases:

1. **Prepare.** The attacker flushes the probe array from the cache and, for a Spectre-type attack, trains the predictor, for example by calling the victim code with valid inputs.
2. **Trigger.** An instruction executes whose successors will be flushed: a mispredicted branch, or a load that faults.
3. **Encode.** Before the trigger completes, transient instructions read the secret and use it as an index into the probe array, loading the one entry it selects into the cache.
4. **Flush.** The trigger resolves, when the branch condition is computed or the faulting load reaches retirement. The processor flushes the transient instructions and restores the registers. The probe array entry stays cached.
5. **Decode.** The attacker times a load from every entry of the probe array. The fast one was cached, and its index is the secret.

In the [bounds-check example](/wiki/cs/speculative-execution/transient-execution/spectre#variant-1-bounds-check-bypass) on the Spectre page, the trigger is the check `x < array1_size` mispredicted for an out-of-bounds `x`, the secret is the byte at `array1[x]`, and the probe array is `array2`, indexed in steps of 4096 bytes so that each of the 256 values of a byte selects its own entry.

## Spectre-type and Meltdown-type

Canella et al. classify attacks by the cause of the transient execution, phases 1 and 2, and set the channel aside. Spectre-type attacks "exploit transient execution following control or data flow misprediction"; Meltdown-type attacks "exploit transient execution following a faulting instruction". The authors of ZombieLoad, a 2019 attack, added loads that need a microcode assist to the Meltdown-type family; a microcode assist is a slow path that flushes the instructions in flight and re-issues a load that met an unusual condition, such as a fault.

The family decides what the transient instructions can reach. Spectre-type transient instructions "can only compute on data which the application is also allowed to access architecturally", so the attacker has to steer the victim's own code past its checks. Meltdown-type ones receive data the program may not read at all, such as kernel memory, and the attacker's own code can perform every phase. Canella et al. call Meltdown "a failure of the CPU to respect hardware-level protection boundaries for transient instructions", and it can be blocked inside the processor, where "merely replacing the data of a faulting instruction with a dummy value suffices": AMD processors do this, as do Intel's from Whiskey Lake onward that report `RDCL_NO`. Mitigating Spectre "requires careful hardware-software co-design".

Canella et al. name each variant after the predictor or the check it exploits:

| Systematic name | Earlier names | The transient execution follows |
|---|---|---|
| Spectre-PHT | variant 1, bounds check bypass | a conditional branch mispredicted by the pattern history table (PHT), the conditional-branch predictor |
| Spectre-BTB | variant 2, branch target injection | an indirect branch, whose target comes from a register or memory, mispredicted by the branch target buffer (BTB), the target predictor |
| Spectre-RSB | ret2spec | a return mispredicted by the return stack buffer (RSB), the return-address predictor |
| Spectre-STL | variant 4, Speculative Store Bypass | a load run ahead of an older store to the same address (STL: store-to-load) |
| Meltdown-US | variant 3, rogue data cache load | a load from a memory page that the page table, the operating system's record of each page's mapping and permissions, marks supervisor-only: the kernel's |
| Meltdown-P | Foreshadow, L1 Terminal Fault | a load through a page-table entry marked not present |

## Timeline

Jann Horn of Google Project Zero first reported the problems to Intel, AMD and Arm on 1 June 2017, and variant 3 in a later report. Researchers at Graz University of Technology, Cyberus Technology and elsewhere reported them too, and several authors of the Spectre paper found it independently. Project Zero published on 3 January 2018; the first three issues are CVE-2017-5753, CVE-2017-5715 and CVE-2017-5754 (variants 1 to 3). The table lists them with a selection of the disclosures that followed:

| Year | Attack | What it leaked |
|---|---|---|
| 2018 | [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) variants 1 and 2 | a victim process's memory, through its own mispredicted branches |
| 2018 | [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) | kernel memory, from user space |
| 2018 | [Speculative Store Bypass](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | stale data, through a load run ahead of an older store |
| 2018 | [Foreshadow, or L1 Terminal Fault](/wiki/cs/speculative-execution/transient-execution/meltdown#foreshadow-and-l1-terminal-fault) | the memory of Software Guard Extensions (SGX) enclaves, which even the operating system may not read, including the keys of Intel's own enclaves; generalized, the L1 data cache across kernel and hypervisor boundaries |
| 2019 | [Microarchitectural Data Sampling](/wiki/cs/speculative-execution/transient-execution/meltdown#microarchitectural-data-sampling): Rogue In-Flight Data Load (RIDL), Fallout, ZombieLoad | data passing through the fill buffers, store buffer and load ports, across processes, the kernel, virtual machines and SGX, even on processors not vulnerable to Meltdown |
| 2020 | [Load Value Injection](/wiki/cs/speculative-execution/transient-execution/meltdown#load-value-injection) | SGX enclave secrets, by injecting attacker data into the victim's transient execution |
| 2022 | [Branch History Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on Intel processors whose hardware isolates branch targets between user and kernel mode |
| 2022 | [Retbleed](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on Intel and AMD systems protected by retpoline, through returns predicted like indirect branches |
| 2023 | Downfall | data across user-kernel, process, virtual machine and trusted execution environment boundaries, through the gather instruction, which collects scattered values from memory into one vector register |
| 2023 | [Inception](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on AMD Zen 4, despite all deployed defences against transient control-flow hijacks |
| 2025 | [Branch Privilege Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) | kernel memory on six generations of Intel processors, through predictions injected from user mode with kernel privilege |
| 2026 | TONTOU (time-of-neutralization to time-of-use) | kernel memory on AMD Zen 2, by retraining the predictor after a defence clears it and before the kernel uses it |

Each paper from RIDL onward reports its attack working against the defences of its day.

## Why there is no single fix

Speculation is where the performance comes from: "stalling decreases performance significantly" (Canella et al.). Preventing speculative execution would stop Spectre but "would cause a significant degradation in the performance of the processor" (Kocher et al.), and the processors of the time gave software no switch for it. Each Spectre countermeasure instead "addresses one or more of the features that the attack relies upon", in Kocher et al.'s words, and Canella et al. found that most, deployed ones included, "cannot fully mitigate all attack variants". The features sit in different layers of a machine, and so do the defences:

- processors that no longer forward the data of a faulting load;
- microcode, the updatable layer that implements parts of a processor's instructions, whose updates added a barrier that clears the indirect-branch predictor and a mode that keeps the threads running on one core from sharing it;
- operating systems that stopped mapping all but a few parts of kernel memory into user processes, a design called KAISER that Windows, Linux and macOS shipped during the disclosure window;
- compilers that turn indirect calls and jumps into retpolines, return sequences that trap the speculative path in an infinite loop;
- browsers, which all coarsened their timers, and Chrome, which moved each site into a process of its own after its V8 team concluded that software mitigations "are not efficient or comprehensive".

[Spectre and Meltdown mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations) takes them one at a time, with what each costs.

## Trusted execution environments

A [trusted execution environment](/wiki/economics/defi/smart-contract/tee#trust-model-and-limitations) keeps an enclave's state "out of reach of all other enclaves and software running at any privilege level, including a potentially malicious operating system and/or hypervisor", in the Foreshadow paper's description; Intel's Software Guard Extensions (SGX) are one. SGX encrypts enclave memory outside the processor, but "enclave secrets always reside as plaintext inside the caches", and Foreshadow read them there, extracting "full cryptographic keys from Intel's vetted architectural enclaves" and using them to forge attestation responses, the signed statements that vouch for an enclave's code and hardware. Designs that rest on that attestation, such as [proof of elapsed time](/wiki/economics/defi/sybil-resistance/proof-of-elapsed-time#why-it-did-not-last), inherit the exposure.

## Reading order

[Cache side channels](/wiki/cs/speculative-execution/transient-execution/cache-side-channels) comes first because the attack pages after it use it to read the secret back: it explains why a cached load is faster, how Flush+Reload and Prime+Probe measure that, and the timers an attacker needs. [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) then works through the bounds-check gadget in full, followed by branch target injection and the later variants that mistrain other predictors. [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) covers the fault-based family: why the kernel was mapped into every process, the attack step by step, and its relatives Foreshadow, Microarchitectural Data Sampling and Load Value Injection. [Spectre and Meltdown mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations) closes the section with the defences grouped by what they act on, what each costs, and how to see the state of a Linux or Windows machine.

## Sources

- Kocher, P., Horn, J., Fogh, A., Genkin, D., Gruss, D., Haas, W., Hamburg, M., Lipp, M., Mangard, S., Prescher, T., Schwarz, M. and Yarom, Y., "Spectre Attacks: Exploiting Speculative Execution", IEEE Symposium on Security and Privacy, 2019 ([PDF](https://spectreattack.com/spectre.pdf))
- Lipp, M. et al. (the same twelve authors), "Meltdown: Reading Kernel Memory from User Space", 27th USENIX Security Symposium, 2018 ([PDF](https://www.usenix.org/system/files/conference/usenixsecurity18/sec18-lipp.pdf))
- Horn, J., "Reading privileged memory with a side-channel", Google Project Zero, 3 January 2018 ([post](https://googleprojectzero.blogspot.com/2018/01/reading-privileged-memory-with-side.html))
- CVE Program, records [CVE-2017-5753](https://www.cve.org/CVERecord?id=CVE-2017-5753), [CVE-2017-5715](https://www.cve.org/CVERecord?id=CVE-2017-5715), [CVE-2017-5754](https://www.cve.org/CVERecord?id=CVE-2017-5754) and [CVE-2018-3639](https://www.cve.org/CVERecord?id=CVE-2018-3639)
- Canella, C., Van Bulck, J., Schwarz, M., Lipp, M., von Berg, B., Ortner, P., Piessens, F., Evtyushkin, D. and Gruss, D., "A Systematic Evaluation of Transient Execution Attacks and Defenses", 28th USENIX Security Symposium, 2019 ([PDF](https://www.usenix.org/system/files/sec19-canella.pdf))
- Intel, "Refined Speculative Execution Terminology", updated 11 March 2022 ([article](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/best-practices/refined-speculative-execution-terminology.html))
- Xiong, W. and Szefer, J., "Survey of Transient Execution Attacks", arXiv:2005.13435, 2020, published as "Survey of Transient Execution Attacks and Their Mitigations" in ACM Computing Surveys 54(3), 2021 ([arXiv](https://arxiv.org/abs/2005.13435))
- Van Bulck, J. et al., "Foreshadow: Extracting the Keys to the Intel SGX Kingdom with Transient Out-of-Order Execution", 27th USENIX Security Symposium, 2018 ([PDF](https://www.usenix.org/system/files/conference/usenixsecurity18/sec18-van_bulck.pdf))
- van Schaik, S. et al., "RIDL: Rogue In-Flight Data Load", IEEE Symposium on Security and Privacy, 2019 ([PDF](https://mdsattacks.com/files/ridl.pdf))
- Canella, C. et al., "Fallout: Leaking Data on Meltdown-resistant CPUs", ACM CCS, 2019 ([PDF](https://mdsattacks.com/files/fallout.pdf))
- Schwarz, M. et al., "ZombieLoad: Cross-Privilege-Boundary Data Sampling", ACM CCS, 2019 ([PDF](https://zombieloadattack.com/zombieload.pdf))
- Van Bulck, J. et al., "LVI: Hijacking Transient Execution through Microarchitectural Load Value Injection", IEEE Symposium on Security and Privacy, 2020 ([PDF](https://lviattack.eu/lvi.pdf))
- Barberis, E., Frigo, P., Muench, M., Bos, H. and Giuffrida, C., "Branch History Injection: On the Effectiveness of Hardware Mitigations Against Cross-Privilege Spectre-v2 Attacks", 31st USENIX Security Symposium, 2022 ([PDF](https://www.usenix.org/system/files/sec22-barberis.pdf))
- Wikner, J. and Razavi, K., "Retbleed: Arbitrary Speculative Code Execution with Return Instructions", 31st USENIX Security Symposium, 2022 ([PDF](https://comsec.ethz.ch/wp-content/files/retbleed_sec22.pdf))
- Moghimi, D., "Downfall: Exploiting Speculative Data Gathering", 32nd USENIX Security Symposium, 2023 ([PDF](https://www.usenix.org/system/files/usenixsecurity23-moghimi.pdf))
- Trujillo, D., Wikner, J. and Razavi, K., "Inception: Exposing New Attack Surfaces with Training in Transient Execution", 32nd USENIX Security Symposium, 2023 ([PDF](https://www.usenix.org/system/files/usenixsecurity23-trujillo.pdf))
- Rüegge, S., Wikner, J. and Razavi, K., "Branch Privilege Injection: Compromising Spectre v2 Hardware Mitigations by Exploiting Branch Predictor Race Conditions", 34th USENIX Security Symposium, 2025 ([PDF](https://comsec-files.ethz.ch/papers/bprc_sec25.pdf))
- Trujillo, D. and Yan, M., "TONTOU: On the Exploitability of Time-of-Neutralization to Time-of-Use Windows", 35th USENIX Security Symposium, 2026 ([PDF](https://people.csail.mit.edu/mengjia/data/2026.USENIX.TONTOU.pdf))
- The Linux kernel documentation, "Spectre Side Channels" ([page](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html))
- Titzer, B. L. and Sevcik, J., "A year with Spectre: a V8 perspective", V8 blog, 23 April 2019 ([post](https://v8.dev/blog/spectre))

## Wiki Pages

{{< section >}}
