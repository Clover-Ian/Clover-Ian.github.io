# IYS website language packs

`site-language.js` loads one of these flat JSON dictionaries when the visitor's
language is not English. Keys are normalised English text from HTML text nodes,
`placeholder` / `aria-label` / `title` / `alt` attributes; values are the local text.

- Language codes: `zh-Hans`, `zh-Hant`, `ja`, `ko`, `de`, `es`, `fr`, `it`, `pt-BR`.
- English is the source text, so there is no `en.json`.
- The preference is stored in `localStorage` (`iys.website.language`) and, for
  signed-in visitors, in Supabase user metadata (`website_language`). `auto`
  means follow the browser/device language.
- The Settings → Language tab is on `IYS Account Profile.html`; the global
  runtime is loaded by every site page. The old `IYS Arcade.html` URL is now
  only a redirect to `IYS Lab.html`.
- Current packs are machine-translated. Edit values here to improve wording;
  product names (IYS, IYS Lab, IYS PDF, IYS Playground, IYM, macOS) are intentionally
  kept untranslated.
- Language names in the Settings language picker are endonyms (English,
  简体中文, Deutsch, …) and are marked `notranslate`; they never change with
  the selected interface language. `Follow system` is the only translated
  label in that control.
- Navigation labels, account actions and the seasonal `Limited` / Christmas
  phrases are hand-localised from the meaning of each section. In particular
  `Limited` means limited-time seasonal content, not "a limited company".
  Keep these contextual when the packs are regenerated.
