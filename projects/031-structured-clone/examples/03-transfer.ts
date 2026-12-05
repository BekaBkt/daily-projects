// 03 · Transfer instead of copy: moving big buffers to a worker.
//
// structuredClone(value, { transfer }) and postMessage(value, transfer) use
// the same option. A transferred ArrayBuffer is not copied: ownership moves
// and the original is detached (length 0, unusable). For a 50 MB image or
// audio buffer headed to a worker that's the difference between a copy and
// a pointer handoff.

const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);

// Plain clone: two independent buffers.
const copied = structuredClone(pixels);
copied[0] = 0;
console.log(pixels[0], copied[0], pixels.buffer !== copied.buffer);
// → 255 0 true

// Transfer: the view comes back over the moved buffer, the source is emptied.
const moved = structuredClone(pixels, { transfer: [pixels.buffer] });
console.log(moved.length, pixels.length, pixels.buffer.byteLength, pixels.buffer.detached);
// → 8 0 0 true

// Using a detached buffer doesn't throw on read, it just looks empty. That
// "why is my array suddenly empty" moment is the main transfer bug.
console.log(pixels[0]);
// → undefined
try {
  new Uint8Array(pixels.buffer);
} catch (error) {
  console.log((error as Error).name);
}
// → TypeError

// Transfer moves the whole ArrayBuffer, not the view's slice. A small view
// into a large buffer moves (and detaches) all of it. slice() first if you
// only mean to hand off a part.
const big = new ArrayBuffer(1024);
const header = new Uint8Array(big, 0, 16);
const sent = structuredClone(header, { transfer: [big] });
console.log(sent.byteLength, sent.buffer.byteLength, big.byteLength);
// → 16 1024 0

// The same mechanics with a real message port (what a Worker uses under the
// hood). The listener gets the buffer; the sender's copy is detached the
// moment postMessage returns, before the message is even delivered.
const { port1, port2 } = new MessageChannel();

const received = new Promise<{ width: number; data: Uint8ClampedArray }>((resolve) => {
  port2.addEventListener("message", (event: MessageEvent) => resolve(event.data), { once: true });
  port2.start();
});

const frame = { width: 2, data: new Uint8ClampedArray(2 * 2 * 4).fill(128) };
port1.postMessage(frame, [frame.data.buffer]);
console.log("after post:", frame.data.byteLength);
// → after post: 0

const message = await received;
console.log("worker got:", message.width, message.data.byteLength, message.data[0]);
// → worker got: 2 16 128
port1.close();
port2.close();

// Not everything is transferable. A plain object in `transfer` throws, and
// so does listing the same buffer twice.
const transferError = (transfer: Transferable[]) => {
  try {
    structuredClone(null, { transfer });
    return "ok";
  } catch (error) {
    return (error as DOMException).name;
  }
};
const once = new ArrayBuffer(8);
console.log(transferError([{} as Transferable]), transferError([once, once]));
// → DataCloneError DataCloneError

export {};
