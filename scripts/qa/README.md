# Live-site checks (run by hand, not part of `npm test`)

Three small scripts that drive a real Chrome against the deployed site. They are how we checked the live product before
submitting (the Round 2 PDF quotes them). They are not in CI, because they need a browser and the network.

```bash
npm i --no-save puppeteer-core axe-core        # not project dependencies on purpose
BRIEFREADY_URL=https://briefready-gilt-nine.vercel.app node scripts/qa/flows.mjs   # 13 interaction checks, plus a clipboard read that is skipped when the browser cannot do it
BRIEFREADY_URL=... node scripts/qa/axe.mjs                                          # accessibility audit (axe-core)
BRIEFREADY_URL=... node scripts/qa/sweep.mjs                                        # layout at 320, 375, 390, 768, 1024, 1280, 1440 px
```

`CHROME=/path/to/chrome` if Chrome is not at the macOS default path. `flows.mjs` prints one `PASS`/`FAIL` line per check
(palette, proof drawer, two-way highlight tracing, editing and reset, copy, "keep in my browser" making no network call,
rules-only labelled fields) and any console errors. axe runs on the home view and on the open editor; run it a couple of
seconds after load, because a contrast check taken mid-animation gives a false positive.
