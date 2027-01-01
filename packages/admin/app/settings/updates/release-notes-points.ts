/**
 * A release's notes as the points they are made of. The changelog breaks a point over several lines and
 * groups them under "### Changed"; on a screen each is one line of a list, and the group says nothing a
 * reader deciding whether to install needs.
 */
export class ReleaseNotesPoints {
  static of(notes: string): string[] {
    const points: string[] = [];
    let open = false;
    for (const raw of String(notes ?? '').split('\n')) {
      const line = raw.trim();
      const bullet = /^[-*]\s+(.*)$/.exec(line);
      if (!line || line.startsWith('#')) open = false;
      else if (bullet || !open) { points.push(bullet ? bullet[1] : line); open = true; }
      else points[points.length - 1] += ` ${line}`;
    }
    return points;
  }
}
