import { afterEach } from "vitest";

// A console error is a failure: React's warnings about wrong updates arrive there.
// Recorded as well as thrown, because the caller may catch what is thrown. A test
// that expects one mocks console.error.
const errors: string[] = [];
console.error = (...args: unknown[]) => {
  errors.push(args.map(String).join(" "));
  throw new Error(`console.error: ${errors.at(-1)}`);
};
afterEach(() => {
  const found = errors.splice(0);
  if (found.length) throw new Error(`console.error was called:\n${found.join("\n")}`);
});

// jsdom has none, and prints a message for each call.
window.scrollTo = () => {};
