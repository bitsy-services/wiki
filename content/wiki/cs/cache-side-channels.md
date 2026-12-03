---
title: "Cache Side Channels"
weight: 70
---

A cache side channel reveals which memory another program has used through timing, most often the time the attacker's own memory loads take. A processor's cache holds copies of recently used memory in fixed-size blocks called lines, typically 64 bytes. A load whose line is already in the cache, a hit, finishes several times faster than a miss, which must fetch the line from main memory, and programs running on the same machine share the cache. The hardware stops one program from reading another program's cached data, but not from noticing which lines are present: as Osvik, Shamir and Tromer put it, "the metadata about the contents of the cache, and hence the memory access patterns of processes using that cache, is not fully protected."

Classic cache attacks watch the accesses a victim makes in its normal work, such as the table lookups of an encryption routine, and need no speculation. In a [transient execution attack](/wiki/cs/speculative-execution/transient-execution) the cache is instead the channel that carries the secret out: instructions that the processor executes on a guess, under [speculative execution](/wiki/cs/speculative-execution), and then discards still leave a line in the cache, and the attacker finds that line by timing loads. This page covers both uses, and sits under Computer Science rather than with the transient execution attacks because the channel is older than they are and needs no speculation.

## Hit and miss

Yarom and Falkner timed 100,000 cached and 100,000 uncached loads on an Intel Core i5-3470. Virtually every load served from the L1 cache, the smallest and fastest level, measured 44 cycles, a figure that includes the overhead of the timing instructions; over 98% of loads from main memory took between 270 and 290 cycles, and none took fewer than 200. A threshold between the two sorts each load into hit or miss; it depends on the machine, and Yarom and Falkner set theirs at 120 cycles.

The timer is the processor's time-stamp counter, read with the x86 instructions `rdtsc` and `rdtscp`. The processor executes instructions [out of order](/wiki/cs/speculative-execution/out-of-order-execution), so the timed load has to be kept between the two reads of the counter. Yarom and Falkner surrounded it with `mfence` and `lfence`, fence instructions that make later instructions or memory accesses wait for earlier ones; the [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) paper's program, which the code below follows, uses `rdtscp` alone, which waits until every earlier instruction has executed before it reads the counter. That keeps the load ahead of the second read but not behind the first: Intel's reference says later instructions may begin before `rdtscp` reads the counter, and an `lfence` straight after it prevents that.

Each of the i5-3470's four cores has its own 32 KB L1 data cache and 256 KB L2, and all four share a 6 MB L3, the last-level cache. On the Intel processors in these studies the last-level cache is inclusive: it holds a copy of everything in the cores' private caches, so removing a line from it removes the line from every core's caches, and a line that one core loads is in the L3, where a load from any other core finds it.

A cache level is divided into sets, each with room for a fixed number of lines, the set's ways. Bits of a line's address pick the one set the line may occupy; the i5-3470's L3 is 12-way.

## Side channel or covert channel

The two differ in who sends the signal. In a side channel the sender is a victim going about its work, a key-dependent table lookup for instance, and the attacker reads the secret off the pattern of lines it touches. In a covert channel the attacker runs both ends, a sender that changes the cache on purpose and a receiver that times it, and uses it "to leak information from one security domain to another", in the words of the [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) paper.

