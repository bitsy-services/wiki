# Neuralese — Writing Standard

These pages explain neuralese, the vectors a neural network passes to itself or
to another network in place of words, to a reader who is a strong engineer with
no machine-learning background. They cover why a model would reason outside
tokens, the mechanisms that do it, what has been measured, and what it costs
the people who oversee a model. `_index.md` is the section's landing page and
the wiki's link target for "neuralese" as a concept.

The section sits beside `../llm/`, not inside it. Each page there is the manual
for one part of a transformer, under eight fixed headings. These pages are
about a change to the loop that runs the transformer, and about what that
change does to agents and to oversight, so the eight headings do not apply.
The rest of `../llm/CLAUDE.md` does: no bare jargon, cite the source at the
claim, one concept per page, length follows the concept.

## One reader question per page

Each page answers one question a reader brings, and its first paragraph is the
answer. The rest of the page follows the questions a cold reader asks next, in
the order they arise. A page closes with `## Related` and `## Sources`.

## Vocabulary

- When a sentence is about a transformer's insides, use the words pinned in
  `../llm/glossary.md`: *row*, *block*, *residual stream*, *unembedding*,
  *logits*, *KV cache*. Gloss each on its first use on the page, and link it.
- *Neuralese* names the vectors, not a method. The methods have their own
  names: filler tokens, continuous thought, recurrent depth.
- Write *chain of thought* in full. *CoT* appears only inside quotations.
- Gloss *latent* where it first appears on a page: computed in the hidden
  states and never written out as tokens.

## Measured, proved, forecast

Most of this literature is recent and small-scale, and a result is easy to
state more broadly than it was found.

- A result carries its setting in the sentence that states it: the model and
  its size, the benchmark, the baseline.
- Keep three kinds of claim apart: what a paper measured; what it proved, with
  the assumption the proof needs; and what anyone forecasts. *AI 2027* is a
  scenario, and the pages report it as one.
- A company's statement about its own models is reported as that company's
  statement.

## Quarantine what rots

Whether any lab's production models reason in neuralese can change without
notice. That goes in one dated `## Status` section on `_index.md`, and the
other pages link to it rather than restating it.

## Examples

GPT-2 small is the worked example for arithmetic, as in `../llm/`: a
50,257-token vocabulary, rows 768 numbers wide, 12 blocks. Where a deployed
reasoning model is needed, use the AI section's running example, Claude Code
writing a page for this wiki, and never invent a transcript or a quotation
from it.
