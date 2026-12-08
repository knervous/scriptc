console.log("page evaluated");
export interface Page { host(route: string): string }
export function define(name: string): Page { return { host: (route) => `${name} at ${route}` }; }
export const page = define("page");
export let visits = 1;
export class Visit { readonly at = ++visits; }
