import { visualize, type Match } from "./regex";

interface Props {
  matches: Match[];
  active: number;
  onSelect: (index: number) => void;
}

export function MatchList({ matches, active, onSelect }: Props) {
  if (matches.length === 0) {
    return <p className="empty-note">No matches.</p>;
  }

  const current = matches[Math.min(active, matches.length - 1)];

  return (
    <div className="match-panel">
      <ol className="match-list" aria-label="Matches">
        {matches.map((m, i) => (
          <li key={i}>
            <button
              type="button"
              aria-current={i === active ? "true" : undefined}
              onClick={() => onSelect(i)}
            >
              <span className="match-num">{i + 1}</span>
              <code>{visualize(m.text)}</code>
              <span className="range">
                {m.start}–{m.end}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <section aria-labelledby="groups-title" className="groups">
        <h3 id="groups-title">Groups of match {active + 1}</h3>
        {current.groups.length === 0 ? (
          <p className="empty-note">This pattern has no capture groups.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Name</th>
                <th scope="col">Range</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {current.groups.map((g) => (
                <tr key={g.index} className={g.text === null ? "unmatched" : undefined}>
                  <td>${g.index}</td>
                  <td>{g.name ?? "—"}</td>
                  <td>{g.start < 0 ? "—" : `${g.start}–${g.end}`}</td>
                  <td>
                    {g.text === null ? (
                      <span className="muted">did not participate</span>
                    ) : (
                      <code>{visualize(g.text)}</code>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