In a transient execution attack the secret is read by transient instructions, ones the processor executes but never retires, retirement being the step at which a result becomes visible to the program. The processor discards their results but not their effect on the cache, which is microarchitectural state: not part of what a program can read, but visible in how long its operations take. In [Spectre-type attacks](/wiki/cs/speculative-execution/transient-execution#spectre-type-and-meltdown-type) the transient instructions run in the victim's process, on a wrong path the attacker has steered it onto. Kocher and colleagues' Spectre paper calls that code the gadget, a sequence the attacker locates or introduces that "acts as a covert channel transmitter". When the gadget is the victim's own code, the channel sits between a side channel and a covert one; when the attacker introduces it, as the JavaScript of the paper's browser attack does, the channel is covert. In Meltdown itself the transient instructions are the attacker's own, so the channel is covert outright, and the Meltdown paper calls them "the sending end of a microarchitectural covert channel". Either way the receiver is ordinary attacker code that times loads afterwards, possibly in another process.

## Flush+Reload

Flush+Reload watches one line of memory that the attacker and the victim share. The operating system maps a single physical copy of a shared library or executable into every process that uses it, and memory deduplication, built into VMware's hypervisor, Linux and Windows, merges pages with identical contents, even between virtual machines; a page is the unit, usually 4 KiB, in which memory is mapped. After Flush+Reload attacks across virtual machines were published, VMware turned merging between virtual machines off by default, and in 2015 Gruss, Spreitzer and Mangard called it "commonly disabled". The attacker repeats three steps:

1. Flush: evict the line from every level of the cache with `clflush`, an x86 instruction any program may execute.
2. Wait while the victim runs.
3. Reload: load the line and time the load. A fast load means the victim touched the line during the wait.

Because the inclusive L3 is shared, the attacker can run on a different core from the victim, and with deduplication in a different virtual machine. Yarom and Falkner traced the exponentiation code of [GnuPG](/wiki/security/gpg) 1.4.13's RSA implementation this way, probing one line each of its square, multiply and modular-reduction code every 2,500 cycles. The code squares and reduces for every bit of the secret exponent and multiplies and reduces again only for a 1, so Square-Reduce-Multiply-Reduce in the trace marks a 1 bit and Square-Reduce followed by Square a 0. From a single signing or decryption they recovered on average 98.7% of the private-key bits between two processes and 96.7% between two virtual machines, on otherwise idle lab machines. The attacker needed no privileges, only the ability to run code. The traces already showed speculative execution: guessing that a bit was 0 before its test resolved, the processor began loading the squaring code early. The attack failed on the contemporary AMD processors they tried, whose caches they suspected were not inclusive.

## Prime+Probe

Prime+Probe needs no shared memory. The attacker first builds an eviction set: as many of its own lines as the target cache set has ways, all mapping to that set. It then repeats three steps:

1. Prime: load the eviction set, filling the cache set.
2. Wait while the victim runs.
3. Probe: time a reload of the eviction set. If the victim used any line that maps to the set, one of the attacker's lines has been evicted and the probe is slow.

The result names a set, not a line, and each probe primes the set for the next round. Osvik, Shamir and Tromer used it against the table lookups of software implementing the Advanced Encryption Standard (AES): on an Athlon 64, knowing where the victim's tables sat in memory, they recovered the full key of a partition encrypted by dm-crypt, Linux's disk-encryption layer, from 800 writes to it, made in 65 ms, plus 3 seconds of offline analysis.

The last-level cache is harder to prime. There a line's set is chosen from its physical address, the location in memory hardware, rather than the virtual address a program works with, and an attacker inside a virtual machine cannot read physical addresses. On Intel processors since the Sandy Bridge generation the cache is also split into one slice per core, chosen by an undocumented hash of the address. Liu and colleagues used 2 MiB large pages, so that every bit of the set index lies within the page offset, the part of an address that translation leaves unchanged; the slice hash also reads bits above it, so they built eviction sets for each slice by searching for lines that evict one another. Across virtual machines on different cores they recovered ElGamal keys from GnuPG: old versions in a few seconds, and the then-current 1.4.18 after watching a victim decrypt repeatedly with one key for 12 minutes on a desktop or 27 on a server, plus a minute or less of offline analysis and 10 minutes of an expert's manual work, in a lab rather than a real cloud.

## Evict+Reload and Flush+Flush

Evict+Reload is Flush+Reload with `clflush` replaced by an eviction set. Gruss, Spreitzer and Mangard built it to show that restricting `clflush` would not stop such attacks: their eviction took 325 cycles against 41 for `clflush`, and in a keystroke test it detected 90% of the presses of one key where Flush+Reload detected 98%. JavaScript has no `clflush`, so the browser attack in the Spectre paper evicts too.

Flush+Flush times `clflush` itself instead of a reload. `clflush` finishes sooner when the line is not cached, by 9 to 12 cycles on the Sandy Bridge, Ivy Bridge and Haswell processors that Gruss, Maurice, Wagner and Mangard measured. The attacker never loads the line, so it causes no cache misses of its own, and detectors that flag programs by their cache misses do not see it. As a covert channel between two cores of a Core i7-4790 it moved 496 KB/s, in 28-byte packets at an effective error rate of 0.84%.

## Reading a byte back

To send a whole byte at once the sender needs 256 distinguishable states, and the cache supplies them as 256 lines. The receiver's probe array has one slot per possible byte value; the sender loads the slot for the secret, and the receiver looks for the one cached slot. In the [bounds-check gadget](/wiki/cs/speculative-execution/transient-execution/spectre#variant-1-bounds-check-bypass) from the Spectre paper the transient load is `array2[array1[x] * 4096]`: `array2` is the probe array, and the slot for the value `k` starts at byte `k * 4096`.

The stride does two jobs. It puts every slot on its own line, which takes at least 64 bytes, and it keeps the hardware prefetcher from caching slots the sender never touched; the prefetcher is a unit that watches for a regular pattern of misses within a page and loads the lines the pattern predicts. The Meltdown paper multiplies by the 4 KB page size because "the prefetcher cannot access data across page boundaries"; the Spectre paper scales the index "so that accesses go to different cache lines and to avoid hardware prefetching effects". At 4096 bytes a slot, the probe array is 1 MiB.

The receiver evicts all 256 slots before the attack runs and times one load per slot after it. The code follows the proof of concept in the Spectre paper's appendix, with that program's 512-byte stride replaced by the gadget's 4096:

```c
#include <stdint.h>
#include <x86intrin.h>                 /* _mm_clflush, __rdtscp */

#define CACHE_HIT_THRESHOLD 80         /* cycles; calibrate per machine */

extern uint8_t array2[256 * 4096];     /* the probe array */
int results[256];                      /* hits counted per byte value */

void evict_probe(void) {
    for (int i = 0; i < 256; i++)
        _mm_clflush(&array2[i * 4096]);
}

/* skip: the value that the in-bounds training calls cached legitimately */
void reload_probe(int skip) {
    unsigned int junk;
    for (int i = 0; i < 256; i++) {
        int mix_i = ((i * 167) + 13) & 255;      /* scrambled order */
        volatile uint8_t *addr = &array2[mix_i * 4096];
        uint64_t t0 = __rdtscp(&junk);
        junk = *addr;                            /* the timed load */
        uint64_t dt = __rdtscp(&junk) - t0;
        if (dt <= CACHE_HIT_THRESHOLD && mix_i != skip)
            results[mix_i]++;                    /* a hit: one vote for mix_i */
    }
}
```

Three details carry the method. The slots are read in a scrambled order, since misses at a regular stride are what a prefetcher looks for ("Mixed-up order to prevent stride prediction", in the paper's comment); because 167 is odd, the formula still visits each slot exactly once. Before each attack call the program calls the victim with in-bounds values to train the [branch predictor](/wiki/cs/speculative-execution/branch-prediction), the unit that predicts which way a branch will go, and those calls load a slot legitimately, so that value is skipped. And one round is not trusted: the paper's program repeats the attack and keeps a score for each value. Redoing any pass that left no slot or more than one slot cached, and timing with `rdtscp`, the authors measured error rates of about 0.005% on Intel Skylake and Kaby Lake processors. The program also writes to every byte of `array2` first, "to ensure it is memory backed".

## The clock

Taking away the attacker's clock is a defence whose weakness was noted early. Percival pointed out in 2005 that on a machine with more than one processor a second thread "which repeatedly increments a memory location" makes a substitute clock, and Osvik, Shamir and Tromer noted that a coarser clock only makes the attacker average over more samples.

Both points played out in JavaScript. It has no `rdtscp`, and Chrome had already degraded the accuracy of `performance.now()`, so the [Spectre authors](/wiki/cs/speculative-execution/transient-execution/spectre#spectre-from-javascript) timed loads with a Web Worker, a background thread, that repeatedly decrements a value in shared memory. In January 2018 Firefox 57.0.4 cut the resolution of `performance.now()` to 20 µs and disabled `SharedArrayBuffer`, the memory shared between threads that such a counter needs, and Chrome 63 disabled `SharedArrayBuffer` from 5 January and changed `performance.now()`. Shared memory returned only behind process isolation. Chrome 68 restored it on desktop in July 2018, once [Site Isolation](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach) ran each site in its own process. The lasting rule is cross-origin isolation: a page served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` keeps other sites' content out of its process unless those sites opt in, and gets shared memory in return. Firefox 79 adopted the rule in July 2020 and Chrome made it the default from version 88 on Android and version 92 on desktop; since Chrome 96, `Cross-Origin-Embedder-Policy: credentialless` can replace `require-corp`, loading other sites' content without their credentials. MDN now documents `performance.now()` at 5 µs on cross-origin isolated pages and 100 µs elsewhere. Kocher and colleagues called the protection of coarse clocks "unclear since error sources simply reduce the rate at which attackers can exfiltrate data".

## Other channels

Kocher and colleagues conclude that "virtually any observable effect of speculatively executed code can potentially lead to leaks of sensitive information", naming resource contention, power consumption and electromagnetic radiation, though they built none of these. Three besides the cache have been built:

- **Execution ports.** Under simultaneous multithreading a core runs several instruction streams at once, its hardware threads, and they compete for the ports through which instructions reach the core's execution units. SMoTher, the channel behind SMoTherSpectre by Bhattacharyya and colleagues, detects that contention "based on a single victim instruction". Against an OpenSSH server modified to synchronize with the attacker, with address-space layout randomization off, SMoTherSpectre told apart the two values of each of four host-key bits at 95% confidence over 10,000 runs.
- **The translation lookaside buffer (TLB)**, the processor's cache of recent virtual-to-physical address translations. TLBleed, by Gras and colleagues, is a conventional side channel, not a transient one: from a hardware thread on the victim's core it watched the libgcrypt library sign with EdDSA, in a version whose memory accesses depend on the key, and recovered the 256-bit key from a single signing after 17 seconds of computation, with a 98% success rate, despite state-of-the-art cache isolation.
- **The power state of the vector unit.** Intel processors can power down the upper half of the unit that executes 256-bit Advanced Vector Extensions (AVX) instructions after about 1 ms unused. On a Core i5-6200U a 256-bit `VPAND` then took 576 cycles on average instead of 210, measurement overhead included, a wider gap than the 160 cycles Schwarz and colleagues measured between a cache hit and a miss on the same processor. Their NetSpectre leaked 60 bits per hour across a local network this way, against 15 through the cache.

## Before speculation

The channel is older than the speculation attacks. In 2005 Bernstein recovered a complete AES key from a server on another computer, one he wrote to keep timing noise low, by matching its encryption times for known plaintexts against times he collected under a known key on the same software and processor. The server's OpenSSL code looked up table entries at indices that depended on the key, and the time a lookup takes depends on its index, starting with whether the entry's line is cached. "Using secret data as an array index is a recipe for disaster," he concluded. The same year Percival used the L1 data cache that two threads share on a Pentium 4 core with Hyper-Threading, Intel's simultaneous multithreading, to read about 310 of the 512 bits of each exponent in an OpenSSL RSA private-key operation, enough to factor the modulus. Osvik, Shamir and Tromer developed Prime+Probe at the same time. Flush+Reload followed in 2014: Yarom and Falkner extended a 2011 technique of Gullasch, Bangerter and Krenn, which ran on one time-shared core, to work across cores and virtual machines.

What speculation changed was the sender. Before 2018 an attacker saw only the lines a victim touched in its normal work, so only code whose memory accesses depended on a secret leaked it, and the standard defence was constant-time code, whose branches and memory accesses do not depend on secrets. In a transient execution attack, transient instructions touch a line chosen by the secret, so a victim leaks even if all its code is constant-time. The Meltdown authors describe the change as going from "64-bytes every few hundred cycles for cache attacks" to "an arbitrary granularity, allowing an attacker to read every single bit", and Kocher and colleagues list "countermeasures to cache timing and side-channel attacks" among the security mechanisms whose assumptions speculative execution violates.

The same leak appears wherever a shared cache answers faster for recently used data; a language-model API that caches prompt prefixes is one instance, described under [prompt caching](/wiki/ai/prompt-caching#a-cache-can-be-observed-from-outside).

## Sources

- Yarom & Falkner, [Flush+Reload: A High Resolution, Low Noise, L3 Cache Side-Channel Attack](https://www.usenix.org/conference/usenixsecurity14/technical-sessions/presentation/yarom), 23rd USENIX Security Symposium (2014)
- Osvik, Shamir & Tromer, [Cache Attacks and Countermeasures: the Case of AES](https://doi.org/10.1007/11605805_1), Topics in Cryptology – CT-RSA 2006; read in the [extended version revised 2005-11-20](https://cs-people.bu.edu/tromer/papers/cache.pdf)
- Liu, Yarom, Ge, Heiser & Lee, [Last-Level Cache Side-Channel Attacks are Practical](https://doi.org/10.1109/SP.2015.43), IEEE Symposium on Security and Privacy (2015)
- Gruss, Spreitzer & Mangard, [Cache Template Attacks: Automating Attacks on Inclusive Last-Level Caches](https://www.usenix.org/conference/usenixsecurity15/technical-sessions/presentation/gruss), 24th USENIX Security Symposium (2015)
- Gruss, Maurice, Wagner & Mangard, [Flush+Flush: A Fast and Stealthy Cache Attack](https://doi.org/10.1007/978-3-319-40667-1_14), DIMVA 2016; read as [arXiv:1511.04594](https://arxiv.org/abs/1511.04594)
- VMware, [Security considerations and disallowing inter-Virtual Machine Transparent Page Sharing](https://knowledge.broadcom.com/external/article?legacyId=2080735), knowledge base article 2080735, now Broadcom article 318959
- Intel, instruction reference for [`rdtsc`](https://www.felixcloutier.com/x86/rdtsc) and [`rdtscp`](https://www.felixcloutier.com/x86/rdtscp), from Intel's Software Developer's Manual, Volume 2, as transcribed by Félix Cloutier (December 2023)
- Bernstein, [Cache-timing attacks on AES](https://cr.yp.to/antiforgery/cachetiming-20050414.pdf), preliminary version dated 2005-04-14
- Percival, [Cache missing for fun and profit](https://www.daemonology.net/papers/htt.pdf), BSDCan (2005)
- Kocher et al., [Spectre Attacks: Exploiting Speculative Execution](https://spectreattack.com/spectre.pdf), IEEE Symposium on Security and Privacy (2019)
- Lipp et al., [Meltdown: Reading Kernel Memory from User Space](https://meltdownattack.com/meltdown.pdf), 27th USENIX Security Symposium (2018)
- Schwarz, Schwarzl, Lipp & Gruss, [NetSpectre: Read Arbitrary Memory over Network](https://arxiv.org/abs/1807.10535), arXiv preprint (2018); published at ESORICS 2019 with Jon Masters as an added author
- Bhattacharyya et al., [SMoTherSpectre: Exploiting Speculative Execution through Port Contention](https://arxiv.org/abs/1903.01843), ACM CCS 2019
- Gras, Razavi, Bos & Giuffrida, [Translation Leak-aside Buffer: Defeating Cache Side-channel Protections with TLB Attacks](https://www.usenix.org/conference/usenixsecurity18/presentation/gras), 27th USENIX Security Symposium (2018)
- Wagner, [Mitigations landing for new class of timing attack](https://blog.mozilla.org/security/2018/01/03/mitigations-landing-new-class-timing-attack/), Mozilla Security Blog (3 January 2018)
- The Chromium Projects, [Mitigating Side-Channel Attacks](https://www.chromium.org/Home/chromium-security/ssca/)
- Archibald & Kitamura, [SharedArrayBuffer updates in Android Chrome 88 and Desktop Chrome 92](https://developer.chrome.com/blog/enabling-shared-array-buffer/), Chrome for Developers (2021, with later updates)
- MDN, [Firefox 79 release notes for developers](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/79), [Performance: now() method](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now) and [Window: crossOriginIsolated property](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated)
