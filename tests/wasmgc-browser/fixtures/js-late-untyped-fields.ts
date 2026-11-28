// @native-only: fields absent until assigned live in the instance bag, which engine dyn instances do not have (refused there)
// A JS class's field first assigned outside the constructor's top level, from an untyped value, is absent until that
// assignment runs: reads answer undefined, and it is not an own key before.
import { copied, made } from "./js-late-untyped-fields-helper.js";
console.log(made({ rough: 0.5, tag: "t" }));
console.log(made({ shade: "dark" }));
console.log(copied());
