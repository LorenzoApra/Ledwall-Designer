/** Remove references without changing cable order or the remaining metadata. */
export function withoutCabinets<T extends { cabinetIds: string[] }>(
  items: T[], removedIds: ReadonlySet<string>,
): T[] {
  return items.map((item) => ({ ...item, cabinetIds: item.cabinetIds.filter((id) => !removedIds.has(id)) }))
    .filter((item) => item.cabinetIds.length > 0);
}
