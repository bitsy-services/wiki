---
title: "Out-of-Order Execution"
weight: 20
---

Out-of-order execution is a way of building a processor core so that each instruction runs as soon as its inputs are ready and an execution unit (an adder, a multiplier, a load unit) is free, rather than in the order the program lists them. The results still take effect in program order. Recent cores such as AMD's Zen 5 and Intel's Golden Cove do this with four structures behind the instruction decoder. A rename stage maps each register an instruction writes to a physical register, drawn from a pool larger than the set of registers the instruction set names. A scheduler holds each instruction until its operands are ready. A physical register file holds the results. A reorder buffer lists the instructions in program order and lets each one retire, or commit, only after every older instruction has retired; retiring is the step that makes a result part of the registers and memory the program can see. Each core sees its own loads and stores as if they had happened in program order, so a thread that shares no memory with other threads gets the same results as if it ran its instructions one at a time; what the reordering changes is how long they take. Other cores, though, can observe the thread's loads and stores in a different order from the program's, within limits set by each architecture's memory-ordering rules, so code that shares memory between threads uses memory barriers, instructions that impose an order between the accesses before them and those after.

The point is to keep working while a load waits for memory. Intel's figures for its Pentium M processor, as Ulrich Drepper listed them in 2007, are about 3 cycles for a load that finds its data in the first-level data cache and about 240 for one that has to go to main memory. An in-order core issues instructions (sends them to the execution units) in program order, so the first instruction that needs the missing value stops at the issue stage, and every younger instruction waits behind it whether it needs the value or not. An out-of-order core runs the ones that do not. The independent work in a stretch of code is its instruction-level parallelism, and an out-of-order core finds it while the program runs, including around cache misses that a compiler has difficulty predicting.

The same structures let a core run instructions past a branch whose direction it has only predicted, and throw them away if the prediction was wrong. That is one form of [speculative execution](/wiki/cs/speculative-execution): running instructions before the processor has computed the outcome that decides whether they should run. The discarded instructions can leave traces in the cache, which [transient execution attacks](/wiki/cs/speculative-execution/transient-execution) read.

## A sequence through the core

An instruction passes through a series of pipeline stages, sections of the core that each perform one step, such as decoding or executing, and work on different instructions in the same clock cycle. The reorder buffer works as a queue: instructions join it at its tail in program order and retire from its head. In an out-of-order core the stages fall into three bands:

```text
in program order          out of order                    in program order
fetch                     wait in the scheduler           retire from the head
decode                    execute once the operands         of the reorder buffer
rename                      and a unit are ready
enter the reorder         write the result to its
  buffer at its tail        physical register
```

Renaming rewrites the register names in each instruction. A source register becomes the physical register that will hold the newest value of that name, and a destination register becomes a free physical register. Before the five instructions below, the architectural registers r1 to r9 (the ones the instruction set names) map to physical registers p1 to p9, and p10 onward are free.

| # | Program order | After renaming | Waits for | Executes |
|---|---|---|---|---|
| 1 | `load r1, [r2]` | `load p10, [p2]` | nothing | first, and misses the cache |
| 2 | `add r3, r1, r4` | `add p11, p10, p4` | p10 | when the load's data arrives |
| 3 | `mul r5, r6, r7` | `mul p12, p6, p7` | nothing | at once |
| 4 | `sub r6, r8, r9` | `sub p13, p8, p9` | nothing | at once |
| 5 | `add r3, r6, r6` | `add p14, p13, p13` | p13 | right after 4 |

An in-order core would hold 3, 4 and 5 behind instruction 2, although none of them needs the load. Here 3 and 4 run at once, 5 runs as soon as 4 has written p13, and only 2 waits. When the load's data arrives, 1 and then 2 finish. They still retire in the order 1, 2, 3, 4, 5: the last three finished long before, but their entries wait in the reorder buffer until every older instruction has retired. The instructions in flight, from the oldest not yet retired to the newest renamed, are the core's instruction window: here, all five.

## Register renaming

Two instructions can depend on each other in three ways, named for the order of their accesses to a register. A read-after-write is a true dependence: instruction 2 needs the value instruction 1 loads. The other two come from reusing a name. In a write-after-read, a younger instruction overwrites a register that an older one has yet to read, as instruction 4 overwrites r6, which 3 reads. In a write-after-write, two instructions write the same register and the younger one's value has to be the one left behind, as when instructions 2 and 5 both write r3. An instruction set names few registers, 32 floating-point registers on the MIPS R10000 and 4 on the IBM System/360 Model 91, so code reuses them, and without renaming each reuse would hold the two instructions to program order.

