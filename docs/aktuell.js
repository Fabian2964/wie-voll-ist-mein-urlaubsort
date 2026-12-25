// Alter der Daten. Wird von der Seite und von werkzeug/pruefen.mjs genutzt.
// Stand ist "2026", "2026-10" oder "2026-10-31". Es zählt das Ende des Zeitraums.
const STAND = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/;

export function alterMonate(stand, heute = new Date()) {
  const t = STAND.exec(stand);
  if (!t) return NaN;
  return (heute.getFullYear() - Number(t[1])) * 12 + heute.getMonth() + 1 - Number(t[2] ?? 12);
}

export const zuAlt = (quelle, heute) => !(alterMonate(quelle.stand, heute) <= quelle.hoechstalterMonate);

export function ueberfaellig(pruefenBis, heute = new Date()) {
  return !(heute <= new Date(`${pruefenBis}T23:59:59`));
}

export function standText(stand) {
  const [jahr, monat, tag] = stand.split("-").map(Number);
  if (!monat) return String(jahr);
  const form = tag ? { day: "numeric", month: "long", year: "numeric" } : { month: "long", year: "numeric" };
  return new Date(jahr, monat - 1, tag || 1).toLocaleDateString("de-DE", form);
}
