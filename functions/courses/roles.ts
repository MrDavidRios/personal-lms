import { ROLES, type Role } from "@shared/model";

// Teacher first, so a person who holds both roles reads as the teacher wherever
// one role has to be picked, and unknown values never leak into the API.
export function orderedRoles(roles: Iterable<string>): Role[] {
  const held = new Set(roles);
  return ROLES.filter((role) => held.has(role));
}
