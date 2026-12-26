// Camelot harmonic wheel utilities for Automix & key matching (Apache-2.0)

const KEY_TO_CAMELOT: Record<string, string> = {
  "ABM": "1A", "G#M": "1A", "B": "1B",
  "EBM": "2A", "D#M": "2A", "F#": "2B", "GB": "2B",
  "BBM": "3A", "A#M": "3A", "DB": "3B", "C#": "3B",
  "FM": "4A", "AB": "4B", "G#": "4B",
  "CM": "5A", "EB": "5B", "D#": "5B",
  "GM": "6A", "BB": "6B", "A#": "6B",
  "DM": "7A", "F": "7B",
  "AM": "8A", "C": "8B",
  "EM": "9A", "G": "9B",
  "BM": "10A", "D": "10B",
  "F#M": "11A", "GBM": "11A", "A": "11B",
  "DBM": "12A", "C#M": "12A", "E": "12B"
};

export function toCamelotKey(musicalKey: string | null | undefined): string | null {
  if (!musicalKey) return null;
  const normalized = musicalKey
    .trim()
    .toUpperCase()
    .replace(/\s+MINOR/g, "M")
    .replace(/\s+MIN/g, "M")
    .replace(/\s+MAJOR/g, "")
    .replace(/\s+MAJ/g, "")
    .replace(/\s+/g, "");
  if (/^(1[0-2]|[1-9])[AB]$/.test(normalized)) return normalized;
  return KEY_TO_CAMELOT[normalized] ?? null;
}

export function harmonicCompatibilityScore(camelotA: string | null | undefined, camelotB: string | null | undefined): number {
  if (!camelotA || !camelotB) return 0.5;
  const matchA = /^(1[0-2]|[1-9])([AB])$/.exec(camelotA);
  const matchB = /^(1[0-2]|[1-9])([AB])$/.exec(camelotB);
  if (!matchA || !matchB) return 0.5;
  const numA = Number(matchA[1]);
  const numB = Number(matchB[1]);
  const letterA = matchA[2];
  const letterB = matchB[2];
  if (numA === numB && letterA === letterB) return 1.0; // Exact match
  const dist = Math.min(Math.abs(numA - numB), 12 - Math.abs(numA - numB));
  if (letterA === letterB && dist === 1) return 0.92; // Adjacent energy step
  if (numA === numB && letterA !== letterB) return 0.88; // Relative major/minor
  if (letterA === letterB && dist === 2) return 0.65; // Energy boost (+2)
  return Math.max(0.1, 0.5 - dist * 0.08);
}
