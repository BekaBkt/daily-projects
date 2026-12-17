import { useState } from "react";
import { DatePicker } from "./DatePicker";
import { addDays, addMonths, startOfDay, weekStartFor, weekdayNames } from "./calendar";

const LOCALES = [
  { tag: "en-US", name: "English (US)" },
  { tag: "en-GB", name: "English (UK)" },
  { tag: "de-DE", name: "Deutsch" },
  { tag: "tr-TR", name: "Türkçe" },
  { tag: "ja-JP", name: "日本語" },
  { tag: "he-IL", name: "עברית" },
] as const;

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const MS_PER_DAY = 86_400_000;
// Round, because a DST change makes one "day" 23 or 25 hours long.
const nightsBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);

export function App() {
  const today = startOfDay(new Date());
  const [locale, setLocale] = useState<string>("en-US");
  const [checkIn, setCheckIn] = useState<Date | null>(addDays(today, 7));
  const [checkOut, setCheckOut] = useState<Date | null>(addDays(today, 10));
  const [delivery, setDelivery] = useState<Date | null>(null);

  const longDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : null;
  const firstWeekday = weekdayNames(locale, weekStartFor(locale))[0].long;

  function changeCheckIn(date: Date | null) {
    setCheckIn(date);
    // Keep the range valid instead of showing an error the user didn't cause.
    if (date && checkOut && checkOut <= date) setCheckOut(addDays(date, 1));
  }

  return (
    <main className="page">
      <header className="intro">
        <h1>Date Picker</h1>
        <p>
          A text field you can type into, plus a calendar dialog you can drive with the keyboard. Open it with the
          button or <kbd>Alt</kbd> + <kbd>↓</kbd>, move with the arrow keys, <kbd>PageUp</kbd> / <kbd>PageDown</kbd>{" "}
          for months (add <kbd>Shift</kbd> for years), <kbd>Home</kbd> / <kbd>End</kbd> for the week, and{" "}
          <kbd>Enter</kbd> to pick.
        </p>
      </header>

      <section className="card" aria-labelledby="locale-label">
        <label id="locale-label" className="field-label" htmlFor="locale">
          Locale
        </label>
        <select id="locale" className="select" value={locale} onChange={(e) => setLocale(e.target.value)}>
          {LOCALES.map((l) => (
            <option key={l.tag} value={l.tag}>
              {l.name} · {l.tag}
            </option>
          ))}
        </select>
        <p className="note">
          Weeks start on <strong>{firstWeekday}</strong>; the input order and month names follow the locale too.
        </p>
      </section>

      <form className="card" aria-labelledby="stay-heading" onSubmit={(e) => e.preventDefault()}>
        <h2 id="stay-heading">Book a stay</h2>
        <div className="row">
          <DatePicker
            label="Check-in"
            locale={locale}
            value={checkIn}
            onChange={changeCheckIn}
            min={today}
            max={addMonths(today, 12)}
            required
          />
          <DatePicker
            label="Check-out"
            locale={locale}
            value={checkOut}
            onChange={setCheckOut}
            min={checkIn ? addDays(checkIn, 1) : addDays(today, 1)}
            max={checkIn ? addDays(checkIn, 30) : addMonths(today, 12)}
            description="Up to 30 nights."
            required
          />
        </div>
        <p className="summary" aria-live="polite">
          {checkIn && checkOut && nights !== null && nights > 0
            ? `${nights} ${nights === 1 ? "night" : "nights"}: ${longDate.formatRange(checkIn, checkOut)}`
            : "Pick both dates to see your stay."}
        </p>
      </form>

      <form className="card" aria-labelledby="delivery-heading" onSubmit={(e) => e.preventDefault()}>
        <h2 id="delivery-heading">Schedule a delivery</h2>
        <DatePicker
          label="Delivery date"
          locale={locale}
          value={delivery}
          onChange={setDelivery}
          min={addDays(today, 2)}
          max={addMonths(today, 2)}
          isDateUnavailable={isWeekend}
          description="Weekdays only, from two days out."
        />
        <p className="summary" aria-live="polite">
          {delivery ? `Arriving ${new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(delivery)}.` : "No date chosen yet."}
        </p>
      </form>
    </main>
  );
}
