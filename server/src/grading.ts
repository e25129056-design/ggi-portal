export type Scale = { assignmentWeight: number; passMark: number; bands: { letter: string; min: number; points: number }[] };
export function grade(scale: Scale, assignment: number, exam: number) {
  const final = Math.round((assignment * scale.assignmentWeight + exam * (100 - scale.assignmentWeight)) / 100);
  const band = [...scale.bands].sort((a, b) => b.min - a.min).find(b => final >= b.min)!;
  return { assignment, exam, final, letter: band.letter, points: band.points };
}
export function gpa(modules: { credits: number; points: number }[]) {
  const credits = modules.reduce((n, m) => n + m.credits, 0);
  return credits ? Math.round(100 * modules.reduce((n, m) => n + m.credits * m.points, 0) / credits) / 100 : 0;
}
