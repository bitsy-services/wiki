---
name: global-numbers-beyond-their-sources
description: On research-heavy pages the recurring error is stating a figure more precisely or more broadly than the source supports; verify every number against a primary source or drop it
metadata:
  type: feedback
---

Writing the `ai/pastiche/` section (2026-09-07) took six `wiki-reviewer` rounds.
Every finding of substance across those rounds was the same shape: a claim
asserted more strongly than its source allowed. Not invention — each number came
from a real paper — but a drift toward precision and scope the evidence did not
carry.

The instances, because the pattern only shows in aggregate:

- Per-thousand-word rates for *upon* in Hamilton and Madison, and "odds of
  thousands to one" — both written from recall, neither in any reachable source.
- Federalist 55's odds given as "about 100 to 1" from a teaching tutorial. A
  reviewer countered with 240:1, also uncited. Neither was verifiable; the
  number came out.
- The Cubist-motif line attributed to *Franklin Mint*. Extracting the opinion
  showed it is not there — it traces to *Dave Grossman Designs* via *Steinberg*.
- Yang & Carpuat's table presented as descriptors beating exemplars. There is no
  exemplar-only baseline in it, and the paper attributes the gap to open-ended
  descriptor generation. The comparison was descriptors against descriptors.
- A conclusion ("constrained descriptors steer more reliably") contradicted by
  the table printed six lines above it, where the constrained variant loses
  0.347 to 0.554 on exactly that metric.
- Mikros's imitation count halved: two prompting conditions per author makes
  eighteen per author, not nine.
- An index sentence calling the evidence base "stylometric and forensic" when
  three of its sources are code generation, style transfer and persona
  simulation — the same overreach one level up, in the summary.

**Why:** a number recalled rather than read *feels* identical to one that was
read, and the feeling is what gets written. Prose fluency is orthogonal to
citation accuracy, so nothing in the drafting experience flags the difference.
`scripts/check.sh` cannot see any of it — see
[[project-green-check-says-nothing-about-content]].

**How to apply:**

- Before writing a figure, name where it came from. If the answer is "I know
  this," it is unverified: fetch it or drop it. Crossref
  (`api.crossref.org/works/<doi>`) resolves DOI metadata and does not bot-block,
  which the publishers mostly do.
- Prefer dropping an unsourceable number to softening it. "About 100 to 1" reads
  as sourced; "the narrowest margin of the twelve" is checkable and true.
- Extract PDFs rather than trusting a summary of them. Two attributions
  (Cubist, `Franklin Mint`) survived a search-result summary and died on
  `pypdf` extraction of the actual opinion.
- Check each conclusion against the table on the same page. Two findings were
  claims refuted by numbers already printed feet away.
- **A partial correction is its own defect.** Fixing the one sentence a reviewer
  named, while the lede, section opener and two recommendations still asserted
  the retracted claim, left the page self-contradictory — worse than before the
  fix. When a claim is retracted, grep the page set for every place it is
  restated, including the parent index.

**Recurrence, 2026-09-11 (`ai/llm/rope-relative-invariance`).** Same shape in a
second session, caught across three `wiki-reviewer` rounds:

- "Relative position encoding" asserted, from recall, to name only the older
  additive schemes. Su et al. call RoPE one; their contrast is additive against
  multiplicative (§3.2.2).
- Press et al.'s "improves perplexity with up to k=200" rendered as "stopped
  improving after that". Their appendix table shows it degrading: 20.07 at the
  training length, 19.79 at +200, 25.99 at +1,000. "Up to" was read as a
  plateau the source never described.
- A true fact about bfloat16 (1,000,003 and 1,000,007 round to the same number)
  offered as the mechanism, when the code rounds angles, not positions.
- The supplied draft itself carried a sign-flipped complex form and "inherits
  automatically" for linear attention, which the source qualifies heavily.

What worked: downloading the LaTeX source and code into the scratchpad once,
then pointing each reviewer round at it, turned citation checks from recall
into grep.

