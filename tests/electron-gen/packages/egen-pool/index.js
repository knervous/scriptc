// A package the main process imports: shipped JavaScript with its own declarations, as most npm packages are.
export function open(name) {
  let open = true;
  return {
    name,
    async end(options) {
      if (!open) throw new Error(`${name} is closed`);
      open = false;
      return options?.timeout ?? 0;
    },
  };
}
