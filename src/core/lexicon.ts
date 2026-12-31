// Static word lists in English, Hinglish and Devanagari Hindi. Everything the user sees about "possible readings" comes
// from here, never from the model. Every list is a regex: this file knows the words, context.ts decides how far each
// one reaches, and verify.ts decides what it means for a point.
// Used by context.ts (negation, hedge, soft, limit, past, approx, lacks), rules.ts (the VAGUE scan) and values.ts
// (RELATIVE_DATE_RE). Each list is pinned in tests/lexicon.test.ts and tests/context.test.ts. A new word needs a test
// for the phrase that proves it and one for the look-alike it must NOT catch. Most guards below ("(?! ...)") exist
// because a harmless phrase was flagged: "Good morning", "Best regards", "fast food", "a quick question", "the
// About page".

export interface VagueEntry {
  id: string;
  re: RegExp;
  decisionId: string | null; // which decision the wording affects (null = general: it counts against any point)
  readings: string[]; // two or three things the client could mean; asking which one is the question to send
}

const v = (id: string, re: string, decisionId: string | null, readings: string[]): VagueEntry => ({
  id, re: new RegExp(re, 'iu'), decisionId, readings,
});

// Wording that sounds like a requirement but is not one. Each entry names the decision it blurs (deadline, budget,
// page_count, design_style) or null, and 2-3 readings the freelancer can offer ("Could mean: ..."; pinned by
// tests/lexicon.test.ts, 'every entry offers two or three distinct readings'). The readings are written once, here,
// so no model can invent them.
// Notes on entries that look odd:
//  - quick/few: "a few days" is a deadline word, so `few` leaves days/weeks/months to `quick`.
//  - proper: the loosest list. "good", "best", "nice" skip greetings and sign-offs, and "zyada/jyada" skips
//    "se zyada nahi" and "zyada nahi hai": "₹30,000 se zyada nahi" is a limit, "budget zyada nahi hai, 15-20k total
//    chalega" a statement of fact, and flagging the amount as vague was a real bug (tester 2, docs/USER-TESTS.md).
//  - like: a named product ("like Zomato", "jaise") is a reference whose scope is unknown: look, features, or both?
//  - same: "same budget as last time" points at something we were never given, so the budget stays open.
export const VAGUE: VagueEntry[] = [
  v('modern', '\\bmodern\\b|\\bcontemporary\\b|\\bsleek\\b|\\bstylish\\b|\\btrendy\\b', 'design_style',
    ['a minimal, clean layout', 'a current off-the-shelf template', 'a fully custom visual design']),
  v('simple', '\\bsimple\\b|\\bclean\\b|\\bminimal(?:ist)?\\b|\\bbasic\\b|\\bsimple sa\\b', 'design_style',
    ['few pages and little content', 'a plain visual style', 'easy for users to operate']),
  v('professional', '\\bprofessional\\b|\\bpremium(?: (?:feel|look))?\\b|\\bhigh[- ]quality\\b|\\bpolished\\b|\\bnice\\b(?! (?:to (?:have|meet|hear|talk)|talking|meeting|day|weekend))|\\bgood[- ]looking\\b|\\battractive\\b|\\bbeautiful\\b|\\bsundar\\b|\\bmast\\b|\\bbadhiya\\b|\\bacha(?:a)? look\\b',
    'design_style', ['matching the look of a specific brand or competitor', 'a standard template with good typography', 'custom design work']),
  v('creative', '\\bcreative\\b|\\bunique\\b|\\bcatchy\\b|\\beye[- ]catching\\b|\\bwow\\b', 'design_style',
    ['an unusual layout or animation', 'distinctive branding', 'just something that stands out']),
  v('quick', '\\bas soon as(?: possible)?\\b|\\bquick(?:ly)?\\b(?! (?:question|call|chat|note))|\\bfast\\b(?! food)|\\bsoon\\b|\\basap\\b|\\bin a bit\\b(?! of)|\\b(?:a few|a couple of) (?:days|weeks|months)\\b|\\burgent(?:ly)?\\b|\\bimmediately\\b|\\bright away\\b|\\bjaldi\\b|\\bjald\\b|\\bturant\\b|\\bsabse pehle\\b',
    'deadline', ['within days', 'within a couple of weeks', 'a specific date not yet stated']),
  v('cheap', '\\bcheap(?:ly)?\\b|\\baffordable\\b|\\blow[- ]cost\\b|\\blow budget\\b|\\bbudget[- ]friendly\\b|\\bsast[aei]\\b|\\bkam budget\\b|\\breasonabl[ey] (?:price|pricing|priced|budget|rates?|cost|amount|quote)\\b',
    'budget', ['a very small fixed amount', 'the lowest quote wins', 'a range not yet stated']),
  v('few', '\\b(?:a few|a couple of)\\b(?! (?:days|weeks|months|times|friends|people|questions|things))|\\bsome\\b(?= pages| sections| screens)|\\bseveral\\b|\\bhandful\\b|\\bkuch\\b(?= pages| screens)|\\bthode\\b',
    'page_count', ['2 to 3', '4 to 6', 'a number to be agreed']),
  v('easy', '\\buser[- ]friendly\\b|\\beasy to use\\b|\\bintuitive\\b|\\beasy\\b|\\bsimple to use\\b|\\bsmooth\\b|\\bseamless(?:ly)?\\b', null,
    ['usable without training', 'mobile-friendly', 'fewer clicks than a named competitor']),
  v('performance', '\\bsnappy\\b|\\blightweight\\b|\\blight[- ]weight\\b', null,
    ['loads within a stated number of seconds', 'works on slow mobile data', 'a small download size']),
  v('exact', '\\bpixel[- ]perfect\\b', 'design_style',
    ['matches a supplied design file exactly', 'looks consistent on every screen size']),
  v('worldclass', '\\bworld[- ]class\\b|\\bstate[- ]of[- ]the[- ]art\\b|\\btop[- ]notch\\b', null,
    ['as good as a named competitor', 'uses a specific new technology', 'simply good quality work']),
  v('scalable', '\\bscalable\\b|\\brobust\\b|\\bsecure\\b|\\bflexible\\b|\\bpowerful\\b|\\breliable\\b', null,
    ['handles a stated number of users', 'follows a named standard', 'no specific requirement yet']),
  v('etc', '\\betc\\b\\.?|\\band so on\\b|\\band more\\b|\\bwhatever\\b|\\bor something\\b|\\bor so\\b|\\bsomething like\\b|\\bkind of\\b|\\bsort of\\b|\\bwagera\\b|\\bvagairah\\b',
    null, ['the full list has not been given', 'examples only, more may follow']),
  v('same', '\\bsame (?:\\w+ ){0,2}as (?:last time|before|the old|my old|previous)\\b|\\bas before\\b|\\blike last time\\b|\\bpehle jaisa\\b|\\bpurane jaisa\\b',
    null, ['a reference you have not shared', 'repeat an earlier project exactly']),
  v('like', '\\blike (?:zomato|swiggy|amazon|flipkart|uber|airbnb|instagram|facebook|whatsapp|netflix|google|apple|paytm|zepto|myntra|\\w+\\.(?:com|in))\\b|\\bjaise\\b',
    null, ['the same overall look', 'the same features', 'only a similar idea']),
  v('proper', '\\bproperly\\b|\\bas needed\\b|\\bas required\\b|\\bas appropriate\\b|(?<!\\b(?:all the|at) )\\bbest\\b(?! (?:regards|wishes|of both|of luck))|\\bbetter\\b(?! late)|\\bgood\\b(?! (?:morning|afternoon|evening|night|day|luck|news|to (?:have|go|know|hear)))|\\bdecent\\b|\\breasonable\\b|\\baccha\\b(?! hoga)|\\bachha\\b(?! hoga)|(?<!\\bse )\\bjyada\\b(?!\\s+(?:nahi|nhi|nahin)\\b)|(?<!\\bse )\\bzyada\\b(?!\\s+(?:nahi|nhi|nahin)\\b)|\\bthod[ai]\\b|\\bekdum\\b|\\bkuch\\b(?! (?:nahi|nhi|nahin|bhi|pages|screens))',
    null, ['a quality bar that has not been defined', 'a preference you can show with an example']),
];

