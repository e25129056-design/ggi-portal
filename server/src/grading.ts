export type Scale = {
  assignmentWeight: number;
  passMark: number;
  bands: { letter: string; min: number; points: number }[];
};

export type GpaRules = {
  minGraduationCgpa: number;
  requireFinancialClearance: boolean;
  roundingDecimals: number;
  allowRetakeReplacement: boolean;
};

export function grade(scale: Scale, assignment: number, exam: number) {
  const final = Math.round((assignment * scale.assignmentWeight + exam * (100 - scale.assignmentWeight)) / 100);
  const band = [...scale.bands].sort((a, b) => b.min - a.min).find((b) => final >= b.min) ?? scale.bands[scale.bands.length - 1];
  return { assignment, exam, final, letter: band.letter, points: band.points };
}

export function gradeFromEntry(
  scale: Scale,
  entry: { assignment?: number; exam?: number; final?: number; letter?: string }
) {
  const sorted = [...scale.bands].sort((a, b) => b.min - a.min);
  if (entry.assignment !== undefined && entry.exam !== undefined) {
    const g = grade(scale, Number(entry.assignment), Number(entry.exam));
    return { ...g, passed: g.final >= scale.passMark };
  }
  if (entry.final !== undefined) {
    const final = Math.round(Number(entry.final));
    const band = sorted.find((b) => final >= b.min) ?? sorted[sorted.length - 1];
    return {
      assignment: final,
      exam: final,
      final,
      letter: band.letter,
      points: band.points,
      passed: final >= scale.passMark,
    };
  }
  if (entry.letter) {
    const target = entry.letter.trim().toUpperCase();
    const band = sorted.find((b) => b.letter.toUpperCase() === target);
    if (!band) return null;
    const final = band.min;
    return {
      assignment: final,
      exam: final,
      final,
      letter: band.letter,
      points: band.points,
      passed: final >= scale.passMark || band.points > 0,
    };
  }
  return null;
}

export function gpa(modules: { credits: number; points: number }[], decimals = 2) {
  const credits = modules.reduce((n, m) => n + Number(m.credits || 0), 0);
  if (!credits) return 0;
  const factor = 10 ** decimals;
  return Math.round((factor * modules.reduce((n, m) => n + Number(m.credits || 0) * Number(m.points || 0), 0)) / credits) / factor;
}
