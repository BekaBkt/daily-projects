import { runMatch, type MatchRequest } from "./regex";

// A pattern like /(a+)+$/ can backtrack for minutes. Running it here keeps
// the page responsive, and the main thread can terminate this worker when
// it takes too long.
self.addEventListener("message", (event: MessageEvent<MatchRequest>) => {
  self.postMessage(runMatch(event.data));
});
