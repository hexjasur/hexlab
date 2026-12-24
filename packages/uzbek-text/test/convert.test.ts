import { describe, expect, it } from 'vitest';
import { convert, detectScript } from '../src/index.ts';

describe('uzbek-text', () => {
  it('converts current Latin to the new alphabet with any apostrophe', () => {
    for (const mark of ["'", '‘', '’', 'ʻ']) expect(convert(`O${mark}zbek g${mark}alaba`, 'new')).toBe('Özbek ğalaba');
    expect(convert('Shahar CHIROQ ishchi', 'new')).toBe('Şahar ÇIROQ işçi');
  });

  it('keeps s’h apart', () => {
    expect(convert('Is’hoq', 'new')).toBe('Is’hoq');
    expect(convert('Is’hoq', 'cyrillic')).toBe('Исҳоқ');
    expect(convert('Исҳоқ', 'latin')).toBe('Is’hoq');
  });

  it('goes back from the new alphabet with correct capitals', () => {
    expect(convert('Şahar ŞAHAR Özbek', 'latin')).toBe('Shahar SHAHAR O‘zbek');
  });

  it('reads Cyrillic', () => {
    expect(convert('Ўзбекистон ёшлари Ер цирк милиция', 'latin')).toBe('O‘zbekiston yoshlari Yer sirk militsiya');
    expect(convert('Тошкент шаҳри', 'new')).toBe('Toşkent şahri');
  });

  it('writes Cyrillic', () => {
    expect(convert("O'zbekiston yoshlari", 'cyrillic')).toBe('Ўзбекистон ёшлари');
    expect(convert("Ertaga yer va ma'no", 'cyrillic')).toBe('Эртага ер ва маъно');
    expect(convert('yo‘l', 'cyrillic')).toBe('йўл');
  });

  it('leaves links, e-mails and code alone', () => {
    const text = 'shahar https://shop.uz/chat a@shox.uz `git push`';
    expect(convert(text, 'new')).toBe('şahar https://shop.uz/chat a@shox.uz `git push`');
  });

  it('detects the script', () => {
    expect(detectScript('Салом dunyo, яхшимисиз')).toBe('cyrillic');
    expect(detectScript('Şahar')).toBe('new');
    expect(detectScript('Shahar')).toBe('latin');
  });
});
