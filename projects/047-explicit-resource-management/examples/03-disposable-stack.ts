// 03 · DisposableStack: one disposable that owns many cleanups.
//
// `using` needs one variable per resource. When the set is dynamic, or when
// the resources should outlive the function that opened them, collect them
// on a stack instead.

function resource(name: string): Disposable {
  console.log(`  open ${name}`);
  return {
    [Symbol.dispose]() {
      console.log(`  close ${name}`);
    },
  };
}

console.log("use / adopt / defer:");
{
  using stack = new DisposableStack();
  const bus = new EventTarget();
  const onPing = () => console.log("  ping");

  stack.use(resource("worker")); // already disposable
  bus.addEventListener("ping", onPing);
  stack.adopt(onPing, (fn) => bus.removeEventListener("ping", fn)); // a value plus how to release it
  const timer = setInterval(() => {}, 1_000);
  stack.defer(() => {
    clearInterval(timer); // just a callback
    console.log("  timer cleared");
  });

  bus.dispatchEvent(new Event("ping"));
}
// → open worker, ping, timer cleared, close worker
// Still reverse order. The listener was removed silently between the two.

console.log("dynamic count:");
{
  using stack = new DisposableStack();
  const tabs = ["inbox", "drafts", "sent"].map((name) => stack.use(resource(`tab ${name}`)));
  console.log(`  ${tabs.length} tabs open`);
}
// → open tab inbox, open tab drafts, open tab sent, 3 tabs open,
//   close tab sent, close tab drafts, close tab inbox

// The constructor problem: open several things, and if step three fails,
// close steps one and two. On success, hand everything to the caller.
class Player implements Disposable {
  readonly #resources: DisposableStack;

  private constructor(resources: DisposableStack) {
    this.#resources = resources;
  }

  static open(src: string, { failDecoder = false } = {}): Player {
    using stack = new DisposableStack();
    stack.use(resource("audio context"));
    stack.use(resource(`media ${src}`));
    if (failDecoder) throw new Error("decoder unavailable");
    stack.use(resource("decoder"));
    // move() empties `stack` into a new one, so the `using` above disposes nothing.
    return new Player(stack.move());
  }

  get closed() {
    return this.#resources.disposed;
  }

  [Symbol.dispose]() {
    this.#resources.dispose();
  }
}

console.log("failed setup cleans up:");
try {
  Player.open("intro.mp3", { failDecoder: true });
} catch (error) {
  console.log(`  caught ${(error as Error).message}`);
}
// → open audio context, open media intro.mp3, close media intro.mp3,
//   close audio context, caught decoder unavailable

console.log("successful setup transfers ownership:");
const player = Player.open("intro.mp3");
console.log(`  playing, closed=${player.closed}`);
player[Symbol.dispose]();
player[Symbol.dispose](); // a second call is a no-op
console.log(`  closed=${player.closed}`);
// → open audio context, open media intro.mp3, open decoder, playing, closed=false,
//   close decoder, close media intro.mp3, close audio context, closed=true

console.log("using a disposed stack throws:");
const spent = new DisposableStack();
spent.dispose();
try {
  spent.defer(() => {});
} catch (error) {
  console.log(`  ${(error as Error).name}`);
}
// → ReferenceError

export {};
