import { DYN, VOID } from "../ir.js";
import { defineLibFnSignatures } from "./shared.js";

/** The record build's observation points (ir/profile-record.ts): the first argument is the site's index (a numLit). */
export const profileSignatures = defineLibFnSignatures({
  /** A function of the program was entered. */
  "prof.enter": { argTypes: [null], result: VOID },
  /** Records the kind of the value and answers it unchanged. */
  "prof.note": { argTypes: [null, null], result: DYN },
});
