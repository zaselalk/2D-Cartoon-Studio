/** Languages offered for cartoons. Which ones a voice can speak depends on the model. */
export const LANGUAGES = [
  'en', 'ar', 'bn', 'cs', 'da', 'de', 'el', 'es', 'fi', 'fr', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ro', 'ru', 'si', 'sv', 'ta', 'te', 'th', 'tl', 'tr', 'uk', 'ur', 'vi', 'zh',
];

const names = new Intl.DisplayNames(['en'], { type: 'language' });
export const languageName = (code: string): string => names.of(code) ?? code;

export const languageOptions = (more: string[] = []): [string, string][] =>
  [...new Set([...LANGUAGES, ...more])].map((code): [string, string] => [code, languageName(code)]).sort((a, b) => a[1].localeCompare(b[1]));
