export function activeAssignment(a: any) {
  return !a.ended_at || new Date(a.ended_at) > new Date();
}
