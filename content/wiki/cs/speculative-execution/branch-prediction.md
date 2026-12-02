---
title: "Branch Prediction"
weight: 10
---

A branch predictor is the hardware at the front of a processor that guesses where the instruction stream goes next. Given the address the processor is about to fetch instructions from, it predicts whether a branch sits at that address, whether a conditional branch there will be taken, and where the branch will go, all before the processor has worked out which instructions are there. It answers from tables the hardware fills in while programs run. Tables of small counters or weights, indexed by the branch's address and by the outcomes of recent branches, predict the direction. A branch target buffer (BTB), which maps branch addresses to the targets they jumped to before, and a return stack buffer (RSB), which holds the return addresses of the calls in progress, predict the target.

The guesses matter because of the pipeline, the sequence of stages each instruction passes through (fetch, decode, execute, and retire, the step at which its result becomes final). A branch's outcome is known only when it executes, several stages after fetch, so without a prediction fetch would stall at every branch. With one, the processor fetches and runs instructions down the predicted path, which is [speculative execution](/wiki/cs/speculative-execution). A wrong guess, a misprediction, makes the processor [flush](/wiki/cs/speculative-execution/out-of-order-execution#undoing-a-wrong-path) everything fetched after the branch and restart on the correct path, which costs 15 to 20 clock cycles on Intel's Haswell, Broadwell and Skylake cores and up to 25 on AMD's Zen 5.

## What is predicted

A conditional branch, such as an `if` or the test that closes a loop, has a direction: *taken* means it jumps to its target, *not taken* means execution continues with the next instruction. A branch that is taken also has a target. The two are predicted separately, and how hard the target is to predict depends on where it comes from:

- A **direct** branch encodes its target in the instruction, as an offset from the branch's own address. The target never changes, but it is only known once the instruction has been decoded, later than fetch needs it.
- An **indirect** branch reads its target from a register or from memory: a call through a function pointer or a C++ virtual method, the jump table a `switch` statement can compile to, an interpreter jumping to the handler for its next bytecode. The target can differ each time.
- A **return** is an indirect branch whose target is the instruction after the call that entered the current function.

In Yeh and Patt's 1991 traces of nine Standard Performance Evaluation Corporation (SPEC) benchmarks on a simulated Motorola 88100, about 80 percent of executed branches were conditional.

## Static prediction and compiler hints

A static predictor makes the same guess for a branch every time. Loops close with a backward branch that is taken on every iteration but the last, which suggests the rule backward taken, forward not taken (BTFN). In Smith's 1981 study of six Fortran programs, which counted unconditional branches too, it was right 98.0 percent of the time on a matrix inversion and 35.2 percent on a polar-to-Cartesian conversion; Yeh and Patt measured about 69 percent on average across their nine benchmarks.

In hardware, static rules apply only to a branch the predictor has no record of, and rarely matter: a branch executed often enough for its timing to count "is likely to stay in the BTB so that only the dynamic prediction counts", in Agner Fog's words. His manual records Intel's Pentium Pro to Pentium 4 using BTFN for such branches, with hint prefixes on the branch instruction able to override it on the Pentium 4 and having no useful effect on the Pentium M and Core 2. Intel's optimization manual, describing its Redwood Cove core, says such a branch is predicted not taken, and that from Redwood Cove on, a `3EH` prefix, the Pentium 4's taken hint, flips that prediction to taken when the branch is decoded.

`__builtin_expect` in GCC and the `[[likely]]` and `[[unlikely]]` attributes of C++20 inform the compiler. GCC folds the hint into the branch probabilities it estimates, and at `-O2` and `-O3` its basic-block reordering, the pass that arranges straight-line runs of code in memory, "tries to put all often executed code together, minimizing the number of branches executed". Its manual still recommends measured profiles over hints, because "programmers are notoriously bad at predicting how their programs actually perform".

## Saturating counters

