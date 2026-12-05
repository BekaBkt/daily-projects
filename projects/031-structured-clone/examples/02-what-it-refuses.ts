// 02 · What structuredClone throws on, and what it drops without a word.
//
// It copies *data*, not behaviour. Functions, symbols, promises, WeakMaps
// and DOM nodes throw a DataCloneError. Prototypes, getters, symbol keys and
// property flags are lost silently, which is the part that bit me.

const cloneError = (value: unknown) => {
  try {
    structuredClone(value);
    return "ok";
  } catch (error) {
    return `${(error as DOMException).name}: ${(error as DOMException).message}`;
  }
};

// Throws: anything that is behaviour or identity rather than data.
console.log(cloneError({ onSave() {} }));
// → DataCloneError: onSave(){} could not be cloned.   (the message quotes the source)
console.log(cloneError(Symbol("id")));
// → DataCloneError: Symbol(id) could not be cloned.
console.log(cloneError(Promise.resolve(1)));
// → DataCloneError: #<Promise> could not be cloned.
console.log(cloneError(new WeakMap()));
// → DataCloneError: #<WeakMap> could not be cloned.
// In a browser, `structuredClone(document.body)` throws the same way.

// The error is a DOMException, not a TypeError. Check `name`, not instanceof
// TypeError, if you catch it.

// Silent loss 1: class instances come back as plain objects. Methods and
// getters live on the prototype, so they're gone; only own fields survive.
class Money {
  constructor(
    readonly amount: number,
    readonly currency: string,
  ) {}
  format() {
    return new Intl.NumberFormat("en", { style: "currency", currency: this.currency }).format(this.amount);
  }
}
const price = structuredClone(new Money(12.5, "EUR"));
console.log(price, price instanceof Money, typeof price.format);
// → { amount: 12.5, currency: 'EUR' } false undefined
// TypeScript still says `price` is a Money, so `price.format()` type-checks
// and crashes at runtime. The return type of structuredClone<T> is T, which
// is a lie for anything with a prototype.

// Silent loss 2: own getters are evaluated once and stored as plain values.
const live = {
  items: [1, 2, 3],
  get count() {
    return this.items.length;
  },
};
const frozenCount = structuredClone(live);
frozenCount.items.push(4);
console.log(frozenCount.count, Object.getOwnPropertyDescriptor(frozenCount, "count")?.get);
// → 3 undefined

// Silent loss 3: symbol keys and non-enumerable properties are skipped.
const meta = Symbol("meta");
const tagged = { id: 7, [meta]: "internal" };
Object.defineProperty(tagged, "secret", { value: "x", enumerable: false });
console.log(structuredClone(tagged));
// → { id: 7 }

// Silent loss 4: freezing. A frozen snapshot clones into a mutable one.
console.log(Object.isFrozen(structuredClone(Object.freeze({ a: 1 }))));
// → false

// The fix for classes: clone the data, then revive it explicitly. Keeping a
// plain "state" shape and putting behaviour in functions avoids the problem.
type MoneyData = { amount: number; currency: string };
const toData = (money: Money): MoneyData => ({ amount: money.amount, currency: money.currency });
const fromData = (data: MoneyData) => new Money(data.amount, data.currency);

const revived = fromData(structuredClone(toData(new Money(12.5, "EUR"))));
console.log(revived instanceof Money, revived.format());
// → true €12.50

// A guard for places where state *should* be cloneable (undo history,
// postMessage payloads, history.state): fail loudly in development instead
// of finding out in a worker.
function assertCloneable(value: unknown, label: string): void {
  try {
    structuredClone(value);
  } catch (error) {
    throw new Error(`${label} is not structured-cloneable`, { cause: error });
  }
}
try {
  assertCloneable({ title: "ok", onClick: () => {} }, "editor state");
} catch (error) {
  console.log((error as Error).message, "←", ((error as Error).cause as DOMException).name);
}
// → editor state is not structured-cloneable ← DataCloneError

export {};
