// The analysis seed script reserves this ID prefix for its fictional dataset.
export function isAnalysisSample(record: { id: string }) {
  return record.id.startsWith("analysis-");
}
