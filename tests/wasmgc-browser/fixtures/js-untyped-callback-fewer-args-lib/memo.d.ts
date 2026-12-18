export function memo<T extends Function>(fn: T, deps: readonly unknown[]): T;
