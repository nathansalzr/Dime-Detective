// The words of a finding. Code computes every figure; a narrator only supplies sentences
// with {placeholders}, and tell() fills them in.

const TEMPLATES = {
  'bill-upcoming': {
    title: '{bill} is due soon',
    summary: '{bill} ({amount}) is due {due}.',
  },
  'category-high': {
    title: '{category} is above your normal month',
    summary: '{actual} is recorded for {category} in {month}. A typical month is {typical}.',
  },
  'unusual-charge': {
    title: 'Unusually large {category} charge',
    summary: '{amount} on {date} is well above your typical {category} charge of {typical}.',
  },
  'possible-duplicate': {
    title: 'Possible repeat: {name}',
    summary: '{name} for {amount} is recorded more than once on {date}. It may be a repeat.',
  },
  'recurring-price-up': {
    title: '{name} went up',
    summary: 'Your {cadence} {name} charge went from {before} to {now}.',
  },
  'recurring-untracked': {
    title: '{name} looks recurring',
    summary: '{name} looks like a {cadence} charge of about {amount}. It is not on your Bills page.',
  },
  'month-forecast': {
    title: 'Where this month may end',
    summary: 'Your past months would put {month} between {low} and {high}, with {expected} in the middle.',
  },
};

// The values each kind has. The required ones must appear in the summary.
const TOKENS = {
  'bill-upcoming': { required: ['bill', 'amount', 'due'], optional: [] },
  'category-high': { required: ['category', 'actual', 'typical'], optional: ['month'] },
  'unusual-charge': { required: ['category', 'amount', 'typical'], optional: ['date'] },
  'possible-duplicate': { required: ['name', 'amount', 'date'], optional: [] },
  'recurring-price-up': { required: ['name', 'before', 'now'], optional: ['cadence'] },
  'recurring-untracked': { required: ['name', 'amount'], optional: ['cadence', 'expected'] },
  'month-forecast': { required: ['expected', 'low', 'high'], optional: ['month'] },
};

const TOKEN = /\{(\w+)\}/g;
const MAX_NAME = 50;

// One fixed { title, summary } per kind, with {placeholders}.
export const templateNarrator = {
  narrate(kind) {
    return TEMPLATES[kind];
  },
};

// For names the user typed, before they go into a sentence. Counts whole characters, so an
// emoji is never cut in half.
export function shorten(text) {
  const characters = [...text];
  return characters.length <= MAX_NAME ? text : `${characters.slice(0, MAX_NAME - 1).join('')}…`;
}

// Fills the values into the narrator's text. It is one pass, so a category called
// "{actual}" is shown as typed and never expanded.
export function tell({ kind, values }, narrator = templateNarrator) {
  const fill = (text) => text.replace(TOKEN, (token, name) => (Object.hasOwn(values, name) ? values[name] : token));
  const { title, summary } = narrator.narrate(kind);
  return { title: fill(title), summary: fill(summary) };
}

const MAX_LENGTH = { title: 60, summary: 280 };
const LINK = /:\/\/|\bwww\.|\bmailto:|\]\(/i;
const NUMBER_WORD =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|halves|doubled?|tripled?|twice|dozens?|hundreds?|thousands?|millions?|percent)\b/i;
// spelled out so "investigate" stays allowed: this is a detective app
const ADVICE_WORD = /\b(should(n['’]t)?|must(n['’]t)?|recommend\w*|invest(s|ed|ing|ments?|ors?)?|guarantee\w*)\b/i;

// Returns a list of problems with an unfilled template, empty if fine. It catches slips in
// our own templates; it is not a safety check for text from anywhere else.
export function checkText(kind, { title, summary }) {
  const tokens = TOKENS[kind];
  if (!tokens) return [`unknown kind: ${kind}`];

  const problems = [];
  for (const [part, text] of Object.entries({ title, summary })) {
    if (typeof text !== 'string' || text.trim().length === 0) {
      problems.push(`${part} is empty`);
      continue;
    }
    if (text.length > MAX_LENGTH[part]) problems.push(`${part} is longer than ${MAX_LENGTH[part]} characters`);
    if (/[\r\n\u2028\u2029]/.test(text)) problems.push(`${part} has a line break`);
    if (text.includes('<')) problems.push(`${part} has a <`);
    if (LINK.test(text)) problems.push(`${part} has a link`);

    for (const [, name] of text.matchAll(TOKEN)) {
      if (![...tokens.required, ...tokens.optional].includes(name)) problems.push(`${part} has an unknown token: {${name}}`);
    }
    const words = text.replace(TOKEN, ' ');
    if (/[{}]/.test(words)) problems.push(`${part} has a stray brace`);
    if (/\p{N}/u.test(words)) problems.push(`${part} has a digit`);
    if (/[\p{Sc}%]/u.test(words)) problems.push(`${part} has a currency or percent sign`);
    if (NUMBER_WORD.test(words)) problems.push(`${part} has a number word: ${words.match(NUMBER_WORD)[0]}`);
    if (ADVICE_WORD.test(words)) problems.push(`${part} has an advice word: ${words.match(ADVICE_WORD)[0]}`);
  }
  if (typeof summary === 'string') {
    for (const name of tokens.required) {
      if (!summary.includes(`{${name}}`)) problems.push(`summary is missing {${name}}`);
    }
  }
  return problems;
}