Dynamic prediction starts from the observation Smith built on in 1981: a branch is likely to go the way it went last time. His practical version hashes the branch's address down to a few bits and uses them to index a small table of one-bit entries, each holding the last outcome of whichever branch used it. The table has no tags, the stored address bits that would say which branch an entry belongs to, so two branches can share an entry; Smith accepted that because "at worst, an incorrect prediction would result".

One bit handles loops badly: a last-outcome predictor misses twice per run of a loop, at the exit and on the first iteration of the next run, because the table now holds "not taken". Smith's fix replaced each bit with a counter that counts up when the branch is taken and down when it is not, stopping at its limits. A two-bit counter has four states and predicts taken in the upper two:

```text
counter:      0             1             2             3
          strongly  <--  weakly    <--  weakly    <--  strongly
          not taken -->  not taken -->  taken     -->  taken
predicts: not taken     not taken     taken         taken

-->  the branch was taken: count up, staying at 3
<--  the branch was not taken: count down, staying at 0
```

One not-taken outcome moves a strongly taken branch only to weakly taken, which still predicts taken, so a four-iteration loop costs one miss per run instead of two:

```text
loop branch outcome:   T T T N   T T T N   T T T N
last outcome (1 bit):  N T T T   N T T T   N T T T    2 misses per run
two-bit counter:       T T T T   T T T T   T T T T    1 miss per run
```

Smith found that counters wider than two bits did not necessarily predict better. McFarling later measured a table of two-bit counters indexed by the branch address, which he called bimodal, at 93.5 percent correct on the SPEC'89 benchmarks (the first 10 million instructions of each) once the table was large enough for every branch to have its own counter.

## Branch history

A counter learns a branch's bias, not its pattern: on the four-iteration loop above, it still misses every exit. Branches also depend on one another. In

```c
if (x < 1) { /* ... */ }
if (x > 1) { /* ... */ }
```

the first condition being true makes the second false, information a counter for the second branch never receives.

Yeh and Patt's two-level adaptive predictor (1991) puts a record of outcomes in front of the counters. The first level is a history register, a shift register into which each outcome of the branch is shifted as one bit, 1 for taken. The second level is a table of two-bit counters indexed by the contents of the history register, the pattern history table (PHT). Their design kept one history register per branch, a *local* history, and predicted about 97 percent of conditional branches on their nine SPEC benchmarks, where per-branch two-bit counters, as in Lee and Smith's 1984 design, reached at most 93 percent. A *global* history keeps a single register for all branches, so the outcome of `x < 1` is in the history when `x > 1` is predicted.

Global history on its own identifies the branch poorly, so McFarling's gshare (1993) combines both: it indexes the counter table with the exclusive or (XOR) of address bits and global history bits.

```text
branch address, low 8 bits   1 0 1 1 0 1 1 0
global history, last 8       0 1 1 0 1 1 0 0     (1 = taken)
XOR                          1 1 0 1 1 0 1 0  -> counter 218 of 256
```

These counter tables carry no tags, so unrelated branches can land on the same counter, which the literature calls aliasing. Longer histories make it worse, because a table indexed by n bits of history needs 2ⁿ counters, which limits the history to the base-2 logarithm of the table size. The designs that followed are ways around that limit.

## TAGE and perceptrons

TAGE (tagged geometric history length), published by Seznec and Michaud in 2006, keeps a plain table of two-bit counters indexed by the branch address and adds several tables indexed by a hash of the address and a different length of global history. The lengths grow geometrically; for eight tables, the paper's example series is 0, 2, 4, 8, 16, 32, 64 and 128 outcomes. Each entry of a history-indexed table holds a three-bit prediction counter, a two-bit "useful" counter, and a partial tag: a few bits of a second hash of the address and history, which a lookup has to match.

```text
T0  index: address                           entry: 2-bit counter
T1  index: hash(address, last   2 outcomes)  entry: 3-bit counter | tag | useful
T2  index: hash(address, last   4 outcomes)  entry: 3-bit counter | tag | useful
 …
T7  index: hash(address, last 128 outcomes)  entry: 3-bit counter | tag | useful

prediction: the counter from the matching table with the longest history; T0 if no tag matches
```

