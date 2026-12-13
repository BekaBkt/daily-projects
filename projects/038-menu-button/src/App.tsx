import { useMemo, useRef, useState } from "react";
import { Menu, MenuCheckboxItem, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator } from "./Menu";

interface FileEntry {
  id: number;
  name: string;
  ext: string;
  bytes: number;
  modified: string;
  starred: boolean;
}

type SortKey = "name" | "modified" | "size";

const INITIAL_FILES: FileEntry[] = [
  { id: 1, name: "Q3 report", ext: "pdf", bytes: 2_400_000, modified: "2026-12-09", starred: true },
  { id: 2, name: "Roadmap", ext: "fig", bytes: 18_200_000, modified: "2026-12-12", starred: false },
  { id: 3, name: "Invoice 0042", ext: "pdf", bytes: 96_000, modified: "2026-11-28", starred: false },
  { id: 4, name: "Team offsite", ext: "jpg", bytes: 4_800_000, modified: "2026-10-17", starred: false },
  { id: 5, name: "Design tokens", ext: "json", bytes: 14_500, modified: "2026-12-03", starred: false },
];

const megabytes = new Intl.NumberFormat("en", { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
const kilobytes = new Intl.NumberFormat("en", { style: "unit", unit: "kilobyte", maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

const formatSize = (bytes: number) =>
  bytes >= 1_000_000 ? megabytes.format(bytes / 1_000_000) : kilobytes.format(Math.max(1, bytes / 1_000));

// Parse as local midnight; `new Date("2026-12-09")` would be UTC and can show the previous day.
const formatDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return dateFormat.format(new Date(y, m - 1, d));
};

const COMPARATORS: Record<SortKey, (a: FileEntry, b: FileEntry) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  modified: (a, b) => b.modified.localeCompare(a.modified),
  size: (a, b) => b.bytes - a.bytes,
};

const DotsIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <circle cx="3" cy="8" r="1.5" fill="currentColor" />
    <circle cx="8" cy="8" r="1.5" fill="currentColor" />
    <circle cx="13" cy="8" r="1.5" fill="currentColor" />
  </svg>
);

const ChevronIcon = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className="chevron">
    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function App() {
  const [files, setFiles] = useState(INITIAL_FILES);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [showExtensions, setShowExtensions] = useState(true);
  const [showDetails, setShowDetails] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [status, setStatus] = useState("");
  const nextId = useRef(INITIAL_FILES.length + 1);
  // When the row that owns the open menu goes away, focus lands here instead of on <body>.
  const headingRef = useRef<HTMLHeadingElement>(null);

  const visible = useMemo(
    () => files.filter((f) => !starredOnly || f.starred).sort(COMPARATORS[sortKey]),
    [files, sortKey, starredOnly],
  );

  const fullName = (f: FileEntry) => `${f.name}.${f.ext}`;

  const update = (id: number, patch: Partial<FileEntry>) =>
    setFiles((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const duplicate = (file: FileEntry) => {
    const copy = { ...file, id: nextId.current++, name: `${file.name} copy`, starred: false };
    setFiles((list) => [...list, copy]);
    setStatus(`Duplicated ${fullName(file)}.`);
  };

  const remove = (file: FileEntry) => {
    setFiles((list) => list.filter((f) => f.id !== file.id));
    headingRef.current?.focus();
    setStatus(`Deleted ${fullName(file)}.`);
  };

  return (
    <main className="page">
      <header className="intro">
        <h1>Menu Button</h1>
        <p>
          A WAI-ARIA menu button. Open a menu with <kbd>Enter</kbd>, <kbd>Space</kbd>, <kbd>↓</kbd> or <kbd>↑</kbd>,
          move with the arrows, <kbd>Home</kbd> and <kbd>End</kbd>, or type the first letters of an item.{" "}
          <kbd>Space</kbd> toggles a checkbox and keeps the menu open, <kbd>Enter</kbd> toggles and closes,{" "}
          <kbd>Esc</kbd> closes and puts focus back on the button.
        </p>
      </header>

      <section className="browser" aria-labelledby="files-heading">
        <div className="toolbar">
          <h2 id="files-heading" ref={headingRef} tabIndex={-1}>Files</h2>
          <Menu
            triggerClassName="button"
            trigger={
              <>
                View <ChevronIcon />
              </>
            }
          >
            <MenuCheckboxItem checked={showExtensions} onCheckedChange={setShowExtensions}>
              Show file extensions
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={showDetails} onCheckedChange={setShowDetails}>
              Show size and date
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={starredOnly} onCheckedChange={setStarredOnly}>
              Starred only
            </MenuCheckboxItem>
            <MenuSeparator />
            <MenuRadioGroup label="Sort by" value={sortKey} onValueChange={setSortKey}>
              <MenuRadioItem value="name">Name</MenuRadioItem>
              <MenuRadioItem value="modified">Last modified</MenuRadioItem>
              <MenuRadioItem value="size">Size</MenuRadioItem>
            </MenuRadioGroup>
          </Menu>
        </div>

        {visible.length > 0 ? (
          <ul className="files">
            {visible.map((file) => (
              <li key={file.id} className="file">
                <span className="file__badge" data-ext={file.ext} aria-hidden="true">
                  {file.ext}
                </span>
                <span className="file__name">
                  {showExtensions ? fullName(file) : file.name}
                  {file.starred && (
                    <span className="file__star" role="img" aria-label="Starred">
                      ★
                    </span>
                  )}
                </span>
                {showDetails && (
                  <span className="file__meta">
                    {formatSize(file.bytes)} · {formatDate(file.modified)}
                  </span>
                )}
                <Menu
                  align="end"
                  triggerClassName="icon-button"
                  triggerLabel={`Actions for ${fullName(file)}`}
                  trigger={<DotsIcon />}
                >
                  <MenuItem onSelect={() => setStatus(`Opened ${fullName(file)}.`)}>
                    Open
                  </MenuItem>
                  <MenuItem onSelect={() => duplicate(file)}>
                    Duplicate
                  </MenuItem>
                  <MenuItem disabled>Move to…</MenuItem>
                  <MenuCheckboxItem
                    checked={file.starred}
                    onCheckedChange={(starred) => {
                      update(file.id, { starred });
                      if (starredOnly && !starred) headingRef.current?.focus();
                      setStatus(`${starred ? "Starred" : "Unstarred"} ${fullName(file)}.`);
                    }}
                  >
                    Starred
                  </MenuCheckboxItem>
                  <MenuSeparator />
                  <MenuItem tone="danger" onSelect={() => remove(file)}>
                    Delete
                  </MenuItem>
                </Menu>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">
            <p>{files.length === 0 ? "Everything is deleted." : "No starred files."}</p>
            {files.length === 0 && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setFiles(INITIAL_FILES);
                  setStatus("Restored the sample files.");
                }}
              >
                Restore files
              </button>
            )}
          </div>
        )}

        <p className="status" role="status">
          {status}
        </p>
      </section>
    </main>
  );
}
