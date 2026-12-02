---
title: "Spectre and Meltdown Mitigations"
weight: 40
---

A [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) or [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) mitigation is a change to the processor, its microcode (the processor's updatable internal firmware), the operating system, the compiler or the browser that breaks one step of a [transient execution attack](/wiki/cs/speculative-execution/transient-execution): the misprediction or fault that starts [speculative execution](/wiki/cs/speculative-execution) down a path that will be discarded, the predictor training that chooses that path, the secret's presence in memory the path can address, the internal buffers the secret passes through, or the cache-timing channel that carries it out. Each variant needs a different subset of these steps, so no single change stops them all; Canella et al.'s 2019 survey found that most defences, "including deployed ones, cannot fully mitigate all attack variants". A patched machine runs a stack of them, grouped below by what they act on.

## Stop speculation

The most direct defence is a barrier instruction that keeps later instructions from executing until everything before it, the branch included, has resolved. Intel and AMD recommend `lfence` on x86, and AMD's guidance places it between a bounds check and the load the check guards; on most AMD processor families it acts as a barrier only after the operating system sets a bit in a model-specific register, a privileged control register. On Arm the full barrier is `dsb` followed by `isb`, or the `sb` instruction on cores that implement it.

A barrier on both outcomes of every conditional branch "amounts to disabling branch prediction", as Kocher et al. note: in the measurements published with LLVM's speculative load hardening, full mitigation with `lfence` on Intel Haswell servers cost a microbenchmark suite 74.8 percent of its performance and a large server 62 percent of its queries per second. Barriers therefore go only where an audit finds a gadget, the victim code an attacker steers speculation into. Linux places them case by case, and its documentation gives "no guarantee that all possible attack vectors for Spectre variant 1 are covered". The Microsoft Visual C++ (MSVC) switch `/Qspectre`, off by default, has the compiler insert them where its analysis finds a bounds check that speculation could bypass, at a cost Microsoft says "appeared to be negligible in several sizable code bases"; Kocher et al. found that it "misses many vulnerable code patterns". Barriers answer Spectre variant 1, bounds check bypass.

The other approach turns one kind of speculation off. In [Speculative Store Bypass](/wiki/cs/speculative-execution/memory-disambiguation#speculative-store-bypass) (SSB), a load runs before an older store whose address is not yet known and can read a stale value; Speculative Store Bypass Disable (SSBD), a control added by microcode, makes such loads wait. Intel shipped it off by default and measured slowdowns of 2 to 8 percent with it on, in SYSmark and SPECint-rate runs on an 8th-generation Core desktop and a Skylake-based Xeon server. Linux on x86 enables it for a thread that asks through the `prctl` system call (`PR_SET_SPECULATION_CTRL`, `PR_SPEC_STORE_BYPASS`, `PR_SPEC_DISABLE`), or, after booting with `spec_store_bypass_disable=seccomp`, for every thread under a seccomp filter, Linux's system-call sandbox, unless the thread opts out. SSBD answers Spectre variant 4.

## Make the wrong path harmless

A mitigation can instead let the wrong path run and make sure its loads cannot reach the secret. Linux's `array_index_nospec(index, size)` returns an index "bounded to [0, size) even under cpu speculation conditions": it computes, with arithmetic rather than a branch, a mask that is all ones when the index is in range and zero when it is not, and masks the index with it. On the [bounds-check gadget](/wiki/cs/speculative-execution/transient-execution/spectre#variant-1-bounds-check-bypass) walked through on the Spectre page, it is one line inside the check, before `array1[x]` is read:

```c
x = array_index_nospec(x, array1_size);
```

On the wrong path with an out-of-range `x`, the load reads `array1[0]`, which the check allows, so nothing secret reaches the probe array, the array whose cache state the attacker reads. Because Arm permits processors to predict data values, both Arm's recommended bounds-check sequence and the arm64 kernel's mask end with `csdb`, a barrier that keeps later instructions from using predicted condition flags or data values. Each use costs a few instructions, but the uses still have to be found.

Speculative load hardening (SLH), described by Chandler Carruth in LLVM's design document, removes the search by hardening loads throughout a program. The compiler keeps a predicate in a register, set to all ones by a branch-free conditional move after any mispredicted branch, and masks load addresses with it, so a load on the wrong path cannot be aimed at a secret. Clang enables it with `-mspeculative-load-hardening`. On the same Haswell servers it cost 36.4 and 29 percent where `lfence` cost 74.8 and 62, and the document expects 10 to 50 percent overhead, "with most large applications seeing a 30% overhead or less". Masking and SLH answer Spectre variant 1; SLH leaves indirect branches to retpolines.

## Keep predictors from being steered

Spectre variant 2, branch target injection, attacks indirect branches: jumps and calls whose target is read from a register or memory at run time. The attacker trains the [branch target buffer](/wiki/cs/speculative-execution/branch-prediction#the-branch-target-buffer) (BTB), the table that predicts where an indirect branch goes, so that the victim's indirect branch speculatively jumps to a gadget. The defences keep the victim's indirect branches off the BTB, or keep one privilege level (user or kernel mode), process or hardware thread from training entries another uses; a hardware thread is one of the instruction streams a core runs at once under simultaneous multithreading (SMT).

Retpoline, which Google described on 4 January 2018 with the construction in an article by Paul Turner, turns each indirect branch into a return, and returns are predicted from the return stack buffer (RSB), a small hardware stack of the return addresses each `call` pushes. Turner's sequence replaces `jmp *%r11`:

```asm
    call set_up_target    # pushes capture_spec on the stack and in the RSB
capture_spec:             # reached only by speculation
    pause
    jmp capture_spec
set_up_target:
    mov %r11, (%rsp)      # overwrite the return address on the stack
    ret                   # predicted to capture_spec, retires to *%r11
```

The `ret` is predicted to `capture_spec`, so speculation spins in the loop until the `ret` [retires](/wiki/cs/speculative-execution/out-of-order-execution#the-reorder-buffer), making its result architecturally visible; the processor then flushes the loop, discarding its instructions, and continues at the address on the stack. The branch is never predicted, which is the cost: Turner's microbenchmarks on Intel processors put the sequence "within cycles of a native indirect branch (with branch prediction hardware explicitly disabled)", and Google reported "negligible impact on performance" on its own systems.

Microcode updates added three controls to Intel and AMD processors. Indirect Branch Restricted Speculation (IBRS), a bit in the `IA32_SPEC_CTRL` register, keeps kernel indirect branches from being steered by user-mode training. In its original form it has to be written on every kernel entry, and in 2018 it "was considered too expensive to use in practice", as the authors of the later [Retbleed](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) attack put it. Enhanced IBRS, on later processors, is set once at boot, and Intel and the Linux documentation both prefer it to retpoline; AMD's equivalent is Automatic IBRS. The Indirect Branch Predictor Barrier (IBPB) is a command after which code that ran earlier on the same logical CPU can no longer control indirect-branch predictions, and Single Thread Indirect Branch Predictors (STIBP) keeps the other hardware thread of a core from steering predictions. Both "may impact performance", and between user processes Linux by default uses them only around processes that ask for them through `prctl`. Kocher et al. put the cost of these controls at "a few percent to a factor of 4 or more", depending on how widely they are applied and on the hardware and microcode.

Retpoline holds only while returns are predicted from the RSB alone. On Intel's Skylake-generation processors an empty RSB can fall back to the BTB, so Linux refills it with harmless entries on context switches and on exits from guest virtual machines, which also clears entries a previous process poisoned. Retbleed, published in 2022, steered returns anyway and leaked kernel memory on an Intel Coffee Lake and an AMD Zen 2. Linux's default on affected Intel processors that lack enhanced IBRS then became IBRS, which cost 20.25 percent on the Retbleed authors' Coffee Lake in multithreaded Unixbench runs, and on AMD it routes every kernel return through one safe return.

Enhanced IBRS keeps predictor entries apart between user and kernel mode, but not the branch history buffer (BHB), a record of recent branches that influences which entry an indirect branch uses. [Branch History Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) (BHI), published in 2022, shapes that history from user mode so that a kernel indirect branch picks an entry the attacker chose. Newer Intel processors add `BHI_DIS_S`, bit 10 of `IA32_SPEC_CTRL`, which keeps user-mode history out of kernel-mode predictions; on older ones Linux overwrites the history with a loop of branches on kernel entry.

## Take the secret out of reach

Meltdown reads kernel memory because the kernel is mapped, supervisor-only, into every process's address space, and on affected processors a faulting load passes its data to transient instructions, ones that execute but never retire, before the fault is raised. Kernel page-table isolation (KPTI) gives each process two sets of page tables, the structures that translate virtual addresses and mark which pages only the kernel may touch: the full set for kernel mode, and a user-mode set that maps only what entering and leaving the kernel needs. The kernel switches sets on every system call, interrupt and exception. KPTI is Linux's version of Gruss et al.'s 2017 KAISER design; Windows calls its own kernel virtual address shadow.

Writing the page-table base register, `CR3`, takes "on the order of a hundred cycles". Each switch also empties the translation lookaside buffer (TLB), the processor's cache of address translations, unless the processor has process-context identifiers (PCID), which let the kernel switch page tables without emptying it. KAISER's authors measured 0.28 percent average overhead on three benchmark suites, PostgreSQL's pgbench among them, on a Core i7-6700K. The cost grows with the rate of kernel entries: Brendan Gregg, testing Linux 4.14 on Amazon cloud instances, found about 2 percent at 50,000 system calls per second per CPU and 5 percent for a MySQL benchmark making 75,000. KPTI answers Meltdown only.

Spectre needs no kernel mapping: a gadget reads whatever its own process can address, so a JavaScript engine's bounds checks cannot protect one site's data from another site's script in the same process. Site isolation, described by Reis, Moshchuk and Oskov from its rollout in Chrome, locks each renderer process, the one that runs a page's HTML and JavaScript, to a single site and filters cross-site data out of it. On Chrome 69 users' Windows machines in October 2018 it raised total browser memory use by 9 to 13 percent and the time until a page first shows content by at most 2.25 percent.

## Clear or stop sharing buffers

The Microarchitectural Data Sampling attacks and L1 Terminal Fault, Meltdown-type relatives covered on the [Meltdown page](/wiki/cs/speculative-execution/transient-execution/meltdown#meltdown-type-relatives), read stale data left in structures that every program on a core uses: the store buffer, fill buffers and load ports, which hold data moving between the core and its caches, and the first-level data cache. For Microarchitectural Data Sampling, microcode makes the "otherwise unused and obsolete" `verw` instruction clear those buffers, and Linux executes it on every return to user space and before entering a guest. For L1 Terminal Fault, Linux protects itself from user programs with page table entry (PTE) inversion, which keeps entries for absent pages from pointing at cacheable memory and costs nothing, and a hypervisor clears the first-level data cache before entering a guest, by default except after exits that ran only audited code; Linux's documentation reports slowdowns of 1 to 50 percent from that clearing, depending on how often the guest exits.

Neither step stops the core's other hardware thread, which shares most of these structures while they are in use. Linux's documentation calls disabling SMT "the only full mitigation" of attacks across threads, at the price of one logical CPU per core instead of two; Apple measured "as much as a 40 percent reduction in performance" on Macs with SMT off in May 2019, in tests including multithreaded workloads. Linux's default, `mitigations=auto`, is to "Mitigate all CPU vulnerabilities, but leave SMT enabled, even if it's vulnerable"; `mitigations=auto,nosmt` disables SMT where needed. Core scheduling, which lets only tasks from one trusted group share a core, mitigates "some (not all)" cross-thread attacks.

## Weaken the timing channel

Every attack above ends by timing loads on a [cache side channel](/wiki/cs/speculative-execution/transient-execution/cache-side-channels#the-clock), so browsers, which run code from every page they open, also degraded the clock: in January 2018 they coarsened `performance.now()`, Firefox to 20 microseconds, and disabled `SharedArrayBuffer`, shared memory from which a script can build its own timer. Since Chrome 92, a desktop page gets `SharedArrayBuffer` only if it is cross-origin isolated: it sends the response headers `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, and the browser then loads no cross-origin content into it that has not agreed to be loaded. Such pages also get timers as fine as 5 microseconds, against 100 for other pages. The cost is that shared memory, which WebAssembly threads need, is withheld from every other page. Against attacks from JavaScript, Kocher et al. note, coarse clocks force more averaging and so lower the leak rate, but do not "guarantee that attacks are not possible".

## Fixed in silicon

Meltdown is a defect of particular designs, and later designs dropped it. Of the delayed permission fault it needs, AMD's guidance says: "No AMD processor has been designed with this behavior". Intel processors that set the capability bit `RDCL_NO` in the `IA32_ARCH_CAPABILITIES` register are unaffected by Meltdown and L1 Terminal Fault, which Canella et al. date from Whiskey Lake onwards. AMD processors, and Intel processors that set `MDS_NO`, are unaffected by Microarchitectural Data Sampling, and Arm says Meltdown affects "some, but not all, Arm implementations". On those processors Linux reports `Not affected` and skips the mitigation, so KPTI, for one, stays off.

For Spectre, hardware brought new controls rather than immunity. Intel announced in March 2018 that it had "redesigned parts of the processor to introduce new levels of protection through partitioning" against variants 2 and 3, starting with Cascade Lake Xeon and 8th-generation Core processors expected in the second half of that year, and that "Variant 1 will continue to be addressed via software mitigations". Against variant 2, later processors offer modes the operating system must switch on, such as enhanced IBRS and `BHI_DIS_S`, and Branch History Injection showed that the first still let branch history cross privilege levels.

## What it costs

The costs concentrate in two places. Defences at the boundary between user programs and the kernel, such as page-table isolation, buffer clearing and IBRS, are paid on every system call, interrupt and context switch, so they fall hardest on programs that cross it often: Gregg put KPTI's overhead at "anything from 1% to over 800%" depending on the system-call rate, page-fault rate and working set, and named proxies and databases among the high-rate applications. Compiler defences are paid per branch: retpoline on every indirect branch, which Turner warns are frequent in calls through shared libraries, and SLH on every conditional branch and load. Microsoft's January 2018 assessment for Windows called the variant 1 and 3 mitigations' impact "minimal" and found variant 2's larger: "single-digit slowdowns" for Windows 10 on Skylake-era and newer processors, more on older processors and on Windows 7 and 8, which make "more user-kernel transitions", and "a more significant performance impact" on Windows Server, especially for I/O-intensive applications.

## Check a machine

### Linux

The kernel reports each vulnerability in a file under `/sys/devices/system/cpu/vulnerabilities/`, and `grep .` prints the files with their names:

```bash
grep . /sys/devices/system/cpu/vulnerabilities/*
```

The documented values are `Not affected`, `Vulnerable`, and `Mitigation:` followed by the defence in use. Example lines, with strings from the kernel documentation:

```text
/sys/devices/system/cpu/vulnerabilities/meltdown:Not affected
/sys/devices/system/cpu/vulnerabilities/mds:Not affected
/sys/devices/system/cpu/vulnerabilities/spectre_v1:Mitigation: usercopy/swapgs barriers and __user pointer sanitization
```

On an Intel processor affected by Microarchitectural Data Sampling with SMT on, the `mds` line reads `Mitigation: Clear CPU buffers; SMT vulnerable` instead: `verw` runs on each return to user space, but a sibling thread could still sample the buffers. The `spectre_v2` line names the indirect-branch defence, then the IBPB, STIBP, RSB-filling and BHI states.

### Windows

Microsoft's SpeculationControl PowerShell module reports, for each issue, whether the hardware supports the mitigation and whether Windows has it enabled. Microsoft's instructions relax the execution policy only while it runs:

```powershell
Install-Module SpeculationControl
$SaveExecutionPolicy = Get-ExecutionPolicy
Set-ExecutionPolicy RemoteSigned -Scope Currentuser
Import-Module SpeculationControl
Get-SpeculationControlSettings
Set-ExecutionPolicy $SaveExecutionPolicy -Scope Currentuser
```

In its report, `kernel VA shadow` is Windows' page-table isolation.

### Turning mitigations off

Booting Linux with `mitigations=off` disables "all optional CPU mitigations": on x86 it equals `nopti`, `nospectre_v1`, `nospectre_v2`, `spec_store_bypass_disable=off`, `mds=off`, `l1tf=off` and every other per-vulnerability switch. PTE inversion stays, since it "cannot be controlled", and defences compiled into programs or built into browsers are untouched.

The kernel documentation says when that is safe: "If all userspace applications are from trusted sources and do not execute externally supplied untrusted code, then the mitigations can be disabled." That fits a dedicated build or compute node running only its owner's code, and not a shared host, a hypervisor for other people's virtual machines or a server running customers' code. A desktop's browser runs code from every page it opens, though the kernel's attack-vector documentation notes that the vulnerabilities Linux mitigates "have generally not been shown to be exploitable from browser-based sandboxes". Since Linux 6.17, x86 kernels can instead drop defences per attack vector: `mitigations=auto,no_user_kernel` keeps those between processes and around virtual machines and drops those that protect the kernel from local programs.

## Sources

- Kocher et al., [Spectre Attacks: Exploiting Speculative Execution](https://spectreattack.com/spectre.pdf), IEEE Symposium on Security and Privacy (2019)
- Canella, Van Bulck, Schwarz, Lipp, von Berg, Ortner, Piessens, Evtyushkin & Gruss, [A Systematic Evaluation of Transient Execution Attacks and Defenses](https://www.usenix.org/system/files/sec19-canella.pdf), 28th USENIX Security Symposium (2019)
- Wikner & Razavi, [Retbleed: Arbitrary Speculative Code Execution with Return Instructions](https://comsec.ethz.ch/wp-content/files/retbleed_sec22.pdf), 31st USENIX Security Symposium (2022)
- Gruss, Lipp, Schwarz, Fellner, Maurice & Mangard, [KASLR is Dead: Long Live KASLR](https://gruss.cc/files/kaiser.pdf), Engineering Secure Software and Systems, ESSoS 2017: the KAISER paper, written to protect kernel address space layout randomization
- Reis, Moshchuk & Oskov, [Site Isolation: Process Separation for Web Sites within the Browser](https://www.usenix.org/system/files/sec19-reis.pdf), 28th USENIX Security Symposium (2019)
- Turner, [Retpoline: a software construct for preventing branch-target-injection](https://support.google.com/faqs/answer/7625886), Google
- Google, [More details about mitigations for the CPU Speculative Execution issue](https://security.googleblog.com/2018/01/more-details-about-mitigations-for-cpu_4.html), Google Security Blog (4 January 2018)
- Carruth, [Speculative Load Hardening](https://llvm.org/docs/SpeculativeLoadHardening.html), LLVM documentation
- LLVM Project, [Clang command line argument reference](https://clang.llvm.org/docs/ClangCommandLineReference.html) and [Attributes in Clang](https://clang.llvm.org/docs/AttributeReference.html) (`speculative_load_hardening`)
- Microsoft, [/Qspectre](https://learn.microsoft.com/en-us/cpp/build/reference/qspectre), Microsoft Learn
- Microsoft, [Understanding the performance impact of Spectre and Meltdown mitigations on Windows Systems](https://www.microsoft.com/en-us/security/blog/2018/01/09/understanding-the-performance-impact-of-spectre-and-meltdown-mitigations-on-windows-systems/), Microsoft Security Blog (9 January 2018)
- Microsoft, [Understanding Get-SpeculationControlSettings PowerShell script output](https://support.microsoft.com/en-us/topic/understanding-get-speculationcontrolsettings-powershell-script-output-fd70a80a-a63f-e539-cda5-5be4c9e67c04), KB4074629
- Intel, [Retpoline: A Branch Target Injection Mitigation](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/retpoline-branch-target-injection-mitigation.html) (updated 2022)
- Intel, [Indirect Branch Restricted Speculation](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/indirect-branch-restricted-speculation.html), [Indirect Branch Predictor Barrier](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/indirect-branch-predictor-barrier.html) and [Single Thread Indirect Branch Predictors](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/single-thread-indirect-branch-predictors.html)
- Intel, [Branch History Injection and Intra-mode Branch Target Injection](https://www.intel.com/content/www/us/en/developer/articles/technical/software-security-guidance/technical-documentation/branch-history-injection.html) (updated 2025)
- Krzanich, [Advancing Security at the Silicon Level](https://web.archive.org/web/20180316/https://newsroom.intel.com/editorials/advancing-security-silicon-level/), Intel Newsroom (15 March 2018, archived)
- Culbertson, [Addressing New Research for Side-Channel Analysis](https://web.archive.org/web/20180522/https://newsroom.intel.com/editorials/addressing-new-research-for-side-channel-analysis/), Intel Newsroom (21 May 2018, archived)
- AMD, [Software Techniques for Managing Speculation on AMD Processors](https://www.amd.com/content/dam/amd/en/documents/resources/software-techniques-for-managing-speculation.pdf), white paper revision 3.8.22 (2022)
- Arm, [Cache Speculation Side-channels](https://documentation-service.arm.com/static/61f904cafa8173727a1b7286), whitepaper version 2.5 (June 2020)
- Apple, [How to enable full mitigation for Microarchitectural Data Sampling vulnerabilities](https://support.apple.com/en-us/HT210108), Apple Support
- Gregg, [KPTI/KAISER Meltdown Initial Performance Regressions](https://www.brendangregg.com/blog/2018-02-09/kpti-kaiser-meltdown-performance.html) (9 February 2018)
- Wagner, [Mitigations landing for new class of timing attack](https://blog.mozilla.org/security/2018/01/03/mitigations-landing-new-class-timing-attack/), Mozilla Security Blog (3 January 2018)
- Kitamura, [Making your website "cross-origin isolated" using COOP and COEP](https://web.dev/articles/coop-coep), web.dev (2020, updated 2022), on the Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy headers
- Linux kernel documentation: [Spectre Side Channels](https://docs.kernel.org/admin-guide/hw-vuln/spectre.html), [Microarchitectural Data Sampling](https://docs.kernel.org/admin-guide/hw-vuln/mds.html), [L1 Terminal Fault](https://docs.kernel.org/admin-guide/hw-vuln/l1tf.html), [RSB-related mitigations](https://docs.kernel.org/admin-guide/hw-vuln/rsb.html), [Core Scheduling](https://docs.kernel.org/admin-guide/hw-vuln/core-scheduling.html), [Attack Vector Controls](https://docs.kernel.org/admin-guide/hw-vuln/attack_vector_controls.html), the x86 [Microarchitectural Data Sampling mitigation](https://docs.kernel.org/arch/x86/mds.html) and [Page Table Isolation (PTI)](https://docs.kernel.org/arch/x86/pti.html), [Speculation](https://docs.kernel.org/staging/speculation.html), [Speculation Control](https://docs.kernel.org/userspace-api/spec_ctrl.html), the [kernel's command-line parameters](https://docs.kernel.org/admin-guide/kernel-parameters.html) and the [sysfs CPU interface](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/Documentation/ABI/testing/sysfs-devices-system-cpu)
- Linux kernel source: [include/linux/nospec.h](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/include/linux/nospec.h), [arch/arm64/include/asm/barrier.h](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/include/asm/barrier.h) and [arch/x86/kernel/cpu/bugs.c](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/x86/kernel/cpu/bugs.c)
