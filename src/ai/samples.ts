/** What a voice says so that it can be heard before it is chosen. The same words for every voice, so that they can be compared. */
import type { AiChoice } from '../document/schema.ts';

const WORDS: Record<string, string> = {
  en: 'Hello! This is how I sound when I tell a story.',
  ar: 'مرحبًا! هكذا يبدو صوتي عندما أحكي قصة.',
  bn: 'হ্যালো! গল্প বলার সময় আমার গলা এমন শোনায়।',
  cs: 'Ahoj! Takhle zním, když vyprávím příběh.',
  da: 'Hej! Sådan lyder jeg, når jeg fortæller en historie.',
  de: 'Hallo! So klinge ich, wenn ich eine Geschichte erzähle.',
  el: 'Γεια σας! Έτσι ακούγομαι όταν λέω μια ιστορία.',
  es: '¡Hola! Así sueno cuando cuento una historia.',
  fi: 'Hei! Tältä kuulostan, kun kerron tarinaa.',
  fr: 'Bonjour ! Voici ma voix quand je raconte une histoire.',
  he: 'שלום! ככה אני נשמע כשאני מספר סיפור.',
  hi: 'नमस्ते! कहानी सुनाते समय मेरी आवाज़ ऐसी लगती है।',
  hu: 'Helló! Így hangzom, amikor mesélek.',
  id: 'Halo! Beginilah suara saya saat bercerita.',
  it: 'Ciao! Ecco la mia voce quando racconto una storia.',
  ja: 'こんにちは。物語を話すときは、こんな声です。',
  ko: '안녕하세요! 이야기를 들려줄 때 제 목소리는 이렇습니다.',
  ms: 'Helo! Beginilah suara saya apabila bercerita.',
  nb: 'Hei! Slik høres jeg ut når jeg forteller en historie.',
  nl: 'Hallo! Zo klink ik als ik een verhaal vertel.',
  pl: 'Cześć! Tak brzmię, kiedy opowiadam historię.',
  pt: 'Olá! É assim que eu soo quando conto uma história.',
  ro: 'Bună! Așa sun când spun o poveste.',
  ru: 'Здравствуйте! Вот так звучит мой голос, когда я рассказываю историю.',
  si: 'ආයුබෝවන්! මම කතාවක් කියන විට මගේ හඬ මෙහෙමයි.',
  sv: 'Hej! Så här låter jag när jag berättar en historia.',
  ta: 'வணக்கம்! நான் கதை சொல்லும்போது என் குரல் இப்படி இருக்கும்.',
  te: 'నమస్కారం! కథ చెప్పేటప్పుడు నా గొంతు ఇలా ఉంటుంది.',
  th: 'สวัสดี นี่คือเสียงของฉันเวลาเล่าเรื่อง',
  tl: 'Kumusta! Ganito ang boses ko kapag nagkukuwento.',
  tr: 'Merhaba! Bir hikâye anlatırken sesim böyle.',
  uk: 'Привіт! Ось так звучить мій голос, коли я розповідаю історію.',
  ur: 'السلام علیکم! کہانی سناتے وقت میری آواز ایسی ہوتی ہے۔',
  vi: 'Xin chào! Đây là giọng của tôi khi kể chuyện.',
  zh: '你好！我讲故事的时候，声音是这样的。',
};
/** Hearing the wrong language says little, but more than nothing. */
export const sampleWords = (language: string): string => WORDS[language.toLowerCase().split('-')[0]] ?? WORDS.en;

/** What sets one sample apart from another. */
export interface SampleOf { source: string; model: string; voice: string; language: string }
/** Voices of the big services are the same whoever asks. Any other address may have its own under the same names. */
const sourceOf = ({ id, provider }: { id: string; provider: string }) => (provider === 'openai-compatible' ? id : provider);
export const sampleOf = (connection: { id: string; provider: string }, { model, voice = '' }: AiChoice, language: string): SampleOf =>
  ({ source: sourceOf(connection), model, voice, language });
export const sampleKey = ({ source, model, voice, language }: SampleOf) => JSON.stringify([source, model, voice, language]);
