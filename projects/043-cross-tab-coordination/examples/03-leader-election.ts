// 03 · One tab does the work: leader election with a lock that's never let go.
import { runForLeader } from "./_leader";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const settle = () => sleep(10);

const openTab = (name: string) => {
  const closing = new AbortController();
  const finished = runForLeader(
    "poller",
    (leadership) => {
      console.log(`${name} leads`);
      leadership.addEventListener("abort", () => console.log(`${name} stops`), { once: true });
    },
    closing.signal,
  ).catch((error: DOMException) => console.log(`${name} lost the lock: ${error.name}`));
  return { close: () => closing.abort(), finished };
};

const one = openTab("tab 1"); // → tab 1 leads
const two = openTab("tab 2");
const three = openTab("tab 3");
await settle();

const { held, pending } = await navigator.locks.query();
console.log(held?.length, "held,", pending?.length, "waiting"); // → 1 held, 2 waiting

// A follower closing only leaves the queue. Nobody else notices.
two.close();
await two.finished;

// The leader closing hands over to the next tab in line.
one.close(); // → tab 1 stops
await settle(); // → tab 3 leads

// steal: true takes the lock by force. The old holder's code keeps running, so
// it has to be told to stop. That's what the `leadership` signal is for.
await navigator.locks.request("poller", { steal: true }, () => console.log("stolen")); // → stolen
await three.finished; // → tab 3 stops
// → tab 3 lost the lock: AbortError
