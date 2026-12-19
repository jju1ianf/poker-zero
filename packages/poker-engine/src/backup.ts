// Both storage backends must validate the same envelope before replacing progress.
export function backupData(raw: unknown): Record<string, unknown> {
  const object = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  if (!object(raw) || raw.app !== 'poker-zero') throw new Error('Invalid Poker Zero backup file.');
  if (raw.schemaVersion !== 1 && raw.schemaVersion !== 2) throw new Error('Unsupported schemaVersion.');
  const d = raw.data;
  if (
    !object(d) ||
    !object(d.settings) ||
    !object(d.resumeState) ||
    typeof d.resumeState.routeKey !== 'string'
  ) {
    throw new Error('Missing settings or resume data.');
  }
  for (const [key, id] of Object.entries({
    lessonProgress: 'lessonId',
    hands: 'handId',
    activeTables: 'tableId',
    skillAttempts: '',
    decisionSessions: 'sessionId',
    decisionAttempts: 'attemptId',
  })) {
    const rows = d[key];
    if (raw.schemaVersion === 1 && key.startsWith('decision') && rows === undefined) continue;
    if (!Array.isArray(rows)) throw new Error(`Missing collection ${key}.`);
    const ids = new Set<string>();
    for (const row of rows) {
      if (!object(row)) throw new Error(`Invalid entry in ${key}.`);
      if (id) {
        const value = row[id];
        if (typeof value !== 'string' || !value || value in Object.prototype || ids.has(value)) {
          throw new Error(`Invalid or repeated ${id}.`);
        }
        ids.add(value);
      }
      if (key === 'hands' || key === 'activeTables') {
        const r = row.record;
        if (
          !object(r) ||
          !Array.isArray(r.initialPlayers) ||
          !Array.isArray(r.actions) ||
          (key === 'activeTables' && (!object(row.state) || !Array.isArray(row.state.players)))
        ) {
          throw new Error(`Invalid hand entry in ${key}.`);
        }
      }
    }
  }
  return d;
}