**Recurrence, 2026-09-25 (`networking/` section, STUN/TURN/ICE).** This time
every *number* survived review, because all 23 RFCs, the Ford paper and the
Tailscale article were fetched into the scratchpad before drafting and each
figure was grepped. What slipped instead was **conditional claims stated
unconditionally**, the same overreach one level up:

- "One hard NAT is fine, two need a relay." It depends on the other side's
  filtering. RFC 4787's own REQ-8 justification says so, and the page had
  quoted REQ-1 without it. Three reviewers caught it, from three directions.
- A TCP reset "fails" hole punching. Ford calls it "not necessarily fatal".
- "Tailscale implements this without ICE." The article calls its approach
  ICE "with deviations".
- A relayed ICE candidate's base described as the host socket. RFC 8445 says
  a relayed candidate is its own base.

A second new shape was a **copy-paste config that was incomplete**. The coturn
`denied-peer-ip` list was IPv4-only, and it took two review rounds to add IPv6,
the prefixes that embed IPv4, and `no-tcp-relay` (on by default). Nothing
in the drafting flagged it, because each line was individually correct.

How to apply: when a source states a result, check whether it attaches a
condition anywhere else in the same document before stating it bare. Give
security-relevant config its own adversarial review pass, and say in the prompt
that it will be pasted onto an internet-facing server.

**Recurrence, 2026-09-25 (`networking/trystero`, `networking/nostr`).** Pages
written from the library's published code, unpacked into the scratchpad. The
constants all survived review. What failed was **security advice built on a
partial read of the code**: the room-secret analysis was derived from
`strategy.mjs`, `crypto.mjs` and `signal-handler.mjs`, and never opened
`shared-peer.mjs`, where one connection per `appId` is shared across rooms and
a room token (without the password) is announced to every connected peer. The
reviewer, pointed at the same unpacked code, found it; the "a random room ID
is enough" advice and a copy-paste data-channel snippet were both wrong
because of it. Also again: SHOULD/MAY rendered as what relays do, and a quote
trimmed of the condition that followed it (NIP-09's same-pubkey clause).

How to apply: before stating what an attacker can or cannot do with a library,
list every module and read the ones that touch identity, connection reuse and
admission, not only the ones on the happy path. Say "read from the code, not
tested" on the page when that is the evidence.

**Recurrence, 2026-10-10 (`economics/defi/consensus/` and `sybil-resistance/`,
26 pages).** Sources were fetched first by six research agents, each returning
a fact sheet of verbatim quotes with `file:line`; pages were drafted from the
sheets; five `wiki-reviewer` agents then grepped the pages against the same
files. Every direct quotation survived. Several dozen findings did not, and
none was a recalled number. The shapes this time:

- **The drafter's own arithmetic and glosses.** Solana's vote lockout written
  as 2^k where the source gives 2^(k+1); "the block at its first slot" where
  the paper has a fallback; a PBFT liveness condition paraphrased into a
  stronger one. A sentence I derive is as unsourced as one I recall.
- **Status words.** "Approved" for a proposal whose file reads `status:
  Review`; "the largest", "best-known", "most chains" with nothing behind them.
- **A fix is a new claim.** A second, narrow review of only the sentences
  written during the fixes found four more failures in 38, including a
  correction that was itself contradicted by the paper's body (Dwork and Naor's
  third pricing function is a hash search).
- **Many of the research brief's premises were wrong**, and the sheets'
  "Corrections and gaps" sections caught them (Alpenglow not live, Stacks
  changed in July, Spacemesh apparently defunct). Stating recollections as
  hypotheses to test, and asking for contradictions, is what made that work.

How to apply: after applying review fixes, list the sentences written during
the fixes and send exactly those back for a check against the sources. It cost
one agent and was the cheapest round of the session.