// Hedging / optionality: a wish, not a requirement. The client is not unsure ("maybe"), they say it is optional. Both
// end in Unclear, with different reasons shown ("optional wording" here, "hedged wording" for HEDGE_RE). "not
// optional" is a firm requirement, hence the lookbehind (tests/lexicon.test.ts, '"not optional" is a firm
// requirement').
export const SOFT_RE = new RegExp(
  [
    'would be nice', 'nice to have', 'good to have', 'bonus', '(?<!not )optional', 'not (?:mandatory|compulsory|a must)', 'ideally', 'if time(?: permits)?',
    'if (?:the )?budget allows', 'phase 2', 'second phase', 'later on', 'baad m(?:ein|e|ai)(?: dekh(?:enge|te hain))?', 'acc?h?ha hoga',
    'could also', 'may also', 'maybe later', 'wishlist',
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// Devanagari Hindi. \b only knows ASCII letters, so these use lookarounds and sit outside the \b lists below.
const HI_NO = '(?:नहीं|नही)(?![\\p{L}\\p{M}])';
const HI_NOT_DECIDED = `(?<![\\p{L}\\p{M}])(?:पता|सोचा|तय|फाइनल|तय किया)\\s+${HI_NO}`;
// Doubt about the thing itself: "not sure", "maybe", "ho sake toh", "abhi socha nahi". Confirmed becomes Unclear,
// never excluded. The last Hinglish pattern ("socha/decide/fix/final nahi") means "not decided yet", and it appears a
// second time in NEG_IGNORE_RE below so that the "nahi" is not read as a refusal. Keep the two in step. Before both
// existed, "Payment ka abhi socha nahi" and "Deadline abhi fix nahi hai" were turned into "not needed"
// (samples/gold/PROMPT-LOG.md, heldout ho-hing-02 and the dev-14 miss); pinned by tests/gold.test.ts, 'dev-14:
// "Payment ka abhi socha nahi" ...' and, for Devanagari, tests/stress.test.ts, 'reads "पता नहीं" and "सोचा नहीं" as
// not decided yet, not as a refusal'.
export const HEDGE_RE = new RegExp(
  [
    'not sure', 'don\'?t think', 'i think', 'i guess', 'maybe', 'perhaps', 'probably', 'might', 'shayad',
    'pata (?:nahi|nhi|nahin)', 'ho sake toh?', 'dekhte hain', 'sochenge', 'don\'?t know', 'not (?:really|fully|100%) sure', 'if possible', 'if it\'?s possible', 'if feasible', 'agar possible', 'not certain',
    'unsure', 'i doubt', 'not decided', 'yet to decide', 'tbd',
    // a condition is not a decision: "30k, subject to approval", "pending sign-off", "depends on the scope"
    'subject to', 'pending (?:approval|sign[- ]?off|confirmation)', 'depend(?:s|ing) on', 'provided (?:that|we)', 'once (?:it is |it\'?s )?approved', 'if (?:it is |it\'?s |we get |we are )?approved', 'agar approve',
    // "the logo is basically done" is not "the logo is done" (found while recording the "make it pop" sample)
    '(?:basically|almost|nearly|more or less|pretty much) (?:done|ready|finished|complete|final|sorted)', 'kind of', 'sort of',
    '(?:socha|decide|fix|final|tay|dekha)(?: kiya)? (?:nahi|nhi|nahin)(?: hai)?',
  ].map((s) => `\\b${s}\\b`).join('|') + `|(?<![\\p{L}\\p{M}])शायद(?![\\p{L}\\p{M}])|${HI_NOT_DECIDED}`, 'iu');

// Negation before the quoted words. Limits ("no more than 5 pages") are NOT exclusions.
// The last two alternatives, bare `no` and `not`, are catch-alls. That is safe only because NEG_IGNORE_RE blanks the
// harmless phrases first ("no problem", "not sure", "no wait"); a new look-alike goes there, not here. `no,` is not a
// negation: "No, we need a blog" (tests/context.test.ts, 'negation: not ruled out').
export const NEG_PRE_RE = new RegExp(
  [
    'do\\s?n\'?t(?: really)? (?:need|want|require)', 'dont need', 'do not (?:need|want|require)',
    'does\\s?n\'?t need', 'no need(?: for| of| to)?', 'not (?:needed|required|necessary)',
    'do(?:n\'?t| not) (?:add|include|build|make|put|use|show|keep|give|choose|pick|print|bring)', 'avoid', 'leave out', 'bina',
    'never', 'without', 'skip', 'exclude', 'excluding', 'except', 'no longer', 'not\\s+(?:a|an|the)\\b',
    'won\'?t need', 'we\\s?n\'?t need', 'no\\b(?!\\s*,|\\s+(?:more|less|later|earlier|sooner)\\s+than)', 'not\\b',
  ].map((s) => `(?:\\b${s})`).join('|') + '|(?<![\\p{L}\\p{M}])बिना(?![\\p{L}\\p{M}])', 'iu');

// Hindi-English word order: "online payment nahi chahiye", "blog section nahi chahiye", "chat mat banao".
// Up to two nouns may sit in between, but never another verb: "payment chahiye blog nahi" keeps payment.
const GAP = '(?:(?!(?:chahiye|hai|hain|ho|hona|karna|and|aur|or|ya|but|par|lekin|bina)\\b)[\\p{L}-]+\\s+){0,2}';
const MAT = 'mat\\s+(?:do|dena|\\p{L}+(?:ao|na|iye|iyega|o))\\b'; // needs a verb, so "yoga mat" is safe
// After the quote: Hindi word order ("X nahi chahiye", "chat mat banao"), "X ke bina", English "X is not needed", and
// Devanagari "X नहीं".
export const NEG_POST_RE = new RegExp(
  `^\\s*${GAP}(?:(?:nahi|nhi|nahin)\\b|${MAT})|^\\s*ke\\s+bina\\b(?!\\s+(?:nahi|nhi|nahin))` +
  `|^\\W*(?:\\p{L}+\\s+)?(?:(?:is|are|will be)\\s+)?(?:not|isn'?t|aren'?t)\\s+(?:really\\s+)?(?:needed|required|necessary)\\b` +
  `|^\\s*(?:[\\p{L}\\p{M}]+\\s+){0,2}${HI_NO}`, 'iu');
// The same cues when they sit inside the quote itself ("blog nahi chahiye" quoted whole).
export const NEG_INSIDE_RE = new RegExp(`\\b(?:nahi|nhi|nahin)\\b|\\b${MAT}|(?<![\\p{L}\\p{M}])${HI_NO}`, 'iu');

// Words that look like a negation but do not exclude anything. Blanked out before the negation check (findNegation in
// context.ts). Every line was added after a real message was read as a refusal. A look-alike missing from this list
// shows a wanted feature as "not needed" next to a verified quote, which is the failure users trust least (tester 2,
// docs/USER-TESTS.md). Pinned by tests/context.test.ts, 'negation: not ruled out' and tests/stress.test.ts ('a
// self-correction is never read as a refusal', 'Hinglish "nahi hai" says something is not there').
export const NEG_IGNORE_RE = new RegExp(
  [
    // double negatives mean "needed": "not without X", "can't do without X", "X ke bina nahi chalega"
    "(?:can'?t|cannot|won'?t|don'?t|not|never)(?:\\s+\\w+){0,3}\\s+without", 'ke\\s+bina\\s+(?:nahi|nhi|nahin)',
    'not (?:just|only|sure|certain|too|very|that|yet|decided|bad|optional|mandatory|compulsory|a must)',
    "(?:do not|don'?t) (?:need|want) (?:just|only)", "(?:do not|don'?t) (?:forget|miss|worry|mind)",
    'no (?:problem|issues?|doubt|rush|hurry|worries)', 'not a problem', 'why not',
    // what the client has today, not what they refuse: "we have no website yet"
    "(?:(?:we|i)(?: \\w+)? have|there(?:'s| is| are)) no(?! (?:need|requirement))", '(?:we|i) never had',
    'pata (?:nahi|nhi|nahin)', 'kyu?n? (?:nahi|nhi|nahin)', '(?:nahi|nhi|nahin) toh?',
    // a self-correction, not a refusal: "no wait, 10 Jan", "wait no, make it 5", "no no, 20k"
    'no,?\\s+(?:wait|actually|sorry|make|let\'?s|change|i meant)', 'wait,?\\s+no', 'no,?\\s+no(?!\\s+(?:need|more|longer))', 'nahi,?\\s+nahi',
    // a double negative says it IS needed: "we don't not need a contact page"
    "(?:do\\s?n'?t|do not|does\\s?n'?t|does not|won'?t|will not|can'?t|cannot)\\s+not\\s+(?:need|want|require|have)",
    // "nahi hai" says something is not there ("photos humare paas nahi hai", "budget zyada nahi hai"), it does not refuse it.
    // Refusals are "nahi chahiye", "nahi lena", "mat karo", "bina".
    // ...except "login ki zaroorat nahi hai" / "need nahi hai": that one IS a refusal (Pankaj's break-it test)
    '(?<![zj]a+r(?:oo?|u)+rat\\s)(?<!need\\s)(?:nahi|nhi|nahin)\\s+(?:hai|hain|tha|the|hoga|hogi)',
    // "not decided yet" is not "not needed": "abhi socha nahi", "deadline fix nahi hai", "decide nahi kiya"
    '(?:socha|decide|fix|final|tay|dekha)(?: kiya)? (?:nahi|nhi|nahin)(?: hai)?',
  ].map((x) => `\\b${x}\\b`).join('|') + `|${HI_NOT_DECIDED}`, 'giu');

// A negation stops here and does not reach the words that follow ("no blog, only a contact form": the contact form
// stays).
export const NEG_STOP_RE = new RegExp(
  [
    '\\b(?:only|just|sirf|instead)\\b', // "no blog, only a contact form"
    ',\\s*(?:(?:please|pls|also|and|we|i)\\s+)*(?:need|want|add|include|make|build|keep)\\b', // "no blog, add a gallery"
    "\\b(?:(?:not|isn'?t|aren'?t)\\s+(?:needed|required|necessary)|nahi|nhi|nahin)\\b[^,]*,", // "blog not needed, form ..."
  ].join('|'), 'giu');
// Same idea for past prices: ", my budget is ..." / ", I can do ..." starts the client's own statement ("Agency quoted
// 60k, I can do 30k").
export const PAST_STOP_RE = /,\s+(?:(?:so|and|toh?)\s+)?(?:(?:my|our|mera|hamara)\s+budget|i|we)\b/giu;
export const SOFT_STOP_RE = /\b(?:is|are|would be)\s+(?:optional|nice|good|great|a bonus)\b[^,]*,/giu; // "blog is optional, form ..."
// "no blog, contact form is needed": the need is stated after the words
export const NEED_POST_RE = /^\s*(?:[\p{L}-]+\s+){0,2}?(?:(?:is|are)\s+)?(?:needed|required|a must|must|chahiye|zaroori)\b/iu;

// Limits need an amount next to them: "within 2 weeks" is a limit, "within the app" is not.
// A limit is a ceiling or floor on a number, so its "no" or "not" must not turn the item into an exclusion
// (tests/context.test.ts, 'limits are not exclusions'). LIMIT_RE covers words before the amount, LIMIT_POST_RE
// after it.
const AMT = '(?:₹|\\$|(?:rs|inr|an?|one|two|three|four|five|six|seven|eight|nine|ten|twenty|ek|do|teen|char|paanch|das|dedh|dhai)\\b|\\d)';
export const LIMIT_RE = new RegExp(
  "\\b(?:no more than|not more than|no less than|at most|up to|upto|maximum|max|(?:can ?not|can'?t|not) exceed|can'?t go (?:beyond|above|over)" +
  "|(?:do not|don'?t|cannot|can'?t|won'?t)\\s+(?:\\w+\\s+){1,4}?more than|not (?:above|over)|nothing (?:above|over)|under|below|at least|minimum|min|within)" +
  `(?:\\s+(?:budget|price|pages|of|is|hai|about)){0,3}\\s*${AMT}`, 'iu');
// the same after the amount: "5 pages max", "30k se zyada nahi", and "50K (NOT MORE!!)", which was once shown as an
// excluded budget (tests/stress.test.ts, '"50K (NOT MORE!!)" is a budget limit, not an excluded budget').
export const LIMIT_POST_RE = /(?:\bmax(?:imum)?|\btops|\bat most|\bor less|\b(?:not|no) more(?! than)|\bnot (?:above|over|beyond)|\bse (?:zyada|jyada|upar|kam) (?:nahi|nhi|nahin|mat)|\b(?:zyada|jyada) (?:nahi|nhi|nahin)(?!\s+hai)|\btak\s+hai)\b/iu;

// Reference to a price/date that belongs to the past or to someone else. verifyItem drops such a number instead of
// asking about it. "last date to register" must stay a date, so "last" only counts with time, year, developer,
// agency... (tests/edge.test.ts, '"last date to register" is a date, not the past'; tests/lexicon.test.ts, 'past or
// other-party cues').
export const PAST_RE = new RegExp(
  [
    'last (?:time|year|developer|dev|agency|vendor|designer|freelancer|project|website|site|quote)',
    'previous(?:ly)?', 'used to', 'was charged', 'had charged', 'charged', 'quoted', 'quote[sd]?',
    'another (?:agency|developer|freelancer|vendor|company)', 'other (?:agency|developer|freelancer|vendor|company)',
    'competitors?', 'my friend', 'they (?:charged|quoted)', 'purane', 'pichle',
    'my (?:cousin|brother|sister|neighbou?r|colleague|relative|uncle|aunt)', 'paid', 'spent', 'cost(?:s|ed)? (?:me|him|her|them|us)',
    'ex[- ](?:developer|dev|agency|vendor|designer|freelancer)', '(?:old|earlier) (?:developer|dev|agency|vendor|designer|freelancer)',
    // Hinglish: "pehle wale developer ne", "mere bhai ne", "agency ne bola tha", "usne 50k manga"
    '(?<!sabse )pehle(?! (?:design|phase|page|version|logo|website|app|android|ios)\\b)',
    '(?:agency|developer|dev|vendor|designer|freelancer|company)(?: wal[ei])? ne',
    'mere (?:\\w+ )?(?:bhai|dost|friend|cousin|chacha|papa) ne', '(?:us|un|unho)ne',
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// Cues AFTER the amount: "₹40,000 was the fee on my last project", "40k, that is what we paid last year".
export const PAST_POST_RE = /\b(?:(?:was|were) (?:the |our |my )?(?:fee|price|cost|charge|quote|budget)|on my (?:last|previous|old|earlier)|for my (?:last|previous|old|earlier)|we paid|i paid)\b/iu;

// A correction cue marks a later statement that replaces an earlier one.
// "make it" only counts before a new value ("make it 30k"); "make it modern" replaces nothing.
// Not used by any caller yet (Ctx.correction in context.ts); it is the signal Round 3 improvement C would build on.
export const CORRECTION_RE = /\b(?:actually|instead|rather|on second thought|scratch that|make (?:it|that) (?=₹|\$|rs|\d|(?:one|two|three|four|five|six|seven|eight|nine|ten)\b)|change (?:it |that )?to|now it'?s|update(?=\s*[:–-])|updated (?=budget|deadline|date|price|count)|correction(?=\s*[:–-])|stretch to|can go (?:up )?to|can stretch)/iu;

// Dates that are only relative: they cannot be written into a brief, so verifyItem makes them Unclear ("a relative
// date; ask for the actual date") and parseDate returns { relative: true } for them. Covers Hinglish ("kal tak",
// "agle hafte"). Pinned by tests/edge.test.ts, 'relative dates and soft wishes never become Confirmed'.
const COUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|das)';
const DAYNAME = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
export const RELATIVE_DATE_RE = new RegExp(
  [
    'today', 'tonight', 'tomorrow', 'day after', `next (?:week|weekend|month|year|${DAYNAME})`, `this (?:week|month|weekend|${DAYNAME})`,
    'end of (?:the |this |next )?(?:week|month|year)', `(?:in|within) ${COUNT} (?:days?|weeks?|months?)`, '\\d+ (?:days?|weeks?|months?)',
    `(?:by )?${DAYNAME}`, 'asap',
    'kal tak', 'aaj', 'parso', '(?:agle|agli|is) (?:hafte|mahine|week|month)', `${COUNT} (?:din|hafte|mahine)`,
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// "about 6 pages", "around 50k": an approximate number is not a settled one. `about` only counts before a number or a
// number word, so the page name in "Home, About, Services" is safe (tests/stress.test.ts, '"About" as a page name
// is not "about 5"').
export const APPROX_RE = /(?:\babout(?=\s+(?:[\d₹$]|(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|fifty|ek|do|teen|char|paanch|das|dedh)\b))|\baround|\bapprox(?:imately|\.)?|\broughly|\bnearly|\balmost|\bclose to|\bsomewhere (?:around|near|in|between)|\bsomething (?:in|like|around|near)\b|\bballpark|\bin the (?:range|region|ballpark) of\b|\bor so\b|(?<![\p{L}\p{N}])(?:लगभग|करीब|क़रीब|तकरीबन|के आसपास|के आस-पास)(?![\p{L}\p{N}])|\bke aas[- ]paas\b|\bke kareeb\b|\blagbhag\b|~)/iu;

// "photos humare paas nahi hai abhi", "we don't have any photos", "no logo yet": a fact about today, not a decision.
// The thing is still needed, and the open question is who supplies it. The user-test bug behind it: this exact
// sentence was Confirmed as "Not needed" (docs/USER-TESTS.md, tester 2). verifyItem turns the exclusion back into a
// requirement for every decision, but only demotes Confirmed to Unclear for media_assets, content_text,
// hosting_domain, features and backend_data (the things somebody has to supply). Pinned by tests/stress.test.ts,
// 'Hinglish "nahi hai" says something is not there, it does not refuse it'.
export const LACKS_RE = new RegExp(
  [
    '\\bpaas\\b(?:\\s+\\p{L}+){0,3}\\s+(?:nahi|nhi|nahin)\\b',
    "\\b(?:we|i)\\s+(?:do\\s?n'?t|do not|haven'?t|have not|don'?t yet)\\s+(?:yet\\s+)?(?:have|got)\\b",
    '\\b(?:nahi|nhi|nahin)\\s+hai\\s+abhi\\b',
    '\\bno\\s+(?:\\w+\\s+){0,2}yet\\b',
    '\\bnot (?:available|ready|made|created) yet\\b',
  ].join('|'), 'iu');
