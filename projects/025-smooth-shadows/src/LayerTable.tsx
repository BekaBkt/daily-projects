import { compositeAlpha, type Layer } from "./shadow";

const round = (value: number, digits = 1) => Number(value.toFixed(digits)).toString();

export function LayerTable({ layers }: { layers: readonly Layer[] }) {
  const naive = layers.reduce((sum, layer) => sum + layer.alpha, 0);
  const composite = compositeAlpha(layers.map((layer) => layer.alpha));
  const maxAlpha = Math.max(...layers.map((layer) => layer.alpha));

  return (
    <div className="table-wrap">
      <table>
        <caption>
          Composite opacity {Math.round(composite * 100)}% (the plain sum of alphas would be {Math.round(naive * 100)}%)
        </caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">x</th>
            <th scope="col">y</th>
            <th scope="col">Blur</th>
            <th scope="col">Spread</th>
            <th scope="col">Alpha</th>
          </tr>
        </thead>
        <tbody>
          {layers.map((layer, i) => (
            <tr key={i}>
              <th scope="row">{i + 1}</th>
              <td>{round(layer.x)}</td>
              <td>{round(layer.y)}</td>
              <td>{round(layer.blur)}</td>
              <td>{round(layer.spread)}</td>
              <td>
                <span className="alpha-cell">
                  <span
                    className="alpha-bar"
                    aria-hidden="true"
                    style={{ inlineSize: `${(layer.alpha / maxAlpha) * 100}%` }}
                  />
                  {round(layer.alpha, 3)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
