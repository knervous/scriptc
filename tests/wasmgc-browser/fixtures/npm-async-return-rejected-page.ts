// @options: {"npmStatic": ["awrej"]}
// @native-only: the engine lane is not this fixture's subject
// Rejections adopted by an async function with an untyped result: handled ones are reported nowhere, an unhandled one once.
import { run } from "./npm-async-return-rejected-page-lib/entry.ts";
run();
