# Field notebook
## Sub-features
Practice, human study, two matched pairs, structured interviews, timing, assistance, local export and reload.
## How to get to it (user POV)
Open /study and follow the field notebook link. The same file works offline from apps/web/public/field-kit.html. Do not show the notebook to participants.
## Driving it with Playwright
Run node scripts/study-check.mjs. Check practice and human counts start separately at zero, missing consent blocks entry, assistance and receipt failure affect the decision, and duplicates or cross-mode imports fail. The test closes isolated browser profiles. It never retains responses from human mode.
## Gotchas
The older timer is practice only. Never load a participant record in automation, commit exports, or report synthetic records as participants. Starting an empty page without a loaded file says nothing about results held elsewhere.
