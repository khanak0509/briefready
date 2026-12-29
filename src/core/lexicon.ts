// Static word lists. Everything the user sees about "possible readings" comes from here,
// never from the model.

export interface VagueEntry {
  id: string;
  re: RegExp;
  decisionId: string | null; // which decision the wording affects (null = general)
  readings: string[];
}

const v = (id: string, re: string, decisionId: string | null, readings: string[]): VagueEntry => ({
  id, re: new RegExp(re, 'iu'), decisionId, readings,
});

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
  v('proper', '\\bproperly\\b|\\bas needed\\b|\\bas required\\b|\\bas appropriate\\b|(?<!\\b(?:all the|at) )\\bbest\\b(?! (?:regards|wishes|of both|of luck))|\\bbetter\\b(?! late)|\\bgood\\b(?! (?:morning|afternoon|evening|night|day|luck|news|to (?:have|go|know|hear)))|\\bdecent\\b|\\breasonable\\b|\\baccha\\b(?! hoga)|\\bachha\\b(?! hoga)|\\bzyada\\b|\\bthod[ai]\\b|\\bekdum\\b|\\bkuch\\b(?! (?:nahi|nhi|nahin|bhi|pages|screens))',
    null, ['a quality bar that has not been defined', 'a preference you can show with an example']),
];

// Hedging / optionality: a wish, not a requirement.
export const SOFT_RE = new RegExp(
  [
    'would be nice', 'nice to have', 'good to have', 'bonus', '(?<!not )optional', 'not (?:mandatory|compulsory|a must)', 'ideally', 'if time(?: permits)?',
    'if (?:the )?budget allows', 'phase 2', 'second phase', 'later on', 'baad m(?:ein|e|ai)(?: dekh(?:enge|te hain))?', 'acc?h?ha hoga',
    'could also', 'may also', 'maybe later', 'wishlist',
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

export const HEDGE_RE = new RegExp(
  [
    'not sure', 'don\'?t think', 'i think', 'i guess', 'maybe', 'perhaps', 'probably', 'might', 'shayad',
    'pata (?:nahi|nhi|nahin)', 'ho sake toh?', 'dekhte hain', 'sochenge', 'don\'?t know', 'not (?:really|fully|100%) sure', 'if possible', 'if it\'?s possible', 'if feasible', 'agar possible', 'not certain',
    'unsure', 'i doubt', 'not decided', 'yet to decide', 'tbd',
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// Negation before the quoted words. Limits ("no more than 5 pages") are NOT exclusions.
export const NEG_PRE_RE = new RegExp(
  [
    'do\\s?n\'?t(?: really)? (?:need|want|require)', 'dont need', 'do not (?:need|want|require)',
    'does\\s?n\'?t need', 'no need(?: for| of| to)?', 'not (?:needed|required|necessary)',
    'never', 'without', 'skip', 'exclude', 'excluding', 'except', 'no longer', 'not\\s+(?:a|an|the)\\b',
    'won\'?t need', 'we\\s?n\'?t need', 'no\\b(?!\\s+(?:more|less|later|earlier|sooner)\\s+than)', 'not\\b',
  ].map((s) => `(?:\\b${s})`).join('|'), 'iu');

// Hindi-English word order: "online payment nahi chahiye"
export const NEG_POST_RE = /^\W*(?:is |are |will be )?(?:nahi|nhi|nahin|mat)\b|^\W*(?:is |are |will be )?not (?:needed|required|necessary)\b/iu;

export const NEG_IGNORE_RE = /\bnot (?:just|only|sure|certain|too|very|that|yet|decided)\b|\bno problem\b|\bnot a problem\b/giu;

export const LIMIT_RE = /\b(?:no more than|not more than|at most|up to|upto|maximum|max|cannot exceed|can'?t exceed|not exceed|can'?t go (?:beyond|above|over)|under|below|not above|at least|minimum|min|within)\b/iu;

// Reference to a price/date that belongs to the past or to someone else.
export const PAST_RE = new RegExp(
  [
    'last (?:time|year|developer|dev|agency|vendor|designer|freelancer|project|website|site|quote)',
    'previous(?:ly)?', 'used to', 'was charged', 'had charged', 'charged', 'quoted', 'quote[sd]?',
    'another (?:agency|developer|freelancer|vendor|company)', 'other (?:agency|developer|freelancer|vendor|company)',
    'competitors?', 'my friend', 'they (?:charged|quoted)', 'purane', 'pichle',
    'ex[- ](?:developer|dev|agency|vendor|designer|freelancer)', '(?:old|earlier) (?:developer|dev|agency|vendor|designer|freelancer)',
    // Hinglish: "pehle wale developer ne", "mere bhai ne", "agency ne bola tha", "usne 50k manga"
    '(?<!sabse )pehle(?! (?:design|phase|page|version|logo|website|app|android|ios)\\b)',
    '(?:agency|developer|dev|vendor|designer|freelancer|company)(?: wal[ei])? ne',
    'mere (?:\\w+ )?(?:bhai|dost|friend|cousin|chacha|papa) ne', '(?:us|un|unho)ne',
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// A correction cue marks a later statement that replaces an earlier one.
// "make it" only counts before a new value ("make it 30k"); "make it modern" replaces nothing.
export const CORRECTION_RE = /\b(?:actually|instead|rather|on second thought|scratch that|make (?:it|that) (?=₹|\$|rs|\d|(?:one|two|three|four|five|six|seven|eight|nine|ten)\b)|change (?:it |that )?to|now it'?s|update(?=\s*[:–-])|updated (?=budget|deadline|date|price|count)|correction(?=\s*[:–-])|stretch to|can go (?:up )?to|can stretch)/iu;

const COUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|das)';
const DAYNAME = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
export const RELATIVE_DATE_RE = new RegExp(
  [
    'today', 'tonight', 'tomorrow', 'day after', `next (?:week|weekend|month|year|${DAYNAME})`, `this (?:week|month|weekend|${DAYNAME})`,
    'end of (?:the |this |next )?(?:week|month|year)', `(?:in|within) ${COUNT} (?:days?|weeks?|months?)`, '\\d+ (?:days?|weeks?|months?)',
    `(?:by )?${DAYNAME}`, 'asap',
    'kal tak', 'aaj', 'parso', '(?:agle|agli|is) (?:hafte|mahine|week|month)', `${COUNT} (?:din|hafte|mahine)`,
  ].map((s) => `\\b${s}\\b`).join('|'), 'iu');

// "about 6 pages", "around 50k": an approximate number is not a settled one.
export const APPROX_RE = /(?:\babout|\baround|\bapprox(?:imately|\.)?|\broughly|\bnearly|\balmost|\bclose to|\bsomewhere (?:around|near)|\bor so\b|\bke aas[- ]paas\b|\bke kareeb\b|\blagbhag\b|~)/iu;
