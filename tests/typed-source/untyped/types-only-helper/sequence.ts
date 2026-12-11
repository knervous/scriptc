// Only types: the program imports nothing from this module at run time.
export interface Spliceable<T> { splice(start: number, deleteCount: number, toInsert: readonly T[]): void }
export interface View<T> extends Spliceable<T> { element(index: number): T; readonly length: number }
