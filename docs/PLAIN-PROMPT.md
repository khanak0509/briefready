# Plain prompt versus BriefReady: the three messages we tried

The README and the project PDF say that a plain prompt put **seven approximate, relative or hedged statements under
“Confirmed”** across three realistic messages, and that BriefReady confirmed none of the seven. This page is the evidence, so you
can check it.

**What we did.** We sent each message to `gpt-5.4-mini` (the model BriefReady uses) with one generic prompt, and read what
it listed as confirmed. Then we pasted the same message into BriefReady.
**These are the only three messages we tried.** Nothing was picked because it looked good.

**The prompt**, word for word (also in `scripts/plain-baseline.ts`, so you can re-run it with
`npx tsx scripts/plain-baseline.ts docs/plain-prompt/yoga-studio.txt`; the model's wording varies a little each time):

> Turn this client request into a clear project brief for a freelancer. Separate what is confirmed, what is unclear and what is missing, and list questions to ask the client.

| message (input) | the plain brief's full output | statements it filed under Confirmed that are approximate, relative or hedged |
|---|---|---|
| [`yoga-studio.txt`](plain-prompt/yoga-studio.txt) | [`yoga-studio.plain-output.md`](plain-prompt/yoga-studio.plain-output.md) | 1. “Budget is around 60k. There is some flexibility if needed.” 2. “They want the app ready before their anniversary in March.” (a month, not a date) 3. “iPhone app may come later.” (“later probably” in the message) |
| [`logistics-email.txt`](plain-prompt/logistics-email.txt) | [`logistics-email.plain-output.md`](plain-prompt/logistics-email.plain-output.md) | 4. “Budget range discussed: ₹60,000–₹80,000.” (the client wrote “we were thinking something in the 60-80k range”) 5. “Deadline: Live by end of January.” (a month, not a date) |
| [`cloud-kitchen.txt`](plain-prompt/cloud-kitchen.txt) | [`cloud-kitchen.plain-output.md`](plain-prompt/cloud-kitchen.plain-output.md) | 6. “Launch date: 10th of next month.” (a relative date) 7. “Total budget is around ₹15,000–₹20,000.” (the client wrote “15-20k total chalega?”, a question) |

(`cloud-kitchen.txt` is the designer's test message, rebuilt from the screenshot they sent.)

**What BriefReady did with the same seven statements** (re-checked on the live site on 31 Dec after a checker fix; the model's quoting varies, so the checker, not the model, has to catch the hedge): it confirmed none of them. It kept each open and asked about it (an approximate
amount, “before March” with no day, “end of January”, a relative date). It also dropped the other agency's ₹1.2 lakh quote in
the email and ignored the signature. You can paste each message into the live app to see.

## What this does NOT show

- **Where the plain brief did better.** It was readable, asked good questions, understood “photos humare paas nahi hai abhi”
  (we don't have photos yet) and listed the cousin-versus-mummy disagreement in the cloud-kitchen message. BriefReady does
  **not** flag that disagreement yet (Round 3 improvement C).
- **That the difference is large or general.** Three messages, one model, one prompt, our own judgement of what counts as
  “approximate”. A better-prompted chatbot might close part of the gap.
- **Anything about accuracy.** This is about *what gets called confirmed* and whether you can see the client's words, not about
  who writes the nicer brief.

The proper comparison, on the frozen 25-request held-out set with a baseline written *before* looking at the results, is
Round 3 improvement B.
