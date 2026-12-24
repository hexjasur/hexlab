# @hexjasur/uzbek-text

Convert Uzbek text between Cyrillic, the current Latin alphabet (`o‘ g‘ sh ch`) and the reformed one (`ö ğ ş ç`).
No dependencies. Links, e-mail addresses and `inline code` are left alone.

```ts
import { convert, detectScript } from '@hexjasur/uzbek-text';

convert('O‘zbekiston yoshlari', 'new');      // 'Özbekiston yoşlari'
convert('Ўзбекистон', 'latin');              // 'O‘zbekiston'
detectScript('Şahar');                       // 'new'
```

```sh
echo "Тошкент шаҳри" | npx @hexjasur/uzbek-text new
```

Transliteration is rule based. Loanwords spelled by dictionary rather than by rule (for example `сентябрь`, or `ц` in the middle of some words) may need a manual check.

Not published to npm yet.
