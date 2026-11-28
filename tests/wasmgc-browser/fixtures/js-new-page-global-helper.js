// @ts-nocheck: the page classes this constructs are declared nowhere in the program, as on a page that may lack them
// A manager that builds page objects only when the page has their classes (a feature probe).
export class Manager {
  constructor() {
    let binding = null;
    const supportsBinding = typeof PageOnlyBinding !== "undefined";
    this.getBinding = function (session, gl) {
      if (binding === null && supportsBinding) binding = new PageOnlyBinding(session, gl);
      return binding;
    };
    this.made = function () { return new PageOnlyParams("a=1&b=2").get("b"); };
  }
}
