/** Facts for cartoons about something real: when they are needed, where they come from, and whether the script keeps to them. */
import type { FactsReply, Source } from '../ai/replies';
import type { Fact, Project, Script } from './schema';
import { newId } from './templates';

const REAL = /\b(histor(y|ic|ical)|true story|real[- ]life|documentary|biograph(y|ical)|facts? about|explain(s|ed|ing)?|how (do|does|did) |who (was|were|invented|built)|why (do|does|did) |ancient|century|centuries|empires?|civili[sz]ations?|world war|discovery of|invention of|science of|\d{1,4} ?(bc|bce|ad|ce))\b/i;
/** Advice and knowledge people may act on, which is where a wrong number does the most harm. */
const MATTERS = new RegExp(`\\b(${[
  'advice', 'tips (for|on|about)', 'benefits? of', 'dangers? of', 'risks? of', '(good|bad) for (you|your|us|our)', 'how to',
  'health(y|care)?', 'medic(al|ine|ines|ation)', 'diseases?', 'illness(es)?', 'symptoms?', 'diabetes', 'cholesterol', 'blood pressure', 'cancer', 'vaccin\\w+', 'mental health',
  'nutrition(al)?', 'calories', 'vitamins?', 'diets?', 'too much (sugar|salt|fat|coffee|alcohol|screen time)', 'food (safety|poisoning)',
  'physics', 'chemistry', 'biology', 'climate', 'global warming', 'solar system', 'gravity', 'photosynthesis', 'dinosaurs?', 'evolution',
  'invest(ing|ments?)', 'inflation', 'tax(es)?', 'mortgages?', 'loans?', 'interest rates?', 'sav(e|ing) money', 'stock market',
  'laws', '(the|new|by|traffic|labou?r) law', 'legal(ly)?', 'illegal(ly)?', 'constitution', 'human rights',
].join('|')})\\b`, 'i');

/** Whether an idea sounds as if it is about something real. Only a guess, which the user can change. */
export const soundsReal = (idea: string): boolean => REAL.test(`${idea} `) || MATTERS.test(idea);

export const isReal = (p: Project): boolean => !!p.story && (p.story.real ?? soundsReal(p.brief));

/** The facts the writer gets, in the order they are numbered. */
export const usedFacts = (p: Project): Fact[] => (p.story?.facts?.list ?? []).filter((f) => f.use && f.text.trim());

/** Facts from a new search or new notes. What the user added or approved by hand stays. */
export function factsFrom(reply: FactsReply, sources: Source[], before: Fact[]): Fact[] {
  const kept = before.filter((f) => f.from === 'you');
  const known = new Set(kept.map((f) => f.text.trim().toLowerCase()));
  const found = reply.facts.flatMap(({ text, from, source }): Fact[] => {
    const words = text.trim().slice(0, 600);
    if (!words || known.has(words.toLowerCase())) return [];
    known.add(words.toLowerCase());
    const page = from === 'web' && source !== null ? sources[Math.round(source) - 1] : undefined;
    const usable = page && /^https?:\/\//i.test(page.url) && page.url.length <= 2000;
    return [{ id: newId(), text: words, from, use: true, ...(usable ? { source: { url: page.url, title: page.title.slice(0, 300) } } : {}) }];
  });
  return [...kept, ...found].slice(0, 100);
}

/** Numbers as they are written in digits, without the marks that only make long ones easier to read. */
export const numbersIn = (text: string): string[] =>
  [...text.normalize('NFKC').matchAll(/\d[\d.,]*/g)].map(([n]) => n.replace(/[.,]+$/, '').replace(/[.,](?=\d{3}(\D|$))/g, ''));

/** Numbers in some words that none of the facts they are based on mention. */
export function unsupportedNumbers(text: string, factIds: string[] | undefined, facts: Fact[]): string[] {
  const known = new Set(facts.filter((f) => factIds?.includes(f.id)).flatMap((f) => numbersIn(f.text)));
  return [...new Set(numbersIn(text))].filter((n) => !known.has(n));
}

const AMOUNT = /\d|\b(ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|[mb]illions?|percent|per cent)\b/i;
/** Whether some words give an amount, in digits or spelled out. Small ones, as in "one day", claim nothing. */
export const givesAmount = (text: string): boolean => AMOUNT.test(text.normalize('NFKC'));

/** Whatever is said or shown in words. */
const wordsIn = (script: Script): { text: string; facts?: string[] }[] => [
  ...script.scenes.flatMap((s) => s.lines), ...(script.items ?? []).filter((x) => x.kind === 'text').map((x) => ({ text: x.name, facts: x.facts })),
];
/** Lines and words on screen whose numbers cannot be traced to a fact. Without any facts, all that give an amount. */
export const doubtful = (script: Script, facts: Fact[]): number =>
  wordsIn(script).filter((x) => (facts.length === 0 ? givesAmount(x.text) : unsupportedNumbers(x.text, x.facts, facts).length > 0)).length;
