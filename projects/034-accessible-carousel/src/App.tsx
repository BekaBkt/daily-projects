import { useState } from "react";
import { Carousel } from "./Carousel";

type Trip = {
  id: string;
  place: string;
  country: string;
  nights: number;
  blurb: string;
  scene: "peaks" | "coast" | "aurora" | "city" | "desert";
};

const trips: Trip[] = [
  {
    id: "tromso",
    place: "Tromsø",
    country: "Norway",
    nights: 4,
    blurb: "Polar nights, fjord ferries and a good chance of northern lights from late autumn on.",
    scene: "aurora",
  },
  {
    id: "zermatt",
    place: "Zermatt",
    country: "Switzerland",
    nights: 5,
    blurb: "A car-free village under the Matterhorn, with ski runs that cross into Italy.",
    scene: "peaks",
  },
  {
    id: "lisbon",
    place: "Lisbon",
    country: "Portugal",
    nights: 3,
    blurb: "Mild winter sun, steep tram lines and long lunches by the Tagus.",
    scene: "coast",
  },
  {
    id: "kyoto",
    place: "Kyoto",
    country: "Japan",
    nights: 6,
    blurb: "Quiet temples in the off-season and steaming bowls of yudofu on cold evenings.",
    scene: "city",
  },
  {
    id: "wadi-rum",
    place: "Wadi Rum",
    country: "Jordan",
    nights: 2,
    blurb: "Red sandstone valleys, cool clear nights and a sky full of stars.",
    scene: "desert",
  },
];

const highlights = [
  {
    id: "search",
    tag: "Search",
    title: "Results as you type",
    body: "Matches update on every keystroke and the best one is highlighted, so Enter always does the obvious thing.",
  },
  {
    id: "offline",
    tag: "Offline",
    title: "Drafts survive a dropped connection",
    body: "Edits are queued locally and synced when the network comes back, with a clear badge while they wait.",
  },
  {
    id: "themes",
    tag: "Themes",
    title: "Dark mode that follows the system",
    body: "The app reads the OS setting by default and remembers an explicit choice once you make one.",
  },
  {
    id: "shortcuts",
    tag: "Keyboard",
    title: "Shortcuts for everything",
    body: "Every action in the toolbar has a key binding, and ? opens a cheat sheet you can search.",
  },
];

export function App() {
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());

  const toggleSaved = (id: string) =>
    setSaved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <main className="page">
      <header className="page__header">
        <p className="eyebrow">Component · 034</p>
        <h1>Accessible Carousel</h1>
        <p className="lede">
          Scroll-snap does the sliding; React only keeps track of where it landed. Autoplay stops
          as soon as you interact, pauses on hover and off-screen, and starts paused if you prefer
          reduced motion.
        </p>
      </header>

      <section className="demo" aria-labelledby="trips-heading">
        <div className="demo__heading">
          <h2 id="trips-heading">Autoplay, looping</h2>
          <p>
            {saved.size === 0
              ? "No trips saved yet."
              : `Saved: ${trips
                  .filter((t) => saved.has(t.id))
                  .map((t) => t.place)
                  .join(", ")}`}
          </p>
        </div>

        <Carousel label="Winter trips" autoplay interval={5000}>
          {trips.map((trip) => (
            <article key={trip.id} className={`trip trip--${trip.scene}`}>
              <div className="trip__scene" aria-hidden="true">
                <span className="trip__sun" />
                <span className="trip__layer trip__layer--back" />
                <span className="trip__layer trip__layer--front" />
              </div>
              <div className="trip__body">
                <p className="trip__meta">
                  {trip.country} · {trip.nights} nights
                </p>
                <h3>{trip.place}</h3>
                <p>{trip.blurb}</p>
                <button
                  type="button"
                  className="trip__save"
                  aria-pressed={saved.has(trip.id)}
                  onClick={() => toggleSaved(trip.id)}
                >
                  {saved.has(trip.id) ? "Saved" : "Save trip"}
                </button>
              </div>
            </article>
          ))}
        </Carousel>
      </section>

      <section className="demo" aria-labelledby="highlights-heading">
        <div className="demo__heading">
          <h2 id="highlights-heading">Manual, no loop</h2>
          <p>Previous and Next stop at the ends instead of wrapping.</p>
        </div>

        <Carousel label="Release highlights" loop={false} className="carousel--cards">
          {highlights.map((item) => (
            <article key={item.id} className="highlight">
              <p className="highlight__tag">{item.tag}</p>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </Carousel>
      </section>

      <footer className="page__footer">
        <p>
          Keyboard: <kbd>Tab</kbd> into the controls, then <kbd>←</kbd> <kbd>→</kbd> change slides
          and <kbd>Home</kbd> / <kbd>End</kbd> jump to the first / last one.
        </p>
      </footer>
    </main>
  );
}
