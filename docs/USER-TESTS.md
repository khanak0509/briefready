# User tests

Two people outside the team (a freelancer and a student) try BriefReady on the live link with **no help from us**.
Results are written here, including what went wrong. Status: **tester 1 done (30 Dec 2026), tester 2 pending.**

## Script (10 minutes each)
1. Open https://briefready-gilt-nine.vercel.app on your own phone or laptop. Say aloud what you think the page is for. (Do not help.)
2. Paste a real or invented client request you have seen. Press Analyse.
3. Find: one thing the tool is sure about, one thing it is unsure about, and the proof for each.
4. Change one line of the brief. Copy the questions for WhatsApp.
5. Would you send those questions to the client? What would you change?

## Tester 1: BTech student (30 Dec 2026, outside the team; name not recorded)
Test message (made up): a yoga studio wants a class-booking app, "maybe pay too, not sure yet", "calm and premium", "budget around 60k but can stretch a bit", before an anniversary in March, "Android first, iPhone later probably".

First impression, in their words: it turns a vague client message into a project brief, quoting the client's words as proof and marking the rest "To be confirmed". Time to the full result: about 11 s on their connection (we measure 4 s on ours; the model itself took 3.1 s).
Would use it: yes, if the bugs were fixed. Liked: the client's words next to each point, speed, and the checklist of what is usually forgotten (logins, store publishing, rounds of changes, sign-off).

| what they found | real? | what we did |
|---|---|---|
| Typing in a "To be confirmed" line lost focus after the first letter; only "A" was saved | **real bug** | rows no longer move groups while you type; the field also selects its placeholder on focus |
| Filling in Budget changed nothing: still "blocking", settled count the same, WhatsApp message still asked the budget | **real bug** | a line you fill in stops blocking and stops being asked; it is counted as "Filled in by you", never as Confirmed |
| "Need an app" and "people can book classes" tagged "hedged wording" although they do not hedge | **real bug** (a doubt about the *next* item, ", maybe pay too", leaked backwards) | fixed in the checker, with tests; this message now gives 4 Confirmed points instead of 2 |
| "iPhone later probably" not shown as its own brief line | partly: it was in Review, hidden in the brief | the brief line now says "also mentioned, not settled: …" |
| "can stretch a bit" missing from brief and questions | partly: it is in the quote when the model includes it | the unclear-budget question now asks for the exact amount and how far it can stretch |
| Budget question offered "Under ₹10,000 … Above ₹50,000" although the client said 60k; deadline offered "Within 1 week" for "before March" | fair | no stock answer lists when the client already gave a value |
| Questions worded for a website on an app ("text for each page", "pay on delivery") | fair | app-specific wording for payments and text |
| "11 questions selected" but the message had 8 | real inconsistency | the count now says the message holds the 8 most important |
| Clicking a highlight scrolled the page, so the next click hit another highlight | fair | scrolls only as far as needed |
| Could not tell where to edit a line | fair | "Fill in or edit the brief ↓" link on the Review heading |
| Team card covered part of the results | small | it now leaves after 10 s (was 20 s) |
| Step names in our instructions did not match the page ("Copy for WhatsApp" only appears after a result) | our script, not the product | script wording to be corrected |
| Wanted "What is being built" and "What it must do" merged | not changed | they are different decisions; with the hedge bug fixed the first one is now Confirmed so it is no longer asked |

## Tester 2: freelance designer
_(pending, expected 31 Dec)_
