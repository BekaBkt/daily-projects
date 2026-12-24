// 02 · `await using` waits for [Symbol.asyncDispose]() before moving on.
//
// Async cleanup runs one resource at a time, in reverse, and the block
// doesn't finish until the last one has resolved.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function connect(name: string, closeMs: number): Promise<AsyncDisposable> {
  await sleep(5);
  console.log(`  connected ${name}`);
  return {
    async [Symbol.asyncDispose]() {
      console.log(`  closing ${name}…`);
      await sleep(closeMs);
      console.log(`  closed ${name}`);
    },
  };
}

console.log("sequential async disposal:");
{
  await using _db = await connect("db", 20);
  await using _cache = await connect("cache", 5);
  console.log("  query");
}
console.log("  block done");
// → connected db, connected cache, query,
//   closing cache…, closed cache, closing db…, closed db, block done
// `cache` closes faster but still goes first and fully: no Promise.all here.

// A ReadableStream reader isn't disposable yet, but it's easy to make one.
// Leaving a loop early is exactly where I used to forget cancel().
function disposableReader<T>(stream: ReadableStream<T>) {
  const reader = stream.getReader();
  return Object.assign(reader, {
    async [Symbol.asyncDispose]() {
      await reader.cancel("reader disposed");
      reader.releaseLock();
    },
  });
}

function counter() {
  let n = 0;
  return new ReadableStream<number>(
    {
      pull(controller) {
        controller.enqueue(++n);
      },
      cancel(reason) {
        console.log(`  source cancelled after ${n} chunks (${String(reason)})`);
      },
    },
    { highWaterMark: 0 }, // only pull when someone reads
  );
}

async function take<T>(stream: ReadableStream<T>, count: number): Promise<T[]> {
  await using reader = disposableReader(stream);
  const items: T[] = [];
  while (items.length < count) {
    const { done, value } = await reader.read();
    if (done) break;
    items.push(value);
  }
  return items;
}

console.log("stop reading early:");
const stream = counter();
console.log(`  took ${JSON.stringify(await take(stream, 3))}`);
console.log(`  locked afterwards: ${stream.locked}`);
// → source cancelled after 3 chunks (reader disposed), took [1,2,3], locked afterwards: false

// `await using` accepts sync disposables too; it just awaits nothing extra.
console.log("sync value in await using:");
{
  await using _plain = {
    [Symbol.dispose]() {
      console.log("  sync dispose");
    },
  };
}
// → sync dispose

export {};
