export type Storage = Float32Array | Float64Array;
export declare function mulInto(out: Storage, o: number, x: Storage, xo: number, y: Storage, yo: number): void;
export declare function chain(world: Storage, local: Storage, parents: Int32Array): void;
