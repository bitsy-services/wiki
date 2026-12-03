---
title: "Meltdown"
weight: 30
---

Meltdown is an attack in which an ordinary user program reads the kernel's memory, and through it most or all of the machine's physical memory, without exploiting any software bug. On an affected processor, a load from a kernel address does fault, but the fault takes effect only when the load retires: the step, taken in program order, at which an instruction's result becomes visible in registers and memory. Until then the loaded byte is handed to the instructions that follow, which the processor has already started as part of [speculative execution](/wiki/cs/speculative-execution): running instructions before it has computed whether they are needed, here past a load that may fault. Those instructions never retire, but they use the byte to choose which slot to read in a probe array, an array with one 4,096-byte slot, a page, for each possible byte value. The cache line they read stays in the cache after their results are discarded, so timing a read of each slot reveals which one was touched, and with it the byte.

Meltdown was disclosed on 3 January 2018, the same day as [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre), and published by Moritz Lipp and eleven co-authors at the USENIX Security Symposium that August. Jann Horn of Google Project Zero, one of several authors who found it independently, reported it to the processor vendors before the end of July 2017. Its identifier is CVE-2017-5754; Project Zero, Intel and AMD call it variant 3 or rogue data cache load.

## Why the kernel was in every address space

A process sees memory through page tables, which translate each virtual address into a physical one and record what may be done with each page. Before Meltdown, the major operating systems mapped the kernel into every process's page tables and cleared the user-accessible bit in the entries for kernel pages, so those pages could be used only while the processor ran at the kernel's privilege level, the mode reserved for operating system code. A system call or an interrupt could then enter the kernel without switching page tables, a switch whose cost the fix below has to pay. The Meltdown paper describes isolation through this permission bit as "considered secure and recommended by the hardware vendors".

The kernel's part of the address space also maps physical memory, so that the kernel can read and fill user pages. Linux and macOS map all of it as one linear range, the direct-physical map, and Windows maps a large fraction of it. Reading kernel addresses therefore means reading physical memory, including other processes' pages.

## The attack

The core of the attack is Listing 2 of the paper, in x86 assembly. Register `rcx` holds the kernel address to read and `rbx` the address of the probe array:

```asm
; rcx = kernel address, rbx = probe array
xor rax, rax
retry:
mov al, byte [rcx]
shl rax, 0xc
jz retry
mov rbx, qword [rbx + rax]
```

