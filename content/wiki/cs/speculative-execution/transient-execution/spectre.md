---
title: "Spectre"
weight: 20
---

Spectre is a family of attacks that make a victim program leak its own memory through instructions the processor executes on a wrong guess and then discards. The attacker trains one of the processor's [branch predictors](/wiki/cs/speculative-execution/branch-prediction), the hardware that guesses which way a branch will go before the branch has been computed. Under [speculative execution](/wiki/cs/speculative-execution) the processor runs ahead on that guess, so a victim steered by the mistrained predictor follows a path its own code rules out: it reads a secret, then loads from an address computed from the secret. When the branch resolves, the processor discards the wrong-path work and restores its registers, but the cache line that the second load brought in stays cached; a line is the fixed-size block, typically 64 or 128 bytes, in which a cache holds memory. The attacker times reads to find that line, and its position gives the secret.

A Spectre attack needs a mistrained predictor; a gadget, the victim code that speculation is steered into, which reads the secret and encodes it, most often in the cache; and a side channel that reads the encoding back, most often a [cache side channel](/wiki/cs/speculative-execution/transient-execution/cache-side-channels). The gadget's instructions are [transient](/wiki/cs/speculative-execution/transient-execution): they execute but never retire, so their results never reach the architectural state, the registers and memory a program can read. The microarchitectural state they change, such as caches and predictor tables, is not part of what a program can read, but it shows up in how long operations take.

## The paper and the disclosure

Spectre became public on 3 January 2018 from two directions: a paper by Paul Kocher and nine co-authors, "Spectre Attacks: Exploiting Speculative Execution", and a Google Project Zero post by Jann Horn, who had found the problem independently. The paper's version in the proceedings of the 2019 IEEE Symposium on Security and Privacy lists twelve authors, Horn and Anders Fogh among them.

Project Zero numbered three variants: variant 1, bounds check bypass (CVE-2017-5753); variant 2, branch target injection (CVE-2017-5715); and variant 3, rogue data cache load (CVE-2017-5754). The first two are Spectre. The third is [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown), which needs no branch prediction: it reads kernel memory in the instructions that run after a forbidden load and before the processor raises the fault. Project Zero had reported variants 1 and 2 to Intel, AMD and Arm on 1 June 2017, and variant 3 later. The coordinated date was 9 January, and Google published early "because of existing public reports and growing speculation in the press and security research community about the issue".

## Variant 1: bounds check bypass

The paper's example is a bounds check guarding two dependent loads:

```c
if (x < array1_size)
    y = array2[array1[x] * 4096];
```