Renaming gives each result a register of its own. The register alias table has one entry per architectural register, holding the number of the physical register that will contain its newest value, and a free list holds the physical registers not in use. For each instruction the rename stage looks up its sources in the table, takes a free register for its destination, and writes that register's number into the table. After instruction 5 in the example, the table maps r3 to p14, so later readers of r3 get 5's result; 2 writes p11, which nothing later reads, and 3 reads the old r6 in p6 while 4 writes p13. In the R10000 each physical register "is written exactly once after each assignment from the free list," and after renaming the core "determines dependencies simply by comparing physical-register numbers; it no longer must consider instruction order."

A physical register goes back on the free list when the next instruction that writes the same architectural register retires, because the program can no longer need the old value. Physical registers therefore outnumber architectural ones: they hold both the retired values and the results still waiting to retire. The R10000 had 64 physical integer registers behind 33 architectural ones, and AMD lists a 240-entry integer physical register file for Zen 5.

## Tomasulo's algorithm

In 1967 R. M. Tomasulo described a scheduler of this kind for the floating-point unit of the IBM System/360 Model 91. The unit had an adder with three reservation stations in front of it and a multiplier/divider with two. A reservation station holds one instruction and its two operands. An operand not yet computed is replaced by a four-bit tag naming its producer: another station, or the buffer that will receive the data from memory. When a unit finishes, its result goes out on a common data bus together with its tag; every station and register waiting for that tag copies the value, and a station "begins executing as soon as it has both operands." Because dependences only run from older instructions to younger ones, the instructions in flight form a [directed acyclic graph](/wiki/cs/dag), and the scheduler runs them in one of the graph's topological orders (orders that put every instruction after the ones it depends on); which one is decided at run time by when the operands arrive and a unit is free.

The tags also did the renaming. Issuing an instruction sets its destination register's tag to that instruction's station, which ensures that "only the most recent instruction will change the register." A load points its register at the buffer receiving the loaded data, so the instructions after it wait on that buffer rather than on whatever wrote the register before. Iterations of a loop that reuse one register can then overlap, which "obviates the need for loop doubling," the hand-rewriting of a loop body as two iterations in different registers. Tomasulo's worked example, a partial differential equation inner loop, needs 17 cycles per iteration without the common data bus, allowing 4 cycles for each multiply, 3 for each add and none for loads and stores; with it, 11.

## The reorder buffer

The Model 91 wrote results to its registers in whatever order its units finished, and it "produced imprecise interrupts under some circumstances, floating point exceptions, for example," as James E. Smith and Andrew R. Pleszkun noted in 1985. An interrupt is precise, in their definition, "if the saved process state corresponds with the sequential model of program execution where one instruction completes before the next begins": every instruction before the saved program counter has finished, and none after it has changed anything. Restarting a program after a page fault, the trap a memory access raises when its page is not in memory, depends on it.

One of the methods they proposed is the reorder buffer, a circular buffer with head and tail pointers. When an instruction finishes, its result and any exception it raised go into its entry, and the entry at the head retires, writing its result into the registers, once it has finished without an exception. If the head entry holds an exception, the buffer discards every entry behind it, and the program counter saved in the head entry is the precise one. In the example above, a fault on the load in instruction 1 would flush (discard) instructions 2 to 5, although three of them had already finished.

The R10000 keeps the discipline without storing results in the buffer. Its version, the active list, holds no data: results go straight into the physical register file, and each entry records which architectural register the instruction wrote and which physical register held that register's previous value.

## Crossing branches

Branches limit the window. The R10000 paper notes that "branch instructions occur frequently" and that the processor "cannot usually determine the branch direction until several or even many cycles after decoding the branch," so a core that waited for each branch would stop filling its window at every one. Out-of-order cores instead predict each branch's outcome, which is [branch prediction](/wiki/cs/speculative-execution/branch-prediction), and keep fetching, renaming and executing along the predicted path; the R10000 allowed up to four predicted branches to be unresolved at once. Loads raise the same question about older stores whose addresses are not yet known, and [memory disambiguation](/wiki/cs/speculative-execution/memory-disambiguation) covers how cores run them early anyway. The authors of the [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) paper use speculative execution "in a more restricted meaning, where it refers to an instruction sequence following a branch." This wiki uses the broader sense given at the top of this page, which besides instructions past a branch covers those after a load that may fault and loads run ahead of an older store whose address is not yet known.

## Undoing a wrong path

When a branch turns out to be mispredicted, every instruction younger than it is flushed, and the register alias table has to go back to its state at the branch, because renaming has already pointed architectural registers at physical registers written on the wrong path. In 1987 Hwu and Patt analysed checkpoint repair, returning the machine to a saved earlier state, for machines that combine out-of-order execution with branch prediction, and gave algorithms for it with "very little overhead in time and modest cost in hardware."

