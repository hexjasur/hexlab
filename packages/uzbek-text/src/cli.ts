#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { convert, type Script } from './index.ts';

const [to, ...words] = process.argv.slice(2);
if (to !== 'latin' && to !== 'new' && to !== 'cyrillic') {
  console.error('Usage: uzbek-text <latin|new|cyrillic> [text]   (reads stdin when no text is given)');
  process.exit(2);
}
const input = words.length ? words.join(' ') + '\n' : readFileSync(0, 'utf8');
process.stdout.write(convert(input, to as Script));
