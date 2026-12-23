// Team accounts eligible to be a client's coach, not athlete or assistant accounts.
export const coachAssignmentRoles = ["OWNER", "ADMIN", "TRAINER"] as const;

export function canManageCoachAssignment(role: string) {
  return role === "OWNER" || role === "ADMIN";
}