The R10000 keeps such copies. When it decodes a branch, it saves "complete copies of the integer and floating-point map tables" (its register alias tables) in a four-entry branch stack; on a misprediction it flushes the instructions fetched along the wrong path and restores the tables from the stack. Exceptions take a slower path: the processor walks back through the active list, restoring each flushed instruction's previous mapping four instructions per cycle and in reverse order, so that a register renamed twice gets back the mapping it had before both. The paper's reason for the difference is that "exceptions are much rarer than mispredicted branches."

## How big the window is

Every instruction in the window holds a reorder buffer entry, so the buffer's size caps how far past a stalled load the core can look for work. In the R10000, decoding "stops if the active list or a queue becomes full."

| Core | Described | Window |
|---|---|---|
| IBM System/360 Model 91, floating-point unit | Tomasulo, 1967 | "looking ahead" about eight instructions |
| MIPS R10000 | Yeager, 1996 | up to 32 active instructions |
| Intel Golden Cove | Intel, 2021 | 512-entry reorder buffer |
| AMD Zen 5 | AMD, 2024 | 448-entry reorder buffer with one hardware thread on the core, 224 entries per thread with two |

Hardware threads are the instruction streams a core runs at once under simultaneous multithreading. The two x86 cores count the internal operations their decoders turn x86 instructions into, rather than the instructions themselves. What the size buys is distance past a miss. The R10000's 32-instruction window was "large enough to hide most of the latency for refills from the secondary cache," its second and larger cache level, but could "hide only a fraction of main memory latency, which is typically much longer." A window also lets misses overlap: in the R10000, "refills begin early and up to four refills proceed in parallel while the processor executes other instructions."

## Faults are taken at retirement

