export interface Sample {
  label: string;
  pattern: string;
  flags: string;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    label: "ISO dates",
    pattern: String.raw`(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>\d{2})`,
    flags: "",
    text: "Released 2026-12-03, patched 2026-12-15.\nNot a date: 2026-13-01.",
  },
  {
    label: "CSS colors",
    pattern: String.raw`#(?:[\da-f]{3}){1,2}\b|rgb\((\d+)[ ,]+(\d+)[ ,]+(\d+)\)`,
    flags: "i",
    text: ".btn { color: #FFF; background: #4b4fd8; border-color: rgb(27, 29, 42); }",
  },
  {
    label: "Line starts",
    pattern: String.raw`^(\s*)([-*]|\d+\.)\s`,
    flags: "m",
    text: "- milk\n  * oat\n1. eggs\nnot a list item\n2. flour",
  },
  {
    label: "Backtracking trap",
    pattern: "^(a+)+$",
    flags: "",
    text: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!",
  },
];
