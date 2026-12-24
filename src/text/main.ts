import { convert, detectScript, type Script } from '../../packages/uzbek-text/src/index.ts';
import '../shared/theme.css';
import './text.css';

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const input = $<HTMLTextAreaElement>('#input');
const output = $<HTMLTextAreaElement>('#output');
const copy = $<HTMLButtonElement>('#copy');
const NAMES: Record<Script, string> = { latin: 'current Latin', new: 'new Latin', cyrillic: 'Cyrillic' };
let target: Script = 'new';

function update() {
  const from = detectScript(input.value);
  $('#detected').textContent = input.value.trim() ? `· detected ${NAMES[from]}` : '';
  output.value = convert(input.value, target, from);
}

input.addEventListener('input', update);
document.querySelectorAll<HTMLButtonElement>('[data-to]').forEach((button) =>
  button.addEventListener('click', () => {
    target = button.dataset.to as Script;
    document.querySelectorAll('[data-to]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    update();
  }),
);
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(output.value);
    copy.textContent = 'Copied ✓';
  } catch {
    output.select();
    copy.textContent = 'Press Ctrl+C';
  }
  setTimeout(() => (copy.textContent = 'Copy'), 1500);
});
update();
