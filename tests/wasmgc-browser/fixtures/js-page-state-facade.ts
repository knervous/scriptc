// @native-any-only: page values hold compiled closures only under the native-any model
// @options: {"npmStatic": ["hookuser"]}
// A var read by accessors of an object built inside a page call's callback, before the var is assigned (use-callback-ref's
// useCallbackRef, which Fluent's refs go through when React stays page JavaScript): the page later writes and reads
// `facade.current` through those accessors, by which time `ref` holds the state. Same output as Node.
import { runFacade } from "./js-page-ref-writes-lib/facade-entry.ts";
import { typedFacade } from "./js-page-ref-writes-lib/typed-facade.ts";
runFacade((line: string) => console.log(line));
typedFacade((line: string) => console.log(line));
