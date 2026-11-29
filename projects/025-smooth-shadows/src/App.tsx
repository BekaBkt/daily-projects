import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { DEFAULT_SURFACE, PRESETS, RANGES, stateFromHash, stateToHash, type AppState, type NumericKey, type RangeSpec } from "./config";
import { LayerTable } from "./LayerTable";
import { buildLayers, hexToRgb, singleLayer, toBoxShadow, toCssRule, type ShadowConfig } from "./shadow";

interface RangeFieldProps {
  spec: RangeSpec;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function RangeField({ spec, value, disabled, onChange }: RangeFieldProps) {
  const id = useId();
  const text = spec.format(value);
  return (
    <div className="range-field">
      <label htmlFor={id}>{spec.label}</label>
      <output htmlFor={id}>{text}</output>
      <input
        id={id}
        type="range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="color-field">
      <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      <label htmlFor={id}>{label}</label>
      <code>{value}</code>
    </div>
  );
}

const sameConfig = (a: ShadowConfig, b: ShadowConfig) =>
  (Object.keys(a) as (keyof ShadowConfig)[]).every((key) => a[key] === b[key]);

export function App() {
  const [state, setState] = useState<AppState>(() => stateFromHash(window.location.hash));
  const [compare, setCompare] = useState(false);
  const [status, setStatus] = useState("");
  const { config, surface } = state;

  const rgb = hexToRgb(config.color) ?? { r: 0, g: 0, b: 0 };
  const layers = useMemo(() => buildLayers(config), [config]);
  const css = toCssRule(layers, rgb);
  const single = toBoxShadow([singleLayer(config)], rgb);

  useEffect(() => {
    // replaceState, not location.hash: dragging a slider shouldn't fill the back button history.
    window.history.replaceState(null, "", `#${stateToHash(state)}`);
  }, [state]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  const update = (patch: Partial<ShadowConfig>) =>
    setState((prev) => ({ ...prev, config: { ...prev.config, ...patch } }));

  const setNumber = (key: NumericKey, value: number) =>
    setState((prev) => {
      const next = { ...prev.config };
      next[key] = value;
      return { ...prev, config: next };
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(css);
      setStatus("CSS copied to clipboard.");
    } catch {
      setStatus("Couldn't reach the clipboard. Select the code and copy it by hand.");
    }
  };

  const activePreset = PRESETS.find((preset) => sameConfig(preset.config, config))?.name;
  const previewStyle = { "--surface": surface } as CSSProperties;

  return (
    <div className="app">
      <header>
        <h1>Smooth Shadows</h1>
        <p>
          Stack several soft shadows instead of one big one. Opacity is split so the layers still add up to the
          value you pick.
        </p>
      </header>

      <div className="layout">
        <form className="controls" onSubmit={(e) => e.preventDefault()} aria-label="Shadow settings">
          <fieldset>
            <legend>Presets</legend>
            <div className="presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  aria-pressed={activePreset === preset.name}
                  onClick={() => setState((prev) => ({ ...prev, config: preset.config }))}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Shape</legend>
            {RANGES.filter((spec) => spec.key !== "curve" && spec.key !== "falloff").map((spec) => (
              <RangeField key={spec.key} spec={spec} value={config[spec.key]} onChange={(v) => setNumber(spec.key, v)} />
            ))}
          </fieldset>

          <fieldset>
            <legend>Distribution</legend>
            {RANGES.filter((spec) => spec.key === "curve" || spec.key === "falloff").map((spec) => (
              <RangeField
                key={spec.key}
                spec={spec}
                value={config[spec.key]}
                disabled={config.layers === 1}
                onChange={(v) => setNumber(spec.key, v)}
              />
            ))}
            {config.layers === 1 && <p className="hint">Add a second layer to shape the distribution.</p>}
          </fieldset>

          <fieldset>
            <legend>Color</legend>
            <ColorField label="Shadow" value={config.color} onChange={(color) => update({ color })} />
            <ColorField
              label="Surface"
              value={surface}
              onChange={(value) => setState((prev) => ({ ...prev, surface: value }))}
            />
            <p className="hint">Tinting the shadow toward the surface hue looks more natural than pure black.</p>
          </fieldset>

          <button
            type="button"
            className="reset"
            onClick={() => setState({ config: PRESETS[1].config, surface: DEFAULT_SURFACE })}
          >
            Reset
          </button>
        </form>

        <section className="results" aria-labelledby="preview-heading">
          <div className="preview-head">
            <h2 id="preview-heading">Preview</h2>
            <label className="toggle">
              <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
              Compare with a single shadow
            </label>
          </div>

          <div className="stage" style={previewStyle}>
            <div className="card" style={{ boxShadow: toBoxShadow(layers, rgb) }} tabIndex={0}>
              <strong>{config.layers === 1 ? "Single" : `${config.layers} layers`}</strong>
              <span>Hover or focus to lift</span>
            </div>
            {compare && (
              <div className="card" style={{ boxShadow: single }} tabIndex={0}>
                <strong>Single</strong>
                <span>Same distance, blur and opacity</span>
              </div>
            )}
          </div>

          <div className="output">
            <div className="output-head">
              <h2>CSS</h2>
              <button type="button" onClick={copy}>
                Copy
              </button>
            </div>
            <pre tabIndex={0} aria-label="Generated CSS">
              <code>{css}</code>
            </pre>
            <p className="status" role="status">
              {status}
            </p>
          </div>

          <details>
            <summary>Layer breakdown</summary>
            <LayerTable layers={layers} />
          </details>
        </section>
      </div>
    </div>
  );
}
