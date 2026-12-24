// @native-only: engine dyn cannot hold a class as a value
// A name no object on an instance's prototype chain has, read at warm sites, where the program also replaces methods of
// the chain's prototypes: those prototype views are guarded dictionaries, which change in place, so the absent-name cache
// ($obj.absentChain) keeps such a chain with the prototype epoch, which every change of a guarded view advances.
import { run } from "./js-class-absent-guarded-chain-helper.js";
run((line: string) => console.log(line));
