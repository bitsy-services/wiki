---
title: "Speculative Execution"
weight: 60
bookCollapseSection: true
---

Speculative execution is a processor running instructions before it has computed the outcome that decides whether they should run. Most often they lie past a conditional branch, the instruction an `if` statement or a loop test compiles to, whose condition is still being computed: the processor predicts which way the branch will go and executes the instructions on the predicted path. Their results are provisional. Other speculative instructions can use them, but they do not reach the registers and memory the program sees until the branch resolves. If the prediction was right, the instructions retire: in program order, their results become part of that visible state. If it was wrong, the processor flushes them, discarding every instruction younger than the branch (later in program order), and resumes on the correct path.

The hardware has three parts: a [branch predictor](/wiki/cs/speculative-execution/branch-prediction) that makes the prediction, a [reorder buffer](/wiki/cs/speculative-execution/out-of-order-execution#the-reorder-buffer) that keeps in-flight instructions in program order and holds back their results until they can retire, and recovery logic that flushes whatever follows a misprediction. The program's results never show that a wrong path ran. Its timing can, because the flushed instructions may have brought data into the cache, and that trace is what the [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) and [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) attacks read.

## Why processors speculate

A processor overlaps the instructions it runs. In its pipeline each instruction passes through a series of stages, such as fetch, decode, execute and retire, and the stages work on different instructions at the same time, so an instruction is fetched well before the instructions ahead of it have executed. The next instruction is usually the one at the next address. After a branch it depends on the branch's outcome, and, as Smith and Sohi note, the value the condition tests is often not yet computed when the branch is fetched.

Branches are frequent. Panda and colleagues found that roughly 15 percent of the instructions executed by the integer programs of SPEC CPU2017, the Standard Performance Evaluation Corporation's processor benchmark suite, were branches when run on an Intel Skylake processor: one instruction in six or seven. A processor that stopped fetching at each branch until it resolved would pause that often, each time for as long as the branch takes to travel from fetch to execution. The pause is far longer when the condition depends on a value still on its way from main memory: "it often takes several hundred clock cycles before the value becomes known", in Kocher and colleagues' description.

Speculation also lets an [out-of-order core](/wiki/cs/speculative-execution/out-of-order-execution), one that runs each instruction as soon as its inputs are ready rather than in program order, look far ahead for independent work. Such a core can choose only among instructions it has already fetched. Without speculation, fetch would stop at the next unresolved branch; with it, AMD's Zen 5 core has a reorder buffer of 448 entries to fill.

## What speculation needs

**A prediction.** It covers the direction of a conditional branch, taken or not taken, and the branch target, the address execution continues at when the branch is taken. Predictors are trained on the history of that branch and of the branches before it.

**A way to hold results back.** A speculative result has to be usable by the instructions that depend on it while staying out of the program's visible state. The reorder buffer lets each instruction retire only after every older instruction has, so nothing retires past an unresolved branch. Retirement is also called commit.

**A way to discard.** When a branch resolves against its prediction, the processor flushes everything younger and restarts fetch at the correct address.

The MIPS R10000, Smith and Sohi's 1995 model of a typical design, had all three: for prediction, a table of two-bit counters, each summarizing a branch's recent outcomes; a reorder buffer; and, for quick recovery, a snapshot taken at each predicted branch of the table that maps register names to physical registers. It had room for four snapshots, so at most four predicted branches could be outstanding at once.

## What a misprediction costs

A misprediction throws away the wrong-path work and restarts fetch, so it costs about the time an instruction takes to travel from fetch to execution. Agner Fog, who measures the penalty core by core, notes that it "corresponds to the length of the pipeline". He measured 15 to 20 cycles on Intel's Haswell, Broadwell and Skylake, sometimes more than 20 on the performance cores of Alder Lake, an average of about 18 on AMD's Zen 1 to Zen 3, 15 to 18 on Zen 4 and 15 to 25 on Zen 5.

That penalty is roughly the pause a processor without prediction would take at every branch, and prediction confines it to the mispredicted ones. In Panda and colleagues' Skylake measurements the integer programs mispredicted between 0.5 and 8.4 branches per thousand instructions, out of roughly 150 branches. Kocher and colleagues sum up the trade: a wrong guess ends in "performance comparable to idling", and after a right one "useful work was accomplished during the delay".

## Kinds of speculation

**Control speculation** predicts which instruction comes next: the direction and target of branches, as above. **Data speculation** predicts a value that an instruction consumes. One form runs a load, an instruction that reads memory, before older stores whose addresses are not yet computed, on the prediction that none of them writes the location it reads. Making every load wait for all older stores instead leaves loads "falsely dependent on unrelated stores", as Chrysos and Emer put it, and [memory disambiguation](/wiki/cs/speculative-execution/memory-disambiguation) is the machinery that predicts and checks these dependences.

[Value prediction](/wiki/cs/speculative-execution/memory-disambiguation#predicting-the-value) goes further and predicts a loaded value outright. Lipasti, Wilkerson and Shen proposed it in 1996 as the step from branch prediction, which predicts "a single condition bit", to predicting "entire 32- and 64-bit register values". Kim and colleagues reported in 2025 that Apple's M3, M4 and A17 Pro processors contain a load value predictor, a mechanism they describe as "previously unseen in the wild".

**Predictive and eager execution** differ in how many paths run. Uht and Sindagi describe speculation as executing code "down one path of a branch (branch prediction) or both paths of a branch (eager execution)". Eager execution never mispredicts, but each unresolved branch doubles the paths in flight: in the authors' slides its cost grows exponentially with the depth of speculation, against linearly for a single path. The processors described in Smith and Sohi's survey, like those the Spectre paper attacked, execute down a single predicted path.

**Predication** removes the branch instead of predicting it. A compiler converts a short `if` into straight-line code in which a condition, rather than a jump, selects what takes effect: a guarded instruction, in Pnevmatikatos and Sohi's definition, executes if its condition is met and otherwise does nothing. x86 has a narrow form of it, the conditional move `cmov`. With no branch there is nothing to mispredict, but the work of both sides is done every time, and the instruction that picks the result has to wait for the condition like any other input. Intel's optimization manual reserves `cmov` for branches that are hard to predict, citing "the requirement for executing both paths of a conditional branch", and warns that the conversion "trades off control flow dependence for data dependence and restricts the capability of the out-of-order engine".

## What software can see

A flush restores the architectural state, the registers and memory that the instruction set defines and a program reads, so the program never reads a wrong-path result. It does not restore the microarchitectural state: caches, predictor tables and buffers, which the instruction set leaves undefined and whose contents show up only in how long operations take. Kocher and colleagues called instructions that execute and are then flushed transient instructions, and showed that "changes to other microarchitectural states of the CPU, e.g., cache contents, can survive nominal state reversion". Incorrect speculative executions "were previously assumed to be safe", they note, because the processor reverts their results. [Transient execution attacks](/wiki/cs/speculative-execution/transient-execution) arrange for transient instructions to read a secret and leave it encoded in the cache, then recover it by timing memory accesses.

## The same idea elsewhere

[Speculative decoding](/wiki/ai/llm/speculative-decoding) applies the idea to language models: a small model drafts several tokens, and the large model checks them all in one pass and keeps the prefix it agrees with, so a bad draft costs time but never changes the output. Leviathan, Kalman and Matias, who introduced it, describe speculative execution as "an optimization technique, common in processors, where a task is performed in parallel to verifying if it's actually needed", and their method as a generalization of it "to the stochastic setting".

Hadoop and Spark use the name for redundancy rather than prediction. Spark's `spark.speculation` setting re-launches tasks that are "running slowly in a stage", and Hadoop's `mapreduce.map.speculative` lets "multiple instances of some map tasks" run in parallel. Dean and Ghemawat's MapReduce paper calls the copies backup tasks: a task counts as done when either copy finishes, and their sort program took 44 percent longer with the mechanism disabled. Both copies compute the same answer, so one is discarded for being slow, never for being wrong.

## The pages in this section

[Branch Prediction](/wiki/cs/speculative-execution/branch-prediction) comes first, since speculation past a branch starts with a prediction: what is predicted, from static hints and saturating counters to the history-based predictors of current cores, and the structures that predict branch targets and return addresses. [Out-of-Order Execution](/wiki/cs/speculative-execution/out-of-order-execution) is the machinery that holds speculative results back: scheduling instructions by the readiness of their inputs, register renaming, the reorder buffer and in-order retirement, and recovery from a misprediction. [Memory Disambiguation](/wiki/cs/speculative-execution/memory-disambiguation) applies speculation to data, running loads ahead of older stores, and builds on both pages before it.

[Transient Execution Attacks](/wiki/cs/speculative-execution/transient-execution) turns from performance to security: what instructions that never retire leave behind, and how attacks read it. Its four pages go in order. [Cache Side Channels](/wiki/cs/speculative-execution/transient-execution/cache-side-channels) shows how timing a memory access tells a cache hit from a miss, the readout that the attack pages after it rely on. [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre) mistrains a predictor so that a victim's own code runs down the wrong path and leaks its memory. [Meltdown](/wiki/cs/speculative-execution/transient-execution/meltdown) reads kernel memory from an ordinary user process through instructions that run out of order after a load the process is not permitted to make. [Spectre and Meltdown Mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations) closes with the defences, grouped by what they act on, with what each costs and how to check which ones a Linux or Windows machine runs.

## Sources

- James E. Smith and Gurindar S. Sohi, [The Microarchitecture of Superscalar Processors](https://doi.org/10.1109/5.476078), Proceedings of the IEEE 83(12), 1995; read in the authors' manuscript dated 20 August 1995.
- Reena Panda, Shuang Song, Joseph Dean and Lizy K. John, [Wait of a Decade: Did SPEC CPU 2017 Broaden the Performance Horizon?](https://par.nsf.gov/servlets/purl/10080443), HPCA 2018.
- Agner Fog, [The microarchitecture of Intel, AMD and VIA CPUs](https://www.agner.org/optimize/microarchitecture.pdf), manual last updated 23 May 2026, sections 3.8, 3.11, 3.13 and 13.1.
- Paul Kocher et al., [Spectre Attacks: Exploiting Speculative Execution](https://spectreattack.com/spectre.pdf), IEEE Symposium on Security and Privacy, 2019.
- Moritz Lipp et al., [Meltdown: Reading Kernel Memory from User Space](https://meltdownattack.com/meltdown.pdf), USENIX Security Symposium, 2018.
- Brad Cohen, Mahesh Subramony and Mike Clark, [Next Generation "Zen 5" Core](https://www.hc2024.hotchips.org/assets/program/conference/day2/24_HC2024.AMD.Cohen.Subramony.final.pdf), AMD, Hot Chips 2024, slide 8.
- George Z. Chrysos and Joel S. Emer, [Memory Dependence Prediction using Store Sets](https://www.eecg.utoronto.ca/~moshovos/ACA08/readings/p142-chrysos.pdf), ISCA 1998.
- Mikko H. Lipasti, Christopher B. Wilkerson and John Paul Shen, [Value Locality and Load Value Prediction](https://pharm.ece.wisc.edu/mikko/oldpapers/asplos7.pdf), ASPLOS-VII, 1996; read in the authors' preprint.
- Jason Kim, Jalen Chuang, Daniel Genkin and Yuval Yarom, [FLOP: Breaking the Apple M3 CPU via False Load Output Predictions](https://predictors.fail/files/FLOP.pdf), USENIX Security Symposium, 2025.
- Augustus K. Uht and Vijay Sindagi, [Disjoint Eager Execution: An Optimal Form of Speculative Execution](https://www.ele.uri.edu/~uht/papers/micro95abs.html), MICRO-28, 1995; the abstract and the authors' [conference slides](https://www.ele.uri.edu/~uht/talks/micro95/microweb.pdf), not the full paper.
- Dionisios N. Pnevmatikatos and Gurindar S. Sohi, [Guarded Execution and Branch Prediction in Dynamic ILP Processors](https://ftp1.cs.wisc.edu/sohi/papers/1994/isca.guarded.pdf), ISCA 1994.
- Intel, [Optimization Reference Manual: Volume 1](https://cdrdv2-public.intel.com/930021/248966-051-optimization-reference-manual-vol1.pdf), document 248966-051, October 2026, Assembly/Compiler Coding Rule 2.
- Yaniv Leviathan, Matan Kalman and Yossi Matias, [Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192), arXiv 2022; International Conference on Machine Learning, 2023.
- Jeffrey Dean and Sanjay Ghemawat, [MapReduce: Simplified Data Processing on Large Clusters](https://static.googleusercontent.com/media/research.google.com/en//archive/mapreduce-osdi04.pdf), Symposium on Operating Systems Design and Implementation, 2004, section 3.6.
- Apache Hadoop, [mapred-default.xml](https://hadoop.apache.org/docs/current/hadoop-mapreduce-client/hadoop-mapreduce-client-core/mapred-default.xml), current documentation, property `mapreduce.map.speculative`.
- Apache Spark, [Spark Configuration](https://spark.apache.org/docs/latest/configuration.html), Spark 4.3.0 documentation, property `spark.speculation`.

## Wiki Pages

{{< section >}}
