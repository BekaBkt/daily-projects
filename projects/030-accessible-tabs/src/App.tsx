import { useId, useState } from "react";
import { Tab, TabList, TabPanel, Tabs, type Activation } from "./Tabs";
import type { Direction } from "./roving";

const RELEASES = [
  {
    version: "3.2.0",
    date: "Dec 1",
    notes: ["Tabs can be oriented vertically", "Manual activation mode", "Fixed indicator jump on font load"],
  },
  {
    version: "3.1.0",
    date: "Nov 18",
    notes: ["RTL support for arrow keys", "Disabled tabs are skipped by the keyboard"],
  },
  {
    version: "3.0.0",
    date: "Nov 2",
    notes: ["Compound API: Tabs, TabList, Tab, TabPanel", "Dropped the `items` array prop"],
  },
];

const MEMBERS = [
  { name: "Aigerim Sadykova", role: "Owner" },
  { name: "Daniyar Omarov", role: "Editor" },
  { name: "Elif Yıldız", role: "Viewer" },
];

export function App() {
  const [tab, setTab] = useState("general");
  const [activation, setActivation] = useState<Activation>("automatic");
  const [direction, setDirection] = useState<Direction>("ltr");
  const [projectName, setProjectName] = useState("Atlas");
  const settingsHeading = useId();
  const releasesHeading = useId();
  const nameId = useId();

  return (
    <main className="page">
      <header className="intro">
        <h1>Accessible Tabs</h1>
        <p>
          A compound tabs component that follows the WAI-ARIA tabs pattern: one tab stop for the
          whole list, <kbd>←</kbd> <kbd>→</kbd> (or <kbd>↑</kbd> <kbd>↓</kbd> when vertical),{" "}
          <kbd>Home</kbd> and <kbd>End</kbd> to move, disabled tabs skipped, and an indicator that
          slides to the selected tab.
        </p>
      </header>

      <section className="demo" aria-labelledby={settingsHeading}>
        <div className="demo-head">
          <h2 id={settingsHeading}>Project settings</h2>
          <div className="controls">
            <fieldset className="segmented">
              <legend>Activation</legend>
              {(["automatic", "manual"] as const).map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="activation"
                    value={mode}
                    checked={activation === mode}
                    onChange={() => setActivation(mode)}
                  />
                  <span>{mode}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="segmented">
              <legend>Direction</legend>
              {(["ltr", "rtl"] as const).map((dir) => (
                <label key={dir}>
                  <input
                    type="radio"
                    name="direction"
                    value={dir}
                    checked={direction === dir}
                    onChange={() => setDirection(dir)}
                  />
                  <span>{dir.toUpperCase()}</span>
                </label>
              ))}
            </fieldset>
          </div>
        </div>

        <p className="hint">
          {activation === "automatic"
            ? "Arrow keys select the tab they land on."
            : "Arrow keys move focus; press Enter or Space to open a tab."}{" "}
          Selected: <code>{tab}</code>
        </p>

        <div dir={direction} className="card">
          <Tabs value={tab} onValueChange={setTab} activation={activation}>
            <TabList aria-labelledby={settingsHeading}>
              <Tab value="general">General</Tab>
              <Tab value="members">
                Members <span className="badge">{MEMBERS.length}</span>
              </Tab>
              <Tab value="billing" disabled>
                Billing
              </Tab>
              <Tab value="integrations">Integrations</Tab>
              <Tab value="notifications">Notifications</Tab>
              <Tab value="danger">Danger zone</Tab>
            </TabList>

            <TabPanel value="general" keepMounted>
              <label className="field" htmlFor={nameId}>
                Project name
              </label>
              <input
                id={nameId}
                className="input"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
              />
              <p className="muted">
                This panel stays mounted while hidden, so an edit survives switching tabs.
              </p>
            </TabPanel>
            <TabPanel value="members">
              <ul className="members">
                {MEMBERS.map((m) => (
                  <li key={m.name}>
                    <span>{m.name}</span>
                    <span className="muted">{m.role}</span>
                  </li>
                ))}
              </ul>
            </TabPanel>
            <TabPanel value="billing">
              <p>Only workspace admins can see billing.</p>
            </TabPanel>
            <TabPanel value="integrations">
              <p>No integrations yet. Connect a repository to deploy on every push.</p>
            </TabPanel>
            <TabPanel value="notifications">
              <label className="check">
                <input type="checkbox" defaultChecked /> Email me when a deploy fails
              </label>
              <label className="check">
                <input type="checkbox" /> Weekly usage summary
              </label>
            </TabPanel>
            <TabPanel value="danger">
              <p>
                Deleting <strong>{projectName || "this project"}</strong> removes its deployments
                and cannot be undone.
              </p>
              <button type="button" className="button danger">
                Delete project
              </button>
            </TabPanel>
          </Tabs>
        </div>
      </section>

      <section className="demo" aria-labelledby={releasesHeading}>
        <div className="demo-head">
          <h2 id={releasesHeading}>Release notes</h2>
        </div>
        <p className="hint">
          Vertical, manual activation: <kbd>↑</kbd> <kbd>↓</kbd> move focus, <kbd>Enter</kbd> opens.
        </p>
        <div className="card">
          <Tabs defaultValue={RELEASES[0].version} orientation="vertical" activation="manual">
            <TabList aria-labelledby={releasesHeading}>
              {RELEASES.map((r) => (
                <Tab key={r.version} value={r.version}>
                  <span className="version">v{r.version}</span>
                  <span className="muted small">{r.date}</span>
                </Tab>
              ))}
            </TabList>
            {RELEASES.map((r) => (
              <TabPanel key={r.version} value={r.version}>
                <h3>Version {r.version}</h3>
                <ul className="notes">
                  {r.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </TabPanel>
            ))}
          </Tabs>
        </div>
      </section>
    </main>
  );
}