After a misprediction, TAGE allocates at most one entry, in a table with a longer history than the one that predicted, taking an entry whose useful counter has reached zero. Long-history entries are therefore spent only on address-and-history combinations that shorter histories got wrong, and the geometric spacing puts most of the storage into short histories while the longest exceed a hundred outcomes. On the 20 traces of the first Championship Branch Prediction (CBP) contest, 30 million instructions each, an eight-table TAGE tuned to the contest's 64 Kbit budget, with histories of 5 to 130 outcomes, had 2.553 mispredictions per thousand instructions (MPKI), where two contest predictors with the same budget had 2.820. Seznec's TAGE-SC-L, TAGE with a statistical corrector (SC) and a loop predictor, was his entry in the fourth championship in 2014; the corrector reverses TAGE's prediction where TAGE has statistically mispredicted in similar circumstances.

The perceptron predictor of Jiménez and Lin (2001) replaces each counter with a perceptron, which they call "one of the simplest possible [neural networks](/wiki/ai/neural-network)": a vector of small signed weights, one per bit of global history plus a bias weight. It multiplies the weights by the history, counting a taken branch as +1 and a not-taken one as -1, and predicts from the sign of the sum:

```text
x0 = 1;  xi = +1 if the i-th most recent branch was taken, -1 if not
y  = w0·x0 + w1·x1 + … + wn·xn             predict taken if y >= 0
once the outcome t (+1 or -1) is known:
    if the prediction was wrong or |y| <= θ:   wi = wi + t·xi   for i = 0 … n
```

Here n is the number of history bits and θ a training threshold: training also runs after a correct prediction whose sum lies within θ of zero, and in Jiménez and Lin's tuning the best θ was always 1.93n + 14, rounded down. A weight grows large, positive or negative, when a past branch's outcome correlates with this one, so the predictor learns which positions in the history matter. Storage grows linearly with the history length rather than exponentially, and the paper's best history lengths reached 62 bits. The cost is that a weighted sum can only learn linearly separable functions; it cannot learn the XOR of two past outcomes. At a 4 KB budget, where its advantage was largest, it mispredicted 6.89 percent of conditional branches (the harmonic mean over the 12 SPEC 2000 integer benchmarks), a rate 10.1 percent lower than gshare's.

Both designs are in shipping processors. IBM lists a "Tage based PHT predictor" among the branch prediction improvements of its z15 mainframe processor. The designers of Samsung's Exynos phone cores describe the first generation, M1, as using a scaled hashed perceptron: eight tables of 1,024 weights, indexed by hashes of the branch address, a 165-bit global history and an 80-bit path history built from three bits of each recent branch's address. According to Agner Fog, Intel has not documented the predictor design of its cores from Haswell on.

## The branch target buffer

The BTB is a cache indexed by instruction address, whose entries hold the targets of branches seen at those addresses before. A jump gets an entry the first time it executes, a conditional branch the first time it is taken. The next time fetch reaches the address, it reads the target from the BTB and starts fetching there, before the real target is computed. Because the lookup happens before decode, a hit also tells the fetch stage that a branch sits at that address at all. A direct branch's target never changes, so the BTB mispredicts one mainly when its entry has been evicted or claimed by another branch: every branch in the program competes for a fixed number of entries. Yeh and Patt credit the name *branch target buffer* to Lee and Smith's 1984 study.

## Indirect branches

Remembering the last target predicts an indirect branch well only when its target rarely changes; according to Agner Fog, that was the whole method in Intel and AMD processors before the Pentium M and K10. An interpreter's dispatch jump defeats it whenever consecutive bytecodes differ. Newer predictors bring history to targets: TAGE's authors built an indirect-target version whose tagged, geometric-history tables store full target addresses instead of counters, with the BTB able to serve as its base table. A wrong target costs as much as a wrong direction, because both are discovered only when the branch executes. Many of the first championship's traces had only a few indirect branches, but its five server traces had 8.9 indirect jumps per thousand instructions, while a 64 Kbit eight-table TAGE mispredicted 2.15 conditional branches per thousand instructions on the same traces.

## Returns

