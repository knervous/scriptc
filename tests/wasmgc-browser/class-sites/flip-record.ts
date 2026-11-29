// The program js-class-site-flip.profile.json was recorded from (record-class-sites.mjs): the helper's sites see only
// Ledger instances, so the profile names Ledger at every one of them.
import { settle, ledgers } from "../fixtures/js-class-site-flip-helper.js";
const items = ledgers(40);
for (let round = 0; round < 3; round++) console.log(settle(items).length);
