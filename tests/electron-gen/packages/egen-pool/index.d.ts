export interface Connection {
  readonly name: string;
  /** process.platform, as the package read it when it loaded. */
  readonly platform: string;
  /** fs.statSync taken as a value and wrapped: "true:ENOENT" (the current directory, then a missing entry). */
  readonly fsValues: string;
  /** fs.stat promisified in an object literal, set by end(): "true:ENOENT". */
  fsAsync: string;
  end(options?: { timeout?: number }): Promise<void>;
}
export declare function open(name: string): Connection;
