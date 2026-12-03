---
name: global-pdf-reading-without-poppler
description: This machine has no poppler, so the Read tool cannot render PDF pages; research needs a text extractor, and extraction can silently drop symbols
metadata:
  type: feedback
---

2026-12-02, research for `cs/speculative-execution/`. The Read tool failed on
PDFs with "pdftoppm is not installed", and neither poppler nor a Python PDF
library is present. A standard-library extractor written into the scratchpad
read most papers (Flate, LZW and ASCII85 streams, ToUnicode maps), and the
research agents worked from its output. Its limits showed up as findings:

- It drops glyphs from math fonts. Panda et al.'s "roughly ≤15%" came out as
  "roughly  15%", the draft read it as "about 15 percent", and only a checker
  that decoded the embedded font's encoding found the "≤".
- It cannot read PDFs set in Type 3 bitmap fonts (the JILP TAGE paper); the
  agent used the author's HAL deposit instead.
- It cannot decode encrypted PDFs; a checker read two of those (Smith 1981,
  Kaeli and Emma 1997) through the Read tool.

Hypothesis: environment. Every PDF-heavy session on this machine meets this,
and the scratchpad, extractor included, is wiped on restart.

**How to apply:** ask whether poppler-utils can be installed, which lets the
Read tool render pages. Until then, have an extractor in place before briefing
research agents, and treat a doubled space or a gap in extracted text where a
symbol should be as a finding to resolve, not to round.

Related: [[global-scratchpad-lives-in-tmp]].