`mov al, byte [rcx]` loads one byte from the kernel address into the low byte of `rax`. The address translates to real memory, because the kernel is mapped; only the permission is wrong. On an [out-of-order](/wiki/cs/speculative-execution/out-of-order-execution) core, which executes each instruction as soon as its inputs are ready rather than in program order, the instructions after the load are already waiting for its result. The paper describes the permission check as running in parallel with the address translation, with the exception handled only when the load retires. Project Zero's post, summarising Anders Fogh's July 2017 blog post, suggests why: the check "might not be on the critical path" for reading the data, and may only mark the load as faulting in the [reorder buffer](/wiki/cs/speculative-execution/out-of-order-execution#the-reorder-buffer), the queue that holds in-flight instructions until they retire.

`shl rax, 0xc` multiplies the byte by 4,096, the page size, and `mov rbx, qword [rbx + rax]` reads the probe array at that offset. The read brings one cache line of that slot into the cache; a cache line is the fixed-size block in which the cache holds memory. The shift and the read are [transient instructions](/wiki/cs/speculative-execution/transient-execution#transient-instructions): they execute but never retire. When the load reaches retirement, the processor raises the exception and flushes every instruction after it, so no register keeps the byte. The cache line stays.

The attacker reads the byte back with Flush+Reload, a [cache side channel](/wiki/cs/cache-side-channels#flushreload). It evicts the probe array from the cache with `clflush` before the run, then times a read of the first line of each of the 256 slots; the one slot served quickly from the cache has the byte's value as its number.

The transient instructions race the exception. The paper found that the race is often lost and that a lost race reads the value 0, so the listing retries on zero (`jz retry`) and the attacker reads a probe with no fast slot as a 0. Repeating the sequence for each address reads memory a byte at a time. On Linux, kernel address space layout randomization (KASLR) puts the direct-physical map at a random offset within a 40-bit range at boot; with at least 8 GB of memory, testing in 8 GB steps finds it within 128 tries, a matter of seconds.

### Surviving the fault

A user program that touches a kernel page is normally killed, and the paper gets around this in two ways. It can let the fault happen, in a forked child that crashes while the parent measures the cache or under a signal handler that catches it. Or it can suppress the fault with Intel's Transactional Synchronization Extensions (TSX), which run a group of instructions as a hardware transaction that takes effect as a whole or is rolled back: a fault inside one aborts the transaction without an exception, and the cache line touched inside it stays cached. The paper's speed measurements all use TSX, because suppressing the exception "is significantly faster than trapping into the kernel". The load can also sit behind a [mispredicted branch](/wiki/cs/speculative-execution/branch-prediction), one whose direction the processor guesses wrong, so that it runs only on the wrong path and never faults.

## What it reads and how fast

The paper read kernel memory on Linux, Windows 10 and Android, and in cloud virtual machines. From a Docker or OpenVZ container, which shares the host's kernel, the attack can read every other container on the host; the authors verified this on another user's container under their control. One dump from a Core i7-6700K running Ubuntu 16.10 shows passwords saved in Firefox 56.

The rate depends on where the secret sits. With the data in the L1 data cache, the paper measured up to 582 KB/s on a Core i7-8700K (a mean of 552.4 KB/s over 10 runs of 10 seconds) at an error rate as low as 0.003%, and 569 KB/s on a Core i7-6700K. With the data in the L3 cache but not in L1, the i7-6700K read 12.4 KB/s. Uncached data came through at under 10 bytes per second on most systems, which two prefetching tricks raised to 3.2 KB/s. Every rate was measured sending one bit per run: timing the probe takes almost all of the time, so the transient code shifts and masks the byte down to one bit, and the attacker times one cache line instead of 256.

Intel's guidance says that on some implementations the faulting load passes data on only "if the data is resident in the lowest level data cache (L1)". The authors also read data that was not in the attacking core's L1 cache, more slowly. They even read memory marked uncacheable, provided a legitimate load of it ran on the same core, and suspected that the value was served from the line fill buffers, internal buffers that track outstanding memory requests. Two of the 2019 [Microarchitectural Data Sampling](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#microarchitectural-data-sampling) attacks, Rogue In-Flight Data Load (RIDL) and ZombieLoad, read those buffers directly.

## Which processors were affected

The paper calls "modern Intel microarchitectures since 2010" affected, and it reproduced the attack on every Intel processor it lists, from a Celeron G540 to a Core i7-8700K. The vendors' own statements:

- **Intel** lists rogue data cache load in its table of affected processors as needing the software fix on generations such as Skylake and Kaby Lake, and as not affecting Cascade Lake, the later steppings (silicon revisions) of Coffee Lake, Whiskey Lake and Amber Lake, or the families after them; earlier steppings sold under the Whiskey Lake and Amber Lake names still need the software fix. A processor with the hardware fix sets bit 0 of its `IA32_ARCH_CAPABILITIES` register, a bit Intel names `RDCL_NO`.
- **Arm**, in January 2018, named the Cortex-A75 as its only core affected by variant 3, and the Cortex-A15, A57 and A72 as affected by a related variant, 3a, in which the transient read targets a protected system register instead of memory. Its current bulletin also marks the Cortex-A510 and the Cortex-A520 before revision r0p2 for variant 3; Linux describes their errata as "a speculatively executed unprivileged load might leak data from a privileged level via a cache side channel". Cores that Arm's licensees design themselves are not on these lists: the paper ran Meltdown on Samsung's own Exynos M1 cores in a Galaxy S7 phone, though not on the same phone's Arm Cortex-A53 cores.
- **IBM** covered CVE-2017-5754 in its advisory for the Power family and shipped firmware patches for Power7+, Power8 and Power9. The Linux patch for these processors explains why a different fix works there: "the first load must hit in the L1, because before the load is sent to the L2 the permission check is performed." Clearing the L1 data cache on every return to user mode leaves nothing for the load to deliver.
- **AMD** listed "Zero AMD vulnerability due to AMD architecture differences" for variant 3. The Linux patch with which an AMD engineer exempted AMD processors from the kernel's Meltdown fix names the difference: "The AMD microarchitecture does not allow memory references, including speculative references, that access higher privileged data when running in a lesser privileged mode when that access would result in a page fault."

## The fix

The software fix takes the secret out of reach: each process gets a second set of page tables for user mode, which keep only the kernel code and data needed to enter and leave the kernel. The kernel switches to its full set on every system call, interrupt and exception, and back on the way out, so while user code runs, kernel addresses do not translate and the load has nothing to deliver. The design is KAISER, which Daniel Gruss and colleagues published in 2017 to protect KASLR and which the Meltdown paper found "indeed prevents Meltdown". Windows, Linux and macOS each shipped a variant during the disclosure window; Linux's is kernel page-table isolation (KPTI), and Windows' is kernel virtual address shadow. Every kernel entry and exit pays for the switch, so programs that enter the kernel often pay most; the mitigations page [gives the figures](/wiki/cs/speculative-execution/transient-execution/mitigations#take-the-secret-out-of-reach).

In hardware, the fix withholds the data: AMD's processors never forwarded it from a user-mode load of kernel memory, and Intel's that report `RDCL_NO` forward a zero in its place, so Linux leaves the isolation off on both. Neither design stops every [Meltdown-type attack](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks), one that, like Meltdown, reads data through transient instructions after a fault. The 2019 Microarchitectural Data Sampling attacks read other buffers on Intel processors that report `RDCL_NO`; Canella and colleagues ran a Meltdown-type attack on an AMD Ryzen Threadripper through the exception that the 32-bit x86 `bound` instruction raises on an out-of-range array index; and a variant of [Load Value Injection](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks#load-value-injection) injects the zero that Intel's design forwards into a victim's transient execution.

## Meltdown-type relatives

Meltdown began what the ZombieLoad authors call "an entirely new class of fault-driven transient-execution attacks": Foreshadow and L1 Terminal Fault (2018), the Microarchitectural Data Sampling attacks (2019), Load Value Injection (2020) and Downfall (2023). In most of them, a load that faults or needs a microcode assist, a slow path run in microcode (the processor's updatable internal firmware), passes data to transient instructions before they are flushed. [Meltdown-Type Attacks](/wiki/cs/speculative-execution/transient-execution/meltdown-type-attacks) covers each, with the defences that stop it.

## Meltdown and Spectre

Spectre, disclosed the same day, breaks something different. In Meltdown the attacker's own code reads data it has no permission to read, and the flaw is a permission check that takes effect too late, so withholding the data in hardware or unmapping it in software removes the attack. In Spectre a mistrained predictor steers the victim's own code down a wrong path, and that code reads data the victim is allowed to read, so no permission check fails anywhere. The Meltdown paper notes that the hardware changes it proposes "only prevent Meltdown, and not the class of Spectre attacks", that Spectre's countermeasures "do not affect Meltdown", and that page table isolation does not mitigate Spectre.

## Sources

- Moritz Lipp et al., [Meltdown: Reading Kernel Memory from User Space](https://www.usenix.org/system/files/conference/usenixsecurity18/sec18-lipp.pdf), 27th USENIX Security Symposium, 2018, pp. 973–990
- Jann Horn, [Reading privileged memory with a side-channel](https://googleprojectzero.blogspot.com/2018/01/reading-privileged-memory-with-side.html), Google Project Zero, 3 January 2018
- Anders Fogh, [Negative Result: Reading Kernel Memory From User Mode](https://cyber.wtf/2017/07/28/negative-result-reading-kernel-memory-from-user-mode/), cyber.wtf, 28 July 2017
- [CVE-2017-5754](https://www.cve.org/CVERecord?id=CVE-2017-5754), CVE record, assigned by Intel, published 4 January 2018
- Daniel Gruss et al., [KASLR is Dead: Long Live KASLR](https://gruss.cc/files/kaiser.pdf), Engineering Secure Software and Systems (ESSoS), Springer, 2017
- Linux kernel documentation, [`Documentation/arch/x86/pti.rst`](https://github.com/torvalds/linux/blob/master/Documentation/arch/x86/pti.rst), and the kernel source [`arch/x86/kernel/cpu/common.c`](https://github.com/torvalds/linux/blob/master/arch/x86/kernel/cpu/common.c), [`arch/x86/mm/pti.c`](https://github.com/torvalds/linux/blob/master/arch/x86/mm/pti.c) and [`arch/arm64/Kconfig`](https://github.com/torvalds/linux/blob/master/arch/arm64/Kconfig) (errata 2966298 and 3117295), read 2 December 2026
- Tom Lendacky, Linux kernel commit [`694d99d40972`](https://github.com/torvalds/linux/commit/694d99d40972f12e59a3696effee8a376b79d7c8), `x86/cpu, x86/pti: Do not enable PTI on AMD processors`, 26 December 2017
- Michael Ellerman and Nicholas Piggin, Linux kernel commit [`aa8a5e0062ac`](https://github.com/torvalds/linux/commit/aa8a5e0062ac940f7659394f4817c948dc8c0667), `powerpc/64s: Add support for RFI flush of L1-D cache`, 10 January 2018
- Intel, [Rogue Data Cache Load](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/advisory-guidance/rogue-data-cache-load.html), software security guidance, 3 January 2018; the [definition of `RDCL_NO`](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/cpuid-enumeration-and-architectural-msrs.html); and [Affected Processors: Guidance for Security Issues on Intel Processors](https://www.intel.com/content/www/us/en/developer/topic-technology/software-security-guidance/processors-affected-consolidated-product-cpu-model.html), the 2018–2021 tab as archived on 24 November 2026, with the [November 2024 version of the 2018–2021 tab](https://www.intel.com/content/dam/develop/public/us/en/include/software-security/affected-processors-2018tab-november2024.html)
- AMD, [An Update on AMD Processor Security](http://web.archive.org/web/20180105011407/https://www.amd.com/en/corporate/speculative-execution), January 2018, archived 5 January 2018
- Arm, [Arm Processor Security Update](http://web.archive.org/web/20180111004859/https://developer.arm.com/support/security-update), archived 11 January 2018, and Richard Grisenthwaite, [Cache Speculation Side-channels](http://web.archive.org/web/20180111004859/https://developer.arm.com/-/media/Files/pdf/Cache_Speculation_Side-channels.pdf?revision=966364ce-10aa-4580-8431-7e4ed42fb90b&la=en), Arm whitepaper, January 2018
- Arm, [Arm CPU Security Bulletin: Spectre/Meltdown](https://developer.arm.com/documentation/110280/latest), article 110280, version 3-1, 28 October 2026
- IBM, [security blog post on the potential impact on processors in the Power family](http://web.archive.org/web/20180202164134/https://www.ibm.com/blogs/psirt/potential-impact-processors-power-family/), 31 January 2018, archived 2 February 2018
- Brendan Gregg, [KPTI/KAISER Meltdown Initial Performance Regressions](https://www.brendangregg.com/blog/2018-02-09/kpti-kaiser-meltdown-performance.html), 9 February 2018
- Jo Van Bulck et al., [Foreshadow: Extracting the Keys to the Intel SGX Kingdom with Transient Out-of-Order Execution](https://foreshadowattack.eu/foreshadow.pdf), 27th USENIX Security Symposium, 2018
- Stephan van Schaik et al., [RIDL: Rogue In-Flight Data Load](https://www.ieee-security.org/TC/SP2019/papers/588.pdf), IEEE Symposium on Security and Privacy, 2019
- Claudio Canella et al., [Fallout: Leaking Data on Meltdown-resistant CPUs](https://mdsattacks.com/files/fallout.pdf), ACM Conference on Computer and Communications Security (CCS), 2019
- Michael Schwarz et al., [ZombieLoad: Cross-Privilege-Boundary Data Sampling](https://zombieloadattack.com/zombieload.pdf), ACM Conference on Computer and Communications Security (CCS), 2019
- Claudio Canella et al., [A Systematic Evaluation of Transient Execution Attacks and Defenses](https://www.usenix.org/conference/usenixsecurity19/presentation/canella), 28th USENIX Security Symposium, 2019
- Jo Van Bulck et al., [LVI: Hijacking Transient Execution through Microarchitectural Load Value Injection](https://lviattack.eu/lvi.pdf), IEEE Symposium on Security and Privacy, 2020
- Daniel Moghimi, [Downfall: Exploiting Speculative Data Gathering](https://www.usenix.org/system/files/usenixsecurity23-moghimi.pdf), 32nd USENIX Security Symposium, 2023
