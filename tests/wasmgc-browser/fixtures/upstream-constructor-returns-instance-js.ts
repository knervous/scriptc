// @known-defect(engine): the engine lane refuses a constructor that returns an object other than its instance (SC1090) where Node answers the returned object
// @known-defect-expect: run: exit:1 returning an object other than an instance of the class from a constructor
// @release-refuses: returning an object other than an instance of the class from a constructor
// JavaScript constructors returning values typed only at run time (upstream 11c97074e2 corpus
// constructor-returns-instance.js): the run-time object test is a deferred fence a strict release refuses.
import "./upstream-constructor-returns-instance-js-helper.js";