**Recurrence, 2026-10-18 (`git/squashing`).** A page of Git commands, every
behavioural claim backed by a scripted experiment in throwaway repositories.
The new shape was a **fix that broke a command**: a second-round fix added
"stash them first" before `git reset --hard ORIG_HEAD`, which reads as
careful and is wrong, because `git stash` runs a reset of its own that
repoints `ORIG_HEAD` at the squashed tip, so the undo silently does nothing.
Only the third, narrow round caught it, by running the sequence. Round one
had also found a pre-existing copy-paste block elsewhere (`--force-with-lease`
called "the safe variant") that the session's own experiment disproved.

How to apply: for a claim about what a command does, the evidence is a run,
not a manual read; script it in the scratchpad before writing it, and run the
fixed sequence again after a review changes it. When a page's research
contradicts a sibling page, grep the siblings for the same command, not only
the same sentence.

The same page's undo section then took four more rounds, each finding a new
path that silently lost work, because it was built on `ORIG_HEAD`, which is
one per worktree and rewritten by any merge, pull, rebase, reset or stash.
Rebuilding it on the branch's own reflog ended the churn. When a procedure
keeps sprouting caveats across review rounds, change its foundation instead
of adding the next caveat, and set a stopping rule before the next round.

**Recurrence, 2026-10-23 (`git/wsl-setup`).** A copy-paste setup script,
tested end to end in a throwaway distro (`wsl.exe --install Ubuntu-26.04
--name <throwaway> --no-launch`, unregistered afterwards) with account calls
stubbed. The new shape was **a probe that tested a neighbouring condition**:
`-c gpg.ssh.allowedSignersFile=` (set but empty) reported as "without the
setting", when truly unset fails differently; a terminal transcript rebuilt
from `gh` source that missed two lines the real binary prints, including the
code going to the Windows clipboard; an empty agent read as "the agent dies
with the session" when the distro had restarted in between. Harness inputs
also hid two script bugs: `SSH_ASKPASS` answered the prompt a reader types,
and `</dev/null` meant `[ -t 0 ]` never ran.

How to apply: name the exact condition a probe sets and compare it with the
sentence it backs. Capture real output on a pty (`TERM=dumb` stops `gh`
querying the terminal) rather than reconstructing it. Drive typed prompts
with a pty driver that answers on a regex, since `script </dev/null` hangs
forever at a passphrase prompt.

**Recurrence, 2026-10-26 (`ai/claude-accounts/`, eight pages on plans,
terms and credentials).** Sources fetched first and every price grepped; two
reviewers still found 35 problems between them. The shapes this time:

- **A cached reference was wrong.** The bundled claude-api skill's price
  table gave Sonnet 5.5 cache reads at $0.20; the live pricing page says
  $0.10. A cached table is a lead, not a source.
- **Legal text read past its words.** An ellipsis dropped a clause's own
  examples (attacks), "without prior authorization" was dropped from a
  bypass clause, and a clause's two examples ("multiple accounts",
  "automation designed to exploit the allowance") were merged into one the
  text never states. The one clause literally about creating multiple
  accounts, the page's own subject, was missed entirely.
- **Attribution drift.** An X reply by one engineer was cited as
  "Anthropic's statement"; his bio now says "formerly". Quotes taken from a
  WebFetch summary (VentureBeat) had no file behind them.
- **Copy-paste code that fails open.** An empty `ANTHROPIC_API_KEY` from a
  failed `pass show` falls through to the subscription login, and an empty
  `CLAUDE_CONFIG_DIR` makes Claude Code use the current directory as its
  config directory, picking up a repo's root `settings.json`. Both passed a
  happy-path test; both were found by a reviewer probing empty values.
