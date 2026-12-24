// 01 · `using` calls [Symbol.dispose]() when the block exits, however it exits.
//
// It's try/finally that you can't forget to write, attached to the value
// instead of to the code that happens to use it.

function resource(name: string): Disposable {
  console.log(`  open ${name}`);
  return {
    [Symbol.dispose]() {
      console.log(`  close ${name}`);
    },
  };
}

console.log("reverse order:");
{
  using a = resource("a");
  using b = resource("b");
  console.log(`  work with ${typeof a} and ${typeof b}`);
}
// → open a, open b, work, close b, close a
// Later resources may depend on earlier ones, so they are closed first.

console.log("early return:");
function firstNonEmpty(lines: string[]): string | undefined {
  using _reader = resource("reader");
  for (const line of lines) if (line.trim()) return line;
  return undefined;
}
console.log(`  got ${JSON.stringify(firstNonEmpty(["", "  ", "hello", "world"]))}`);
// → open reader, close reader, got "hello"
// The return value is computed first, then the resource closes.

console.log("throw:");
try {
  using _socket = resource("socket");
  throw new Error("boom");
} catch (error) {
  console.log(`  caught ${(error as Error).message}`);
}
// → open socket, close socket, caught boom

console.log("dispose also throws:");
const flaky: Disposable = {
  [Symbol.dispose]() {
    throw new Error("close failed");
  },
};
try {
  using _flaky = flaky;
  throw new Error("work failed");
} catch (error) {
  // Neither error is lost: the newer one wraps the one it interrupted.
  if (error instanceof SuppressedError) {
    console.log(`  ${error.error.message}, while handling: ${error.suppressed.message}`);
  }
}
// → close failed, while handling: work failed

console.log("null and undefined are allowed:");
function maybeLog(enabled: boolean): Disposable | null {
  return enabled ? resource("log file") : null;
}
{
  using _log = maybeLog(false);
  console.log("  nothing to close");
}
// → nothing to close
// Anything else without [Symbol.dispose] throws a TypeError at the `using` line.

// The pattern I'll actually use: change something for a scope, then put it back.
// Handy in tests, where a forgotten restore leaks into the next test.
function override<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): Disposable {
  const previous = target[key];
  target[key] = value;
  return {
    [Symbol.dispose]() {
      target[key] = previous;
    },
  };
}

console.log("temporary override:");
const settings = { locale: "en-US", reducedMotion: false };
function formatPrice(amount: number) {
  return new Intl.NumberFormat(settings.locale, { style: "currency", currency: "EUR" }).format(amount);
}
{
  using _locale = override(settings, "locale", "de-DE");
  console.log(`  inside: ${formatPrice(1234.5)}`);
}
console.log(`  after:  ${formatPrice(1234.5)}`);
// → inside: 1.234,50 €
// → after:  €1,234.50

export {};
