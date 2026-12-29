// File role: Provides shared workflow utility behavior in dates.ts.

// Calendar arithmetic uses UTC so daylight-saving and the host timezone cannot
// shift a JDE date. JDE dates in this workflow use MM/DD/YYYY.
export function current_jde_date(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', month: '2-digit', day: '2-digit', year: 'numeric',
  }).format(new Date());
}
/** Add 14 calendar days to the displayed OrderDate, not an Excel date or today's date. */
export function calculate_promised_delivery_date(order_date: string): string {
  const parts = order_date.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!parts) throw new Error(`Invalid JDE OrderDate "${order_date}"; expected MM/DD/YYYY.`);
  const [, month_text, day_text, year_text] = parts;
  const month = Number(month_text);
  const day = Number(day_text);
  const year = Number(year_text);
  const date = new Date(Date.UTC(year, month - 1, day));
  // JavaScript normalizes impossible dates (e.g. February 30); round-trip checks
  // reject them instead of silently calculating from a different date.
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error(`Invalid JDE OrderDate "${order_date}".`);
  }
  date.setUTCDate(date.getUTCDate() + 14);
  // UTC date arithmetic handles month/year boundaries and leap years automatically.
  return [date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCFullYear()]
    .map((value, index) => String(value).padStart(index === 2 ? 4 : 2, '0')).join('/');
}
