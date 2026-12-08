export interface Connection {
  readonly name: string;
  end(options?: { timeout?: number }): Promise<void>;
}
export declare function open(name: string): Connection;
