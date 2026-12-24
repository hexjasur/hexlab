/**
 * `latin`    current Latin alphabet (o‘ g‘ sh ch)
 * `new`      reformed Latin alphabet (ö ğ ş ç)
 * `cyrillic` Uzbek Cyrillic
 */
export type Script = 'latin' | 'new' | 'cyrillic';

const APOSTROPHES = "'‘’ʻʼ`´";
/** Leave links, e-mail addresses and `inline code` untouched. */
const PROTECTED = /(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+|```[\s\S]*?```|`[^`\n]+`)/g;

const isUpper = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isLetter = (c: string) => c.toLowerCase() !== c.toUpperCase();

/** Give `replacement` the capitalisation of the letter at `index` of `text`. */
function matchCase(replacement: string, text: string, index: number, length: number): string {
  if (!isUpper(text[index])) return replacement;
  if (replacement.length === 1) return replacement.toUpperCase();
  const after = text[index + length] ?? '';
  const before = text[index - 1] ?? '';
  const allCaps = isUpper(after) || (!isLetter(after) && isUpper(before));
  return allCaps ? replacement.toUpperCase() : replacement[0].toUpperCase() + replacement.slice(1);
}

function latinToNew(text: string): string {
  return text
    .replace(new RegExp(`([og])[${APOSTROPHES}]`, 'gi'), (_, letter: string) =>
      ({ o: 'ö', O: 'Ö', g: 'ğ', G: 'Ğ' })[letter]!)
    // "s'h" (Is'hoq) has an apostrophe between the letters, so it never matches here.
    .replace(/sh|ch/gi, (pair) => {
      const letter = pair[0].toLowerCase() === 's' ? 'ş' : 'ç';
      return isUpper(pair[0]) ? letter.toUpperCase() : letter;
    });
}

const FROM_NEW: Record<string, string> = { ö: 'o‘', ğ: 'g‘', ş: 'sh', ç: 'ch' };

function newToLatin(text: string): string {
  return text.replace(/[öğşç]/gi, (letter, index: number, whole: string) => {
    const lower = letter.toLowerCase();
    const out = FROM_NEW[lower];
    // In o‘ and g‘ only the first character has a case.
    if (lower === 'ö' || lower === 'ğ') return letter === lower ? out : out.toUpperCase();
    return matchCase(out, whole, index, 1);
  });
}

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '’', ь: '', ы: 'i', э: 'e', ю: 'yu', я: 'ya', ў: 'o‘', қ: 'q', ғ: 'g‘', ҳ: 'h',
};
const CYRILLIC_VOWELS = 'аеёиоуэюяў';

function cyrillicToLatin(text: string): string {
  return text.replace(/[а-яёўқғҳ]/gi, (letter, index: number, whole: string) => {
    const lower = letter.toLowerCase();
    const before = (whole[index - 1] ?? '').toLowerCase();
    const startsSyllable = !isLetter(before) || CYRILLIC_VOWELS.includes(before) || before === 'ъ' || before === 'ь';
    let out = CYRILLIC[lower] ?? letter;
    if (lower === 'е') out = startsSyllable ? 'ye' : 'e';
    if (lower === 'ц') out = isLetter(before) && CYRILLIC_VOWELS.includes(before) ? 'ts' : 's';
    // "сҳ" must not read as "sh".
    if (lower === 'ҳ' && before === 'с') out = '’h';
    return out ? matchCase(out, whole, index, 1) : '';
  });
}

const PAIRS: Record<string, string> = { sh: 'ш', ch: 'ч', yo: 'ё', yu: 'ю', ya: 'я', ye: 'е' };
const SINGLE: Record<string, string> = {
  a: 'а', b: 'б', d: 'д', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о',
  p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з',
};

function latinToCyrillic(text: string): string {
  const source = text.replace(new RegExp(`[${APOSTROPHES}]`, 'g'), "'");
  let out = '';
  for (let i = 0; i < source.length; ) {
    const lower = source[i].toLowerCase();
    const next = (source[i + 1] ?? '').toLowerCase();
    const before = source[i - 1] ?? '';
    let cyr: string | undefined;
    let size = 1;

    if ((lower === 'o' || lower === 'g') && next === "'") {
      cyr = lower === 'o' ? 'ў' : 'ғ';
      size = 2;
    } else if (PAIRS[lower + next] && !(lower === 'y' && next === 'o' && source[i + 2] === "'")) {
      cyr = PAIRS[lower + next];
      size = 2;
    } else if (lower === 'e') {
      cyr = !isLetter(before) || 'aouiAOUI'.includes(before) ? 'э' : 'е';
    } else if (lower === "'" && isLetter(before) && isLetter(next)) {
      cyr = before.toLowerCase() === 's' && next === 'h' ? '' : 'ъ';
    } else {
      cyr = SINGLE[lower];
    }

    if (cyr === undefined) out += text[i];
    else out += isUpper(source[i]) ? cyr.toUpperCase() : cyr;
    i += size;
  }
  return out;
}

export function detectScript(text: string): Script {
  const clean = text.replace(PROTECTED, ' ');
  const count = (re: RegExp) => clean.match(re)?.length ?? 0;
  if (count(/[а-яёўқғҳ]/gi) > count(/[a-zöğşç]/gi)) return 'cyrillic';
  return count(/[öğşç]/gi) > 0 ? 'new' : 'latin';
}

export function convert(text: string, to: Script, from: Script = detectScript(text)): string {
  if (from === to) return text;
  return text
    .split(PROTECTED)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      const latin = from === 'cyrillic' ? cyrillicToLatin(part) : from === 'new' ? newToLatin(part) : part;
      return to === 'cyrillic' ? latinToCyrillic(latin) : to === 'new' ? latinToNew(latin) : latin;
    })
    .join('');
}
