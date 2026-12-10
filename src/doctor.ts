/**
 * Runtime diagnostics. They are printed on every start, not buried behind a debug flag:
 * a duplicate skill root or a dead model route is exactly the failure a user would
 * otherwise experience as "pstack silently stopped working".
 */

export class Report {
  private readonly seen = new Set<string>();
  readonly lines: string[] = [];

  add(line: string): void {
    if (this.seen.has(line)) return;
    this.seen.add(line);
    this.lines.push(line);
  }

  get empty(): boolean {
    return this.lines.length === 0;
  }

  print(prefix: string): void {
    for (const line of this.lines) console.error(`${prefix} ${line}`);
  }
}

export interface Duplicate {
  id: string;
  source?: string;
}

export function describeDuplicates(kind: "skill" | "agent", duplicates: Duplicate[]): string[] {
  return duplicates.map(({ id, source }) =>
    source
      ? `duplicate ${kind} "${id}" is also defined at ${source}; remove the other copy to make the winner unambiguous`
      : `duplicate ${kind} "${id}" is also defined outside this package; remove the other copy to make the winner unambiguous`,
  );
}
