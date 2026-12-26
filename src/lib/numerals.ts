export const ORDINALS = [
  "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh",
  "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth",
];
export const CARDINALS = [
  "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen",
];

/** "1", "1st", "first", "one" and "I" all as "1". Anything else stays as it is, in small letters. */
export function numeral(written: string): string {
  const word = written.toLowerCase();
  const named = ORDINALS.indexOf(word) + 1 || CARDINALS.indexOf(word) + 1;
  if (named) return String(named);
  if (!/^[ivxl]+$/.test(word)) return word.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1");
  const values = [...word].map((letter) => ({ i: 1, v: 5, x: 10, l: 50 })[letter]!);
  return String(values.reduce((sum, value, i) => sum + (value < (values[i + 1] ?? 0) ? -value : value), 0));
}
