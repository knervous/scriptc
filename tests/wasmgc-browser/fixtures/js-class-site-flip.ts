// @options: {"experimentalClassSites": "js-class-site-flip.profile.json"}
// Built with a class-site profile recorded from another program (class-sites/flip-record.ts), where every one of the
// helper's sites saw only Ledger instances. Here none of them does: a subclass, an unrelated class with the same
// members and plain objects reach every site, so every guard misses and each answer is the full lookup's.
import { settle, Vault, Coupon } from "./js-class-site-flip-helper.js";
const items: unknown[] = [new Vault("v1", 500, "k1"), new Coupon("c1"), { owner: "p1", balance: 7, fee: () => "flat", tag: "P" }, new Vault("v2", 0, "k2"), new Coupon("c2")];
console.log(settle(items));
console.log(settle(items));
