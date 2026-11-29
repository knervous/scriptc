// The tuning program's parameters (io-host.mjs serves them from the page's query string).
declare module "tune:io" {
  /** A number parameter, NaN when absent. */
  export function param(name: string): number;
  /** The length of a list parameter, 0 when absent. */
  export function count(name: string): number;
  /** Element `index` of a list parameter. */
  export function item(name: string, index: number): number;
}