`x` comes from the attacker, for example as a system call argument. `array1` is a byte array of `array1_size` entries, and `array2`, the probe array, is 1 MB: 256 slots of 4,096 bytes, a stride that gives each byte value its own cache line and avoids hardware prefetching effects, the prefetcher being the unit that loads lines ahead of the accesses it expects, as [Cache Side Channels](/wiki/cs/speculative-execution/transient-execution/cache-side-channels#reading-a-byte-back) explains. The attacker sets `x` to the distance from the start of `array1` to the secret byte, so that `array1[x]` is the secret.

1. **Train.** Calls with in-bounds `x` train the predictor to predict the in-bounds path.
2. **Evict and slow the check.** The attacker evicts `array2` and `array1_size` from the cache, with `clflush` in the paper's code. The comparison now waits for main memory, "several hundred clock cycles" in the paper's estimate.
3. **Mispredict.** When the attacker calls with the out-of-bounds `x`, the processor follows the prediction and loads `array1[x]`, the secret, which the paper assumes is already cached, so it arrives at once.
4. **Encode.** It issues the load of `array2[secret * 4096]`, which misses and brings that line into the cache.
5. **Flush.** `array1_size` arrives, the comparison comes out false, and the processor flushes the wrong-path instructions and restores the registers. `y` is never written.
6. **Decode.** The attacker times a read of each of the 256 slots. The fast one's index is the secret. Evicting `array2` in step 2 and timing its slots here are together the cache side channel called [Flush+Reload](/wiki/cs/speculative-execution/transient-execution/cache-side-channels#flushreload).

The paper's appendix implements the attack as a 131-line C program that times reads with `rdtscp`. On an Intel Core i7-4650U (Haswell) it reads about 10 KB/s with an error rate below 0.01%. On the same processor the attack still worked with 188 simple instructions between the `if` and the array accesses, just under the 192 micro-operations, the simpler steps that instructions are decoded into, that its [reorder buffer](/wiki/cs/speculative-execution/out-of-order-execution#the-reorder-buffer) holds while they wait to retire.

Nothing here is specific to arrays: the Linux kernel's documentation says variant 1 "can affect any conditional checks". The constraint is a gadget the attacker can reach. Project Zero had found no "existing, exploitable instances" of the pattern, so its kernel proof of concept supplied one through eBPF, the Linux facility through which a program hands the kernel bytecode to verify and run. Ordinary users could load eBPF programs in 2018; current kernels turn that off by default (`BPF_UNPRIV_DEFAULT_OFF`). To slow that bounds check, the attack made the kernel update, on another core, a reference count in the same cache line as the array's length. Running with normal user privileges on a distribution's standard kernel configuration, it could read any address in a 4 GiB window of the kernel heap, at about 2,000 bytes per second on an Intel Xeon E5-1650 v3 (Haswell), after about 4 seconds of setup. Its wrong-path loads touched user memory, so it worked only on processors without Supervisor Mode Access Prevention, like that Xeon; Project Zero called this "not a fundamental limitation".

## Variant 2: branch target injection

An indirect branch is a jump or call whose target address comes from a register or memory at run time, such as a call through a function pointer. The processor predicts its target from the [branch target buffer](/wiki/cs/speculative-execution/branch-prediction#the-branch-target-buffer), a table that maps the addresses of recently executed branches to their targets. The table is shared by the programs that run on a core in turn, and the Linux kernel's documentation warns that it "may be shared between hardware threads", the instruction streams a core runs at once under simultaneous multithreading. It is looked up by only part of a branch's address: the paper cites a measurement that Haswell uses the low 31 bits. A branch at a matching address in another process therefore trains the victim's entry.

The attacker, on the same core, executes an indirect branch at the virtual address of the victim's branch, aimed at the virtual address of a gadget in the victim. Nothing needs to exist there in the attacker's process, because, the paper found, predictors also learn from jumps to unmapped addresses, whose faults the attacker catches. On Haswell the prediction also depended on the low 20 bits of roughly the 29 previous branch destinations, so the training code first replays the victim's recent branch history. In a test loop on the i7-4650U this redirected the victim's jump 99.7% of the time.

The gadget need not follow a check. The paper's example is two instructions anywhere in memory the victim can execute: one adds the memory at an address held in one attacker-controlled register into a second attacker-controlled register, and the other reads memory at the address in the second. Against a Windows program, the authors found such a pair, `adc edi, dword ptr [ebx+edx+13BE13BDh]` and `adc dl, byte ptr [edi]`, in `ntdll.dll`, and read the victim's memory at 41 bytes per second on the i7-4650U, error correction included, with the attacker's input file on a RAM drive.

Project Zero's demonstration crossed from a virtual machine into its host. Running with full control of a guest's kernel under Kernel-based Virtual Machine (KVM), the hypervisor built into Linux, it read the host kernel's memory. Its gadget was the host kernel's eBPF interpreter: no guest can call it, but its code sits in executable memory, which is all a speculative jump needs. After 10 to 30 minutes of setup on a host with 64 GiB of RAM, it read about 1,500 bytes per second on an Intel Xeon E5-1650 v3 running Debian's kernel 4.9.30-2+deb9u2; the paper reports 1,809 bytes per second for the same processor and kernel, 1.7% of them wrong or unreadable. Reading the host's physical memory, Google noted, gives "read-access to the memory of a different virtual machine on the same host".

## Other predictors, later variants

Any predictor that one program trains and another consults can be attacked the same way. The [return stack buffer](/wiki/cs/speculative-execution/branch-prediction#returns) is a small hardware stack onto which each call pushes its return address so that the matching return can be predicted; ret2spec and SpectreRSB, written independently in 2018, make it disagree with the real stack. [Speculative Store Bypass](/wiki/cs/speculative-execution/memory-disambiguation#speculative-store-bypass), which Intel and the paper's 2019 version call variant 4, involves no branch: the processor speculates that a load does not depend on an older store whose address is not yet known.

| Attack | Made public | What the attacker steers | Leak demonstrated | Identifier |
|---|---|---|---|---|
| ret2spec; SpectreRSB | 2018 | the return stack buffer, through calls and returns that do not pair up | browser memory, about 80% of bytes correct (ret2spec: Firefox 59 with its timer precision restored, Intel Core i5-4690) | listed by Linux under variant 2 |
| Speculative Store Bypass (variant 4) | 2018 | the guess that a load does not depend on an older store whose address is not yet known | in a language-based runtime, per Intel, which knew of no browser exploit | CVE-2018-3639 |
| Branch History Injection | 2022 | the branch history, which Intel's and Arm's hardware separation of predictions by privilege level left shared | kernel memory at 160 bytes/s through an unprivileged eBPF program (Intel Core i7-10700K, Linux 5.14.10) | CVE-2022-0001, CVE-2022-23960 |
| Retbleed | 2022 | return instructions predicted from the branch target buffer: on Intel after a deep call stack, on AMD any return | kernel memory at 219 bytes/s (Intel Coffee Lake) and 3.9 kB/s (AMD Zen 2) | CVE-2022-29900, CVE-2022-29901 |
| Inception | 2023 | the return stack buffer, filled during transient execution by predicted calls at instructions that are not calls | kernel memory at 39 bytes/s (AMD Ryzen 7 7700X, Zen 4, Linux 5.19.0-28-generic) | CVE-2023-20569 |
| Branch Privilege Injection | 2025 | a race between predictor updates and privilege changes, which lets user code plant predictions tagged as the kernel's | kernel memory at 5.6 KiB/s (Intel Raptor Cove cores, Linux 6.8.0-47-generic) | CVE-2024-45332 |
| [FLOP](/wiki/cs/speculative-execution/memory-disambiguation#predicting-the-value) (False Load Output Predictions) | 2025 | the load value predictor of Apple's M3, M4 and A17 Pro, which guesses that a load will return the same value it returned before | data from other web origins in Safari (0.49 bits/s) and Chrome (0.30 bits/s), on an Apple M3 | none in the paper |
| TONTOU (time-of-neutralization to time-of-use) | 2026 | the predictor, between a defence clearing or isolating its state and the branch that uses it: a timer interrupt scheduled from user code can land there, and the kernel's interrupt handler retrains the predictor | kernel memory at 5.47 bytes/s (AMD Ryzen 7 4700G, Zen 2, Linux 6.14.0-37-generic) | none in the paper |

The x86 attacks from 2022 on each ran with the mitigations of the kernel they were tested on enabled. Branch History Injection got past Intel's [enhanced Indirect Branch Restricted Speculation (IBRS)](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered), the hardware that keeps branch targets learned in user mode out of the kernel's predictions, by injecting history instead of targets. Retbleed broke [retpoline](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered), the variant 2 defence that turns indirect branches into returns, by showing that returns are themselves predicted from the branch target buffer under some conditions. Inception leaked kernel memory on AMD Zen 4 with every mitigation of Linux 5.19 enabled, and the predicted calls it relies on can also get past AMD's newer Automatic IBRS. Branch Privilege Injection got past enhanced IBRS across "six generations of Intel CPUs".

## Spectre from JavaScript

The paper's second demonstration ran in a web page, where the attacker's code and the secret share the browser's process. In Chrome 62.0.3202, this code, compiled to machine code by V8, Chrome's JavaScript engine, read memory of the process it ran in:

```javascript
if (index < simpleByteArray.length) {
    index = simpleByteArray[index | 0];
    index = (((index * 4096)|0) & (32*1024*1024-1))|0;
    localJunk = probeTable[index|0]|0;
}
```

It is the C example rewritten in JavaScript, with the attacker supplying the gadget as well as the input. `|0` converts a value to a 32-bit integer, which the paper calls an optimization hint. The `&`, as the paper's annotated disassembly puts it, "reassures JIT that next operation is in-bounds", and the compiled code in the paper's listing has no second check before the encoding load. `localJunk` keeps the loads from being optimized away. With neither `clflush` nor `rdtscp` available, and with Chrome already degrading the accuracy of `performance.now()`, the page evicted lines by reading other memory and timed reloads with a [second thread counting down a value in shared memory](/wiki/cs/speculative-execution/transient-execution/cache-side-channels#the-clock).

Browsers coarsened their timers further and disabled SharedArrayBuffer, the shared memory such counters need. V8's engineers found by 2019 that timer changes alone "would not be sufficient", that "in principle, untrusted code can read a process’s entire address space using Spectre and side channels", and that "the only effective mitigation is to move sensitive data out of the process’s address space". Chrome had deployed [site isolation](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach), which runs each site in its own process, "for as many platforms as possible by May 2018".

Google's 2021 proof of concept, leaky.page, trains the predictor at the length check a JavaScript engine inserts before an array access. It leaks 1 kB/s in Chrome 88 on an Intel Skylake processor and ran on Apple's M1 without major changes. It needs no high-precision timer, because it amplifies the timing difference through the cache's replacement policy, the rule that picks which line to evict.

## Which processors are affected

The attacks need a branch predictor and speculative execution past the branch, which the Linux kernel's documentation says "most modern high speed processors" have. The paper demonstrated them on Intel processors from Ivy Bridge to Kaby Lake, on AMD Ryzen, and on Arm-based Samsung and Qualcomm phone processors. Intel said on 3 January 2018 that "many different vendors’ processors" were susceptible. AMD's guidance gives software mitigations for both variants and states that "no AMD processor has been designed with" the behaviour Meltdown needs. IBM released firmware patches for Power7+, Power8 and Power9 systems that month. The kernel's list adds IBM zSeries, Apple and higher-end MIPS processors.

Arm's January 2018 list named ten cores affected by Spectre, among them the Cortex-A8, A9, A15, A57, A72 and A75, and said "all other Arm cores are NOT affected". It left out the Cortex-A7 and Cortex-A53 of the Raspberry Pi 2 and 3. Both predict branches, but Eben Upton, who created the Raspberry Pi, explained that in the A53 the chained dependent memory accesses that Spectre and Meltdown rely on "can never happen"; [Out-of-Order Execution](/wiki/cs/speculative-execution/out-of-order-execution#in-order-cores) describes how such in-order cores stall. Arm's current bulletin no longer rules on variant 1 for any core ("If unsure, assume that a core is vulnerable to Variant 1"), and it still marks the in-order Cortex-A8 as affected by variant 2.

## Why there is no single fix

Operating systems closed Meltdown by unmapping kernel memory while user code runs, since in Meltdown the attacker's own instructions read memory they are not permitted to read. The paper notes that this defence, which it calls [KAISER](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach), "does not protect against Spectre": a Spectre attack's transient load is one the victim's own code is permitted to make, so there is nothing to unmap. Nor is the predictor malfunctioning. It predicts from history, and the attacker supplies the history. The defences each act on one predictor, one code pattern or one environment:

- **[Speculation barriers](/wiki/cs/speculative-execution/transient-execution/mitigations#stop-speculation).** An `lfence` after a bounds check holds later instructions until the check resolves; Intel and AMD recommend it for variant 1.
- **[Index masking](/wiki/cs/speculative-execution/transient-execution/mitigations#make-the-wrong-path-harmless).** Arithmetic limits where the index can reach on the wrong path: the Linux kernel's "nospec" accessor macros clip it to the array's bounds, and WebKit's bit mask keeps it "not much bigger than the array size", so a wrong-path read can overrun the array but not reach arbitrary memory.
- **[Speculative load hardening](/wiki/cs/speculative-execution/transient-execution/mitigations#make-the-wrong-path-harmless).** A compiler pass in LLVM tracks in a register whether execution is on the wrong path and masks loads with it; V8 did the same with a register it calls the poison.
- **[Retpoline](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered).** Each indirect branch becomes a return predicted into a harmless infinite loop, so the prediction comes from the return stack buffer, not the branch target buffer.
- **[Indirect branch controls](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered).** IBRS, the Indirect Branch Predictor Barrier (IBPB) and Single Thread Indirect Branch Predictors (STIBP) keep less privileged code from steering more privileged branches, discard earlier predictions at a barrier, and keep a core's hardware threads from steering each other. Updates to microcode, the processor's updatable internal firmware, added them.
- **[Return stack buffer filling](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered)** at context switches and at virtual machine exits, the returns from a guest to the hypervisor.
- **[Site isolation](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach) and [coarse timers](/wiki/cs/speculative-execution/transient-execution/mitigations#weaken-the-timing-channel)** in browsers.

None covers the class. Variant 1 is fixed site by site: the Linux kernel annotates vulnerable code "on a case by case basis", and its documentation warns that this "may not cover all attack vectors". Blanket barriers cost too much: V8 measured a 2–3× slowdown on the Octane JavaScript benchmark with `lfence` on every critical conditional branch and retpolines on indirect branches. The paper's conclusion is that long-term solutions "will require fundamentally changing instruction set architectures".

## Sources

- Kocher, Horn, Fogh, Genkin, Gruss, Haas, Hamburg, Lipp, Mangard, Prescher, Schwarz & Yarom, [Spectre Attacks: Exploiting Speculative Execution](https://spectreattack.com/spectre.pdf), 2019 IEEE Symposium on Security and Privacy, 1–19 (2019); first posted with ten authors as [arXiv:1801.01203](https://arxiv.org/abs/1801.01203) (3 January 2018)
- [Meltdown and Spectre](https://spectreattack.com/), the two papers' website, "Who reported Spectre?"
- Horn, [Reading privileged memory with a side-channel](https://projectzero.google/2018/01/reading-privileged-memory-with-side.html), Google Project Zero blog (3 January 2018)
- Linton & Parseghian, [Today's CPU vulnerability: what you need to know](https://security.googleblog.com/2018/01/todays-cpu-vulnerability-what-you-need.html), Google Online Security Blog (3 January 2018)
- CVE records [CVE-2017-5753](https://www.cve.org/CVERecord?id=CVE-2017-5753), [CVE-2017-5715](https://www.cve.org/CVERecord?id=CVE-2017-5715) and [CVE-2018-3639](https://www.cve.org/CVERecord?id=CVE-2018-3639)
- Culbertson, [Addressing New Research for Side-Channel Analysis](https://web.archive.org/web/20180522235404/https://newsroom.intel.com/editorials/addressing-new-research-for-side-channel-analysis/), Intel Newsroom (21 May 2018), archived copy
- Maisuradze & Rossow, [ret2spec: Speculative Execution Using Return Stack Buffers](https://arxiv.org/abs/1807.10364), ACM CCS, 2109–2122 (2018)
- Koruyeh, Khasawneh, Song & Abu-Ghazaleh, [Spectre Returns! Speculation Attacks using the Return Stack Buffer](https://www.usenix.org/conference/woot18/presentation/koruyeh), 12th USENIX Workshop on Offensive Technologies (WOOT 2018)
- Barberis, Frigo, Muench, Bos & Giuffrida, [Branch History Injection: On the Effectiveness of Hardware Mitigations Against Cross-Privilege Spectre-v2 Attacks](https://www.usenix.org/conference/usenixsecurity22/presentation/barberis), 31st USENIX Security Symposium (2022)
- Wikner & Razavi, [Retbleed: Arbitrary Speculative Code Execution with Return Instructions](https://www.usenix.org/conference/usenixsecurity22/presentation/wikner), 31st USENIX Security Symposium (2022)
- Trujillo, Wikner & Razavi, [Inception: Exposing New Attack Surfaces with Training in Transient Execution](https://www.usenix.org/conference/usenixsecurity23/presentation/trujillo), 32nd USENIX Security Symposium (2023)
- Rüegge, Wikner & Razavi, [Branch Privilege Injection: Compromising Spectre v2 Hardware Mitigations by Exploiting Branch Predictor Race Conditions](https://www.usenix.org/conference/usenixsecurity25/presentation/ruegge), 34th USENIX Security Symposium (2025)
- Kim, Chuang, Genkin & Yarom, [FLOP: Breaking the Apple M3 CPU via False Load Output Predictions](https://www.usenix.org/conference/usenixsecurity25/presentation/kim-jason), 34th USENIX Security Symposium (2025)
- Trujillo & Yan, [TONTOU: On the Exploitability of Time-of-Neutralization to Time-of-Use Windows](https://www.usenix.org/conference/usenixsecurity26/presentation/trujillo), 35th USENIX Security Symposium, 477–495 (2026)
- Titzer & Sevcik, [A year with Spectre: a V8 perspective](https://v8.dev/blog/spectre), V8 blog (23 April 2019)
- Röttger & Janc, [A Spectre proof-of-concept for a Spectre-proof web](https://security.googleblog.com/2021/03/a-spectre-proof-of-concept-for-spectre.html), Google Online Security Blog (12 March 2021)
- Linux kernel documentation, [Spectre Side Channels](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html)
- Linux kernel source, [kernel/bpf/Kconfig](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/plain/kernel/bpf/Kconfig), the `BPF_UNPRIV_DEFAULT_OFF` option
- Carruth, [Speculative Load Hardening](https://llvm.org/docs/SpeculativeLoadHardening.html), LLVM documentation
- Intel, [Intel Responds to Security Research Findings](http://web.archive.org/web/20180106030858/https://newsroom.intel.com/news/intel-responds-to-security-research-findings/), Intel Newsroom (3 January 2018), archived copy
- AMD, [Software Techniques for Managing Speculation on AMD Processors](https://www.amd.com/content/dam/amd/en/documents/resources/software-techniques-for-managing-speculation.pdf), revision 3.8.22
- Arm, [Arm Processor Security Update: Vulnerability of Speculative Processors to Cache Timing Side-Channel Mechanism](http://web.archive.org/web/20180120123451/https://developer.arm.com/support/security-update), Arm Developer (updated 19 January 2018), archived copy
- Arm, [Arm CPU Security Bulletin: Spectre/Meltdown](https://developer.arm.com/documentation/110280/latest), article 110280, version 3-1 (28 October 2026)
- Arm, [Architecture and Implementation of the ARM Cortex-A8 Microprocessor](https://people.freebsd.org/~chuckr/arm/TigerWhitepaperFinal.pdf), white paper (October 2005)
- IBM, [Potential impact on processors in the Power family](http://web.archive.org/web/20180118020533/https://www.ibm.com/blogs/psirt/potential-impact-processors-power-family/), IBM security blog (15 January 2018), archived copy
- Upton, [Why Raspberry Pi isn't vulnerable to Spectre or Meltdown](https://www.raspberrypi.com/news/why-raspberry-pi-isnt-vulnerable-to-spectre-or-meltdown/), Raspberry Pi (5 January 2018), with his replies in the comments
