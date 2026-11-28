// Writing or calling a class's static members does not construct the class: its constructor, which builds a class
// declared further down, does not run early.
class Event {
  static hits = 0;
  static data: { force: number } = { force: 0 };
  options: Options;
  constructor() { this.options = new Options(); Event.hits++; }
  static reset(): void { Event.hits = 0; }
}
Event.data = { force: 3 };
Event.reset();
class Options {
  strength = 2;
}
console.log(Event.data.force, new Event().options.strength, Event.hits);