A return's target is known when the function is called: it is the instruction after the call. A BTB alone gets it wrong when a function returns to a different caller than last time. In Kaeli and Emma's example, a subroutine `PRINT` is called from addresses 100 and 130; the BTB remembers the first return, to 110, and predicts 110 for the second, which should go to 140.

The RSB fixes this with a small stack in the front end, the fetch and decode stages: a call pushes its return address, and a return pops the top entry as its predicted target. Yeh and Patt described this stack in 1991, crediting Kaeli and Emma with a two-stack version for instruction sets without a return instruction. Agner Fog's manual lists 16 entries on Intel's Haswell, Broadwell and Skylake, 22 on Ice Lake and Tiger Lake, 32 on AMD's Zen 1 to 4 and 52 on Zen 5. Recursion deeper than the stack overflows it, and a return that finds it empty stalls or falls back to the BTB, depending on the processor. Calls and returns on a wrong path push and pop too, so the stack needs repair after a flush.

## Accuracy and the cost of a miss

Because every miss costs a flush, the measure that matters is misses, counted as a miss rate or in MPKI; the figures on this page come from different traces, budgets and decades, and compare only within each paper. A miss costs the work the flush throws away, roughly the length of the pipeline. Agner Fog measured 15 to 20 clock cycles on Intel's Haswell, Broadwell and Skylake, sometimes more than 20 on the performance cores of Alder Lake, about 18 on AMD's Zen 1 to 3, 15 to 18 on Zen 4 and 15 to 25 on Zen 5.

A Stack Overflow question from 2012 asks why a loop runs several times faster once its data is sorted. The program fills an array of 32,768 elements with random values from 0 to 255, then sums the ones that are at least 128, repeating the pass 100,000 times:

```c
for (unsigned c = 0; c < arraySize; ++c)
    if (data[c] >= 128)
        sum += data[c];
```

