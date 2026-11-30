import { useId, useState } from "react";
import { Toaster, type Placement } from "./Toaster";
import { toast } from "./toast";

const INITIAL_FILES = ["Q4 roadmap.pdf", "Invoice-1042.pdf", "team-photo.jpg", "notes.md"];
const PLACEMENTS: Placement[] = ["bottom-end", "bottom-center", "top-end", "top-center"];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function App() {
  const [files, setFiles] = useState(INITIAL_FILES);
  const [placement, setPlacement] = useState<Placement>("bottom-end");
  const [failUploads, setFailUploads] = useState(false);
  const placementId = useId();

  const deleteFile = (name: string) => {
    const index = files.indexOf(name);
    setFiles((list) => list.filter((f) => f !== name));
    toast(`Deleted “${name}”`, {
      action: {
        label: "Undo",
        onClick: () =>
          setFiles((list) =>
            list.includes(name) ? list : [...list.slice(0, index), name, ...list.slice(index)],
          ),
      },
    });
  };

  const upload = () => {
    const name = `scan-${Math.floor(Math.random() * 900 + 100)}.png`;
    const work = wait(1800).then(() => {
      if (failUploads) throw new Error("The server took too long to respond");
      return name;
    });
    toast
      .promise(work, {
        loading: `Uploading ${name}…`,
        success: (file) => `${file} uploaded`,
        error: (err) => `Upload failed: ${err instanceof Error ? err.message : "unknown error"}`,
      })
      .then((file) => setFiles((list) => [...list, file]))
      .catch(() => {});
  };

  const burst = () => {
    for (let i = 1; i <= 6; i += 1) {
      toast(`Sync batch ${i} of 6 finished`, { duration: 3_000 });
    }
  };

  return (
    <main className="page">
      <header className="intro">
        <h1>Toast Notifications</h1>
        <p>
          A toast stack that waits for you: timers pause on hover, focus and hidden tabs; screen
          readers hear each message; <kbd>F8</kbd> jumps into the stack, <kbd>Esc</kbd> closes a
          toast, and you can swipe one away. At most three show at once, the rest queue.
        </p>
      </header>

      <section className="panel" aria-labelledby="files-heading">
        <div className="panel-head">
          <h2 id="files-heading">Files</h2>
          <button type="button" className="btn primary" onClick={upload}>
            Upload a scan
          </button>
        </div>
        {files.length === 0 ? (
          <p className="empty">No files. Undo a delete or upload one.</p>
        ) : (
          <ul className="files">
            {files.map((name) => (
              <li key={name}>
                <span>{name}</span>
                <button
                  type="button"
                  className="btn ghost"
                  aria-label={`Delete ${name}`}
                  onClick={() => deleteFile(name)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={failUploads}
            onChange={(e) => setFailUploads(e.target.checked)}
          />
          Make uploads fail
        </label>
      </section>

      <section className="panel" aria-labelledby="more-heading">
        <h2 id="more-heading">More cases</h2>
        <div className="actions">
          <button type="button" className="btn" onClick={() => toast.success("Draft saved")}>
            Success
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              toast.error("Connection lost", {
                description: "Changes are kept locally and will sync when you're back online.",
                duration: Infinity,
              })
            }
          >
            Sticky error
          </button>
          <button type="button" className="btn" onClick={burst}>
            Queue six
          </button>
          <button type="button" className="btn" onClick={() => toast.dismiss()}>
            Dismiss all
          </button>
        </div>
        <div className="field">
          <label htmlFor={placementId}>Placement</label>
          <select
            id={placementId}
            value={placement}
            onChange={(e) => setPlacement(e.target.value as Placement)}
          >
            {PLACEMENTS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </section>

      <Toaster placement={placement} />
    </main>
  );
}
