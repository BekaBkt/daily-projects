import { useState } from "react";
import { DataTable, type Column } from "./DataTable";
import { describeSort, type SortRule } from "./sort";

type Kind = "Terrestrial" | "Gas giant" | "Ice giant" | "Dwarf";

interface Body {
  name: string;
  kind: Kind;
  /** Mean diameter in km. */
  diameter: number;
  /** Semi-major axis in astronomical units. */
  distance: number;
  /** Orbital period in Earth years. */
  period: number;
  /** Year of discovery, `null` for bodies known since antiquity. */
  discovered: number | null;
}

const bodies: Body[] = [
  { name: "Mercury", kind: "Terrestrial", diameter: 4879, distance: 0.39, period: 0.24, discovered: null },
  { name: "Venus", kind: "Terrestrial", diameter: 12104, distance: 0.72, period: 0.62, discovered: null },
  { name: "Earth", kind: "Terrestrial", diameter: 12756, distance: 1, period: 1, discovered: null },
  { name: "Mars", kind: "Terrestrial", diameter: 6792, distance: 1.52, period: 1.88, discovered: null },
  { name: "Ceres", kind: "Dwarf", diameter: 939, distance: 2.77, period: 4.6, discovered: 1801 },
  { name: "Jupiter", kind: "Gas giant", diameter: 142984, distance: 5.2, period: 11.86, discovered: null },
  { name: "Saturn", kind: "Gas giant", diameter: 120536, distance: 9.54, period: 29.46, discovered: null },
  { name: "Uranus", kind: "Ice giant", diameter: 51118, distance: 19.19, period: 84.01, discovered: 1781 },
  { name: "Neptune", kind: "Ice giant", diameter: 49528, distance: 30.07, period: 164.8, discovered: 1846 },
  { name: "Pluto", kind: "Dwarf", diameter: 2377, distance: 39.48, period: 248, discovered: 1930 },
  { name: "Haumea", kind: "Dwarf", diameter: 1632, distance: 43.1, period: 284, discovered: 2004 },
  { name: "Makemake", kind: "Dwarf", diameter: 1430, distance: 45.4, period: 306, discovered: 2005 },
  { name: "Eris", kind: "Dwarf", diameter: 2326, distance: 67.7, period: 559, discovered: 2005 },
];

type Key = "name" | "kind" | "diameter" | "distance" | "period" | "discovered";

const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

const columns: Column<Body, Key>[] = [
  { key: "name", header: "Name", value: (body) => body.name },
  {
    key: "kind",
    header: "Type",
    value: (body) => body.kind,
    render: (body) => (
      <span className="kind" data-kind={body.kind}>
        {body.kind}
      </span>
    ),
  },
  {
    key: "diameter",
    header: "Diameter (km)",
    value: (body) => body.diameter,
    render: (body) => integer.format(body.diameter),
    align: "end",
  },
  {
    key: "distance",
    header: "Distance (AU)",
    value: (body) => body.distance,
    render: (body) => decimal.format(body.distance),
    align: "end",
  },
  {
    key: "period",
    header: "Orbit (years)",
    value: (body) => body.period,
    render: (body) => decimal.format(body.period),
    align: "end",
  },
  { key: "discovered", header: "Discovered", value: (body) => body.discovered, align: "end" },
];

const headerOf = (key: Key) => columns.find((column) => column.key === key)?.header ?? key;

export function App() {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["Earth"]));
  const [rules, setRules] = useState<SortRule<Key>[]>([{ key: "distance", direction: "ascending" }]);

  const picked = bodies.filter((body) => selected.has(body.name));

  return (
    <main className="page">
      <header className="intro">
        <h1>Sortable Data Table</h1>
        <p>
          Click a column header to sort, click again to reverse, a third time to clear. Hold <kbd>Shift</kbd> while
          clicking (or press <kbd>Shift</kbd> + <kbd>Enter</kbd>) to add a column as a tie-breaker. Shift+click a
          checkbox to select a range of rows in the order you see them.
        </p>
      </header>

      <DataTable
        caption="Planets and dwarf planets of the Solar System"
        columns={columns}
        rows={bodies}
        getRowId={(body) => body.name}
        rowHeader="name"
        defaultSort={rules}
        onSortChange={setRules}
        selected={selected}
        onSelectedChange={setSelected}
      />

      <section className="card summary" aria-labelledby="summary-title">
        <h2 id="summary-title">State</h2>
        <dl>
          <dt>Sort</dt>
          <dd>{describeSort(rules, headerOf)}</dd>
          <dt>Selected</dt>
          <dd>{picked.length === 0 ? "Nothing selected." : picked.map((body) => body.name).join(", ")}</dd>
        </dl>
      </section>
    </main>
  );
}