Sorted, the branch goes one way for the first half of the array and the other way for the second, which even a single counter predicts except near the switch; unsorted, the condition holds for about half the elements with no pattern, and about half the predictions are wrong. The accepted answer measured 11.777 seconds unsorted against 2.352 sorted, built with Visual Studio 2010 as a 64-bit release build on a Core i7 920 at 3.5 GHz. The effect belongs to that compiled code: the same answer reports that GCC 4.6.1 at `-O3` compiles the `if` to a [conditional move](/wiki/cs/speculative-execution#kinds-of-speculation) (`cmov`), an instruction that selects a value without branching, and that later GCC and Clang versions vectorize the loop, handling several elements per instruction. With no branch left, sorted and unsorted data run at the same speed.

## Shared predictor state

Nothing in these designs records which program trained an entry; the tables are indexed by address bits and history, and an analysis of a Haswell core, cited in the Spectre paper, found its BTB indexed by only the low 31 bits of a branch's address. Kocher and colleagues note that branch-prediction logic is "typically not shared across physical cores", so the processor "learns only from previous branches executed on the same core", including those of the core's other hardware threads, the instruction streams a core runs at once under simultaneous multithreading. For performance that is harmless, as Smith's untagged tables assumed. [Spectre](/wiki/cs/speculative-execution/transient-execution/spectre#variant-2-branch-target-injection) variant 2, branch target injection (BTI), turns it into an attack: the attacker trains the predictor in its own process so that a victim's indirect branch is predicted to jump to a gadget the attacker chose, code in the victim whose [transient](/wiki/cs/speculative-execution/transient-execution) execution, on a wrong path that never retires, leaks a secret through a [cache side channel](/wiki/cs/speculative-execution/transient-execution/cache-side-channels). Intel and Arm then added hardware that isolates branch targets between privilege levels, such as user programs and the kernel. [Branch History Injection](/wiki/cs/speculative-execution/transient-execution/spectre#other-predictors-later-variants) (BHI), published in 2022, showed that the isolation left out the branch history, which still selects the target entry an indirect branch uses. The defences are on the [mitigations](/wiki/cs/speculative-execution/transient-execution/mitigations#keep-predictors-from-being-steered) page.

## Sources

- J. E. Smith, "A Study of Branch Prediction Strategies", Proceedings of the 8th International Symposium on Computer Architecture (ISCA), 1981, pp. 135–148; reprinted in *25 Years of the International Symposia on Computer Architecture*, ACM, 1998. <https://doi.org/10.1145/285930.285980>
- Tse-Yu Yeh and Yale N. Patt, "Two-Level Adaptive Training Branch Prediction", 24th International Symposium on Microarchitecture (MICRO-24), 1991, pp. 51–61. <https://doi.org/10.1145/123465.123475>
- Scott McFarling, "Combining Branch Predictors", technical note 36, Digital Equipment Corporation Western Research Laboratory, June 1993. <https://www.ece.lsu.edu/tca/mcf.pdf>
- David R. Kaeli and Philip G. Emma, "Improving the Accuracy of History-Based Branch Prediction", IEEE Transactions on Computers 46(4), April 1997, pp. 469–472. <https://doi.org/10.1109/12.588060>
- Daniel A. Jiménez and Calvin Lin, "Dynamic Branch Prediction with Perceptrons", 7th International Symposium on High-Performance Computer Architecture (HPCA), 2001, pp. 197–206. <https://doi.org/10.1109/HPCA.2001.903263>
- André Seznec and Pierre Michaud, "A case for (partially) TAgged GEometric history length branch prediction", Journal of Instruction Level Parallelism (JILP) 8, 2006. <https://www.jilp.org/vol8/v8paper1.pdf>, also at <https://inria.hal.science/hal-03408381>
- 4th Championship Branch Prediction, program, 15 June 2014. <https://jilp.org/cbp2014/program.html>
- André Seznec, "TAGE-SC-L Branch Predictors Again", 5th Championship Branch Prediction, 2016. <https://jilp.org/cbp2016/paper/AndreSeznecLimited.pdf>
- Brian Grayson et al., "Evolution of the Samsung Exynos CPU Microarchitecture", ISCA 2020, industry track. <https://people.engr.tamu.edu/djimenez/pdfs/exynos_isca2020.pdf>
- Anthony Saporito, "The IBM z15 processor chip set", Hot Chips 32, 2020. <https://hc32.hotchips.org/assets/program/conference/day1/HotChips2020_Server_Processors_IBM_Saporito_z15.pdf>
- Agner Fog, *The microarchitecture of Intel, AMD, and VIA CPUs*, chapter 3, "Branch prediction", version of 23 May 2026. <https://www.agner.org/optimize/microarchitecture.pdf>
- Intel, *Optimization Reference Manual* documentation changes, document 355308-051US, section 2.1.1.1, "Branch Hint". <https://cdrdv2-public.intel.com/930023/355308-051-optimization-reference-manual-changes-doc.pdf>
- GCC manual, "Other Builtins" (`__builtin_expect`) and "Optimize Options" (`-fguess-branch-probability`, `-freorder-blocks-algorithm`). <https://gcc.gnu.org/onlinedocs/gcc/Other-Builtins.html>, <https://gcc.gnu.org/onlinedocs/gcc/Optimize-Options.html>
- cppreference, "C++ attribute: likely, unlikely (since C++20)". <https://en.cppreference.com/w/cpp/language/attributes/likely>
- GManNickG, "Why is conditional processing of a sorted array faster than of an unsorted array?", Stack Overflow question 11227809, 2012, with the accepted answer by Mysticial. <https://stackoverflow.com/questions/11227809>
- Paul Kocher et al., "Spectre Attacks: Exploiting Speculative Execution", IEEE Symposium on Security and Privacy, 2019. <https://doi.org/10.1109/SP.2019.00002>
- Enrico Barberis, Pietro Frigo, Marius Muench, Herbert Bos and Cristiano Giuffrida, "Branch History Injection: On the Effectiveness of Hardware Mitigations Against Cross-Privilege Spectre-v2 Attacks", USENIX Security Symposium, 2022. <https://www.usenix.org/conference/usenixsecurity22/presentation/barberis>