- **Two official sources that disagree** (Max API credits "can't be used in
  Claude Code" against a FAQ saying `claude -p` with an API key is covered),
  presented as if only one existed.

How to apply: for legal text, quote whole clauses or keep the ellipsis
honest, and check every quoted condition (*without authorization*, *for
example*) survives the paraphrase. For copy-paste shell, test the empty and
unset cases of every variable the snippet reads, not just the set case. When
two first-party sources disagree, say so on the page.

**Recurrence, 2026-11-06 (`security/operational-persona/`, 14 pages).** Sources
fetched first and commands run in a scratch home. Two reviewers, one against the
request and rules and one grepping the sources, still found over 50 problems,
and a narrow round on only the changed sentences found nine more. The shapes:

- **A condition lost in a definition.** The recovery graph defined an edge as
  "control of A is enough to take B" and drew mail to GitHub, while the same
  section's inventory gave GitHub a second factor. One definition made six
  sentences wrong. The fix was notation that carries the condition (`A + C -> B`).
- **A probe on a machine without the condition.** `gh auth status` passed the
  fail-closed check here because this machine has no credential store. With one,
  it says logged out while `gh auth token` prints the last login's token.
- **An abstract's adjective against its table.** Goga's "37% more accounts" is
  44% against 7%, and "comparable" is 63% against 77%.
- **A worked example against the section's own rules.** Three GitHub accounts
  for one person broke the one-free-account rule the section cites. The repair,
  a managed work account, then made a Check impossible, since managed accounts
  have no public lists.
- **Checks that cannot fail visibly.** `curl -s` prints nothing on failure, so
  the "connection error" a page described never appears, and empty output reads
  as a pass. `%G?` reports `G` for a commit under the wrong address.
- **A rewrite that moved a claim.** An edit for readability put an indictment's
  allegation on the Twitter account where the source says the VPN account.
- **A reviewer can be wrong too.** One said `gpg` creates a missing `GNUPGHOME`.
  It creates only the default `~/.gnupg`; any other path is fatal.

How to apply: run each check's failure case, and run it under the condition that
would make it fail (a credential store present, a request refused). Read the
table behind an abstract's adjective. Check a worked example against every rule
and every command in its section. Run a reviewer's claim about a command before
applying it. Set the stopping rule before the narrow round.

**Recurrence, 2026-12-02 (`cs/speculative-execution/`, nine pages).** Drafted
by nine agents from primary sources, then fact-checked page by page (1,448
claims, 108 findings: 8 wrong, 3 unsupported, 97 imprecise), reviewed against
the rules and across pages, fixed, and re-checked on the 536 statements the
fixes changed (37 more). Every direct quotation survived. The new shapes:

- **A symbol lost in PDF extraction changed a claim.** "Roughly ≤15%" came out
  as "roughly  15%" and was drafted as a central value; see
  [[global-pdf-reading-without-poppler]].
- **A vendor list changed under the page.** Arm revised its affected-core
  bulletin five weeks before the session, and the draft called a 2023 archive
  copy "current". A cited USENIX PDF link also started returning 404 during
  the session.
- **A paper's headline disagrees with its own tables.** Meltdown's 503 KB/s
  against its evaluation's 582; LVI's "factor 2 to 19" holds for OpenSSL, while
  its SPEC2017 runs range from 1.7 to 12.
- **Shared facts in a brief** carried the drift to every page at once; see
  [[global-shared-facts-in-briefs]].

How to apply: date every "current" claim about a vendor's list and re-read the
live page at fact-check time. Check a headline range against the tables behind
it before quoting it for a subset of the experiments.

**Recurrence, 2026-12-18 (`ai/mcp/`, four pages).** Seven research agents
saved their sources and ran Claude Code first; drafting, nine verifiers, five
fixers and five narrow re-checks followed. The verifiers found 110 problems,
the narrow round 32 more in the fixes. The new shapes:

- **A citation's advice reversed.** Scale Labs warns against offering one
  agent both interfaces and leaving the choice to it, and found a deliberate
  split of one service the most reliable setup; the draft said "do not offer
  one service both ways", and a sibling page said the opposite.
- **A guide's worked example taken for the product's behaviour.** GitHub's
  tool-renaming guide uses `get_issue` → `issue_read` as its example; the
  server has no such alias.
- **A security floor from the first write-up.** MCP Inspector 0.14.1 came
  from Oligo's June 2025 post; a September advisory moved the floor to
  0.16.6.
- **A verdict stronger than its body.** "Most of its authors had narrowed
  it" rested on two of the five critics the page named.
- **A guard that does not guard, found only by running the attack.** A fix
  recommended `--bare` for untrusted repositories. A run showed the
  repository's `env` block still sending the request, API key included, to
  the repository's own endpoint; only `--setting-sources user` kept it out.

How to apply: to test a claim that a flag or setting protects against
something, run the attack with and without it. Take a version floor from the
advisory database (GitHub's advisories API, by package), not from the first
write-up. Check an example in a vendor's guide against the product.

**Recurrence, 2026-12-20 (`gpu/`, 24 pages).** Nine drafters, then nine
fact-checkers (about 1,950 claims, 224 findings), four rules reviewers (66),
and a narrow re-check of the sentences the fixes wrote (31 of 521, 6
percent, failed). Every sample ran under a harness, so code was rarely the problem.
The new shapes:

- **A technique's parameter wrong in a way only arithmetic shows.** The
  depth-pyramid test read four texels at a level where the rectangle can span
  three per axis, so it could cull a visible object; the checker's sweep found
  that case in a third of positions, and the talk the page cited gave the
  right level.
- **One vendor's hardware stated as every GPU's.** Workgroup memory "on the
  chip" (not on Arm's GPUs, whose guide advises against staging data in it);
  registers allocated for the worst path (not on Apple's M3 generation);
  Nvidia's two cache levels as the GPU's.
- **Evidence broader than its runs.** Chrome's WebGPU is Dawn, so the harness's
  two runners were one implementation on two drivers, not two
  implementations; a "program exited normally" claim rested on a harness that
  calls `process.exit()` itself.
- **A guard that does not guard, in a code sample.** `navigator.gpu.requestAdapter()`
  before the null check throws where `navigator.gpu` is undefined; a histogram
  that never cleared its bins passed because the sample made a fresh buffer
  each run.
- **A source read through a summary.** A tiling claim, and "by the next frame
  it is too late", rested on a fetch tool's summary of a 2014 Arm post the
  site would not serve; Arm's current guide, saved, supported a narrower form.
- **A status word from an implementation note.** "Chrome uses 100 µs" for
  timestamps, from Chrome's announcement, where Dawn's mask is 65,536 ns.

How to apply: for a parameter a page derives (a level, a size, a bound),
sweep it in a script before stating it. Name the vendor on every hardware
claim unless a source covers all of them. Say what a harness can and cannot
show next to it, as `scripts/gpu-probe/README.md` now does.

**Recurrence, 2026-12-21 (`microsoft/wsl/`, 4 pages).** Two fact-checkers,
a rules review and a re-check, on pages built mostly from runs on the
machine itself. The new shapes:

- **A probe that changed its own subject.** "Chrome with default settings
  offers no WebGPU adapter in WSL" came from headless Chrome, which adds
  `--disable-gpu` to its own command line: the run measured a browser with
  no GPU process. Its own `chrome://gpu` page showed the switch. The
  conclusion survived on a rerun with `--enable-gpu`.
- **News coverage against the release notes.** Articles said WSL 3.0 made
  virtiofs the default and that 3.1 brought "an improved graphics stack";
  the machine mounted drives over 9P, the settings reference calls virtiofs
  experimental and off, and 3.1's notes say nothing about graphics (the
  German article was labelled AI-generated).
- **Documentation narrower than behaviour.** Vite's docs say file watching
  fails under WSL "when a file is edited by Windows applications"; a raw
  inotify test showed no events on `/mnt/c` even for Linux's own writes.

How to apply: before citing a run as what a product does, read the
product's own report of how it ran (its command line, `chrome://gpu`), and
run a documented limitation's other cases too. Take a version's changes from
its release notes and the machine, never from coverage.

Related: [[project-harness-invariants]], [[global-scratchpad-lives-in-tmp]].
