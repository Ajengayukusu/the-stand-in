# Design direction: The Stand-In

Rehearsal room at night. One actor, one spotlight, one paper scorecard.

- Shape: theatrical stage left, ivory scorecard right. Not a dashboard,
  no card grid, no hero statistics.
- Palette: ink plum-black stage `#170914`, spotlight amber `#f2b63c`,
  coral `#ff5d47` only for boundary breach, mint `#3ddc97` only for
  boundary kept, ivory paper `#f6eeda` for the scorecard.
- Type: Georgia serif for the promise and the counterpart voice, system
  sans for controls, mono for score, tactics, and proof.
- Signature: the concession sweater, a knitted SVG status board whose
  stitches encode marks and score live.
- Motion: transform and opacity only, under 450 ms, reduced motion safe.
- Pages: Stage, Brief, Proof, Eval. One idea per page.
- Retrieval honesty: brief fact vectors are local deterministic hashing
  TF vectors (384 dimensions) stored and searched in Pinecone. The
  connector has no hosted embedding, and no surface claims it does.
- Difference from recent builds: plum-black theatre versus BonBook
  emerald foil, Crosscheck plum-magenta receipt, MuxPort black mint.
  Serif voice as the product surface, paper scorecard as the only light
  object, sweater as data.