A load from an address that the page tables (the per-process tables that map virtual addresses to physical memory and record each page's permissions) mark as kernel-only does not trap when it executes. The fault is recorded with the instruction and acted on at retirement, when the core flushes every younger instruction and jumps to the operating system's exception handler. Until then, younger instructions may already have executed. On the processors the Meltdown paper found vulnerable, they could compute with the value the forbidden load returned: "the load to the unprivileged address and the subsequent instructions are executed while the fault is only handled when the faulting instruction is retired." The flush removes their results from the registers, but the cache keeps the lines (fixed-size blocks of memory) that their own loads brought in, and [Meltdown recovers the value](/wiki/cs/speculative-execution/transient-execution/meltdown#the-attack) from which lines are cached, through a [cache side channel](/wiki/cs/speculative-execution/transient-execution/cache-side-channels). Instructions like these, executed but never retired, are called [transient instructions](/wiki/cs/speculative-execution/transient-execution#transient-instructions).

Whether a faulting load hands its data to younger instructions at all is a design choice. The paper's authors expect load paths to differ between Arm, AMD and Intel designs, for example by "issuing a load only after the permission bit in the page table entry has been checked."

## In-order cores

Not every core issues instructions out of order. Arm's optimization guide for the Cortex-A55, which it calls "a mid-range, low-power core," says that the core "only issues instructions in-order," although some slow floating-point and vector instructions complete out of order. In a 2018 post on the Raspberry Pi blog explaining why the Raspberry Pi was not exposed to [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre#which-processors-are-affected) and Meltdown, Eben Upton groups the Cortex-A7 and Cortex-A53, the cores of the Raspberry Pi 2 and 3, with the in-order superscalar designs, which issue more than one instruction per cycle but in program order. Arm's 2018 list of its processors affected by Spectre, Meltdown and their variants left out all three and stated that "all other Arm cores are NOT affected."

Upton's reason, given in a reply under the post, is that the Cortex-A53 "can't stash the results of instructions which are started speculatively." It has a branch predictor, which predicts the instructions to admit to the pipeline while a branch is unresolved, but "the pipeline bogs down quite fast if resolution of the branch condition is significantly delayed," and "the chained dependent memory accesses that both attacks rely on to modify cache state can never happen."

In-order issue alone does not settle it. The 2018 list marked the Cortex-A8, whose integer pipeline Arm's 2005 white paper calls "dual-issue, in-order, statically scheduled," as affected by Spectre [variant 1](/wiki/cs/speculative-execution/transient-execution/spectre#variant-1-bounds-check-bypass), bounds check bypass, and [variant 2](/wiki/cs/speculative-execution/transient-execution/spectre#variant-2-branch-target-injection), branch target injection. Arm's current bulletin (version 3-1, 28 October 2026) still marks it for variant 2. The bulletin also marks the Cortex-A510, whose technical reference manual lists an "in-order pipeline with direct and indirect branch prediction," for [variant 3](/wiki/cs/speculative-execution/transient-execution/meltdown#which-processors-were-affected), Meltdown; in the Linux kernel's description of the flaw, "a speculatively executed unprivileged load might leak data from a privileged level via a cache side channel." The bulletin leaves out the Cortex-A7, A53 and A55, but it no longer rules on variant 1 for any core: "If unsure, assume that a core is vulnerable to Variant 1."

## Sources

- R. M. Tomasulo, [An Efficient Algorithm for Exploiting Multiple Arithmetic Units](https://doi.org/10.1147/rd.111.0025), *IBM Journal of Research and Development* 11(1), 25–33 (1967)
- J. E. Smith & A. R. Pleszkun, [Implementation of Precise Interrupts in Pipelined Processors](https://doi.org/10.1145/327070.327125), 12th International Symposium on Computer Architecture (ISCA 1985), *ACM SIGARCH Computer Architecture News* 13(3), 36–44
- W. W. Hwu & Y. N. Patt, [Checkpoint Repair for Out-of-order Execution Machines](https://doi.org/10.1145/30350.30353), 14th International Symposium on Computer Architecture (ISCA 1987), 18–26 (abstract)
- J. E. Smith & G. S. Sohi, [The Microarchitecture of Superscalar Processors](https://doi.org/10.1109/5.476078), *Proceedings of the IEEE* 83(12), 1609–1624 (1995), read in the authors' manuscript of 20 August 1995
- K. C. Yeager, [The MIPS R10000 Superscalar Microprocessor](https://doi.org/10.1109/40.491460), *IEEE Micro* 16(2), 28–41 (1996)
- U. Drepper, [Memory part 2: CPU caches](https://lwn.net/Articles/252125/), part 2 of *What Every Programmer Should Know About Memory*, lwn.net (1 October 2007)
- D. Howells, P. E. McKenney, W. Deacon & P. Zijlstra, [Linux Kernel Memory Barriers](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/plain/Documentation/memory-barriers.txt), `Documentation/memory-barriers.txt` in the Linux kernel source, read 2 December 2026
- Intel, [Architecture Day 2021 fact sheet](https://download.intel.com/newsroom/2021/client-computing/intel-architecture-day-2021-fact-sheet.pdf) and [presentation](https://download.intel.com/newsroom/2021/client-computing/intel-architecture-day-2021-presentation.pdf) (19 August 2021)
- B. Cohen, M. Subramony & M. Clark (AMD), [Next Generation "Zen 5" Core](https://www.hc2024.hotchips.org/assets/program/conference/day2/24_HC2024.AMD.Cohen.Subramony.final.pdf), Hot Chips 2024
- AMD, [Software Optimization Guide for the AMD Zen5 Microarchitecture](https://docs.amd.com/v/u/en-US/58455_1.00), publication 58455, revision 1.00 (August 2024)
- M. Lipp et al., [Meltdown: Reading Kernel Memory from User Space](https://meltdownattack.com/meltdown.pdf) (2018), published at the 27th USENIX Security Symposium
- Arm, [Cortex-A55 Software Optimization Guide](https://documentation-service.arm.com/static/5f1fe66bbb903e39c84d7d75), version 3.0 (2018)
- Arm, [Architecture and Implementation of the ARM Cortex-A8 Microprocessor](https://people.freebsd.org/~chuckr/arm/TigerWhitepaperFinal.pdf), white paper (October 2005)
- Arm, [Arm Cortex-A510 Core Technical Reference Manual](https://documentation-service.arm.com/static/641a1afbde84571cc27e3f65), revision r1p3, issue 22 (30 September 2022)
- Arm, [Arm CPU Security Bulletin: Spectre/Meltdown](https://developer.arm.com/documentation/110280/latest), article 110280, version 3-1 (28 October 2026); its 2018 form, Speculative Processor Vulnerability, updated 23 October 2018, read in the [Internet Archive copy of 4 February 2019](https://web.archive.org/web/20190204070659/https://developer.arm.com/support/arm-security-updates/speculative-processor-vulnerability)
- Linux kernel, [`arch/arm64/Kconfig`](https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/plain/arch/arm64/Kconfig), entry `ARM64_ERRATUM_3117295` for Cortex-A510 erratum 3117295, read 2 December 2026
- E. Upton, [Why Raspberry Pi isn't vulnerable to Spectre or Meltdown](https://www.raspberrypi.com/news/why-raspberry-pi-isnt-vulnerable-to-spectre-or-meltdown/), Raspberry Pi blog (5 January 2018), with his replies in the comments
