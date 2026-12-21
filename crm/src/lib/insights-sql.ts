export const INSIGHT_SQL_PRESETS = {
  events: 'SELECT "type", COUNT(*) AS count\nFROM "ProgramAssignmentEvent"\nGROUP BY "type"\nORDER BY count DESC',
  assignments: 'SELECT "status", COUNT(*) AS count\nFROM "ProgramAssignment"\nGROUP BY "status"\nORDER BY count DESC',
} as const;

export type InsightQuery = {
  dimension: "type" | "status";
  filter?: string;
  order: "ASC" | "DESC";
  limit: number;
};

export function canRunInsightSql(role: string): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "TRAINER";
}

// Parse supported report syntax into data. The route never executes the submitted text.
export function parseInsightSql(input: string): InsightQuery | null {
  if (input.length > 1200) return null;
  const match = /^\s*select\s+"?(type|status)"?\s*,\s*count\s*\(\s*\*\s*\)\s+as\s+count\s+from\s+"?(ProgramAssignmentEvent|ProgramAssignment)"?(?:\s+where\s+"?(type|status)"?\s*=\s*'([a-z][a-z0-9_]{0,63})')?\s+group\s+by\s+"?(type|status)"?(?:\s+order\s+by\s+count\s+(asc|desc))?(?:\s+limit\s+([0-9]{1,3}))?\s*;?\s*$/i.exec(input);
  if (!match || input.replace(/"[A-Za-z]+"/g, "").includes('"')) return null;
  const [, rawDimension, rawRelation, filterDimension, filter, group, order, rawLimit] = match;
  const dimension = rawDimension.toLowerCase() as InsightQuery["dimension"];
  const limit = rawLimit ? Number(rawLimit) : 500;
  if (dimension !== group.toLowerCase() || (filterDimension && filterDimension.toLowerCase() !== dimension) ||
      rawRelation.toLowerCase() !== (dimension === "type" ? "programassignmentevent" : "programassignment") ||
      limit < 1 || limit > 500) return null;
  return { dimension, filter, order: order?.toUpperCase() === "ASC" ? "ASC" : "DESC", limit };
}
