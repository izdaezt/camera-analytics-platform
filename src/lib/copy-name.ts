/** Tên bản sao: cắt bớt tên gốc để hậu tố không bị mất và tên không vượt `max` ký tự. */
export function copyName(name: string, format: (name: string) => string, max = 100) {
  const room = max - format("").length;
  // Không để lại nửa ký tự (cặp surrogate) ở chỗ cắt.
  return format(name.length > room ? name.slice(0, room).replace(/[\uD800-\uDBFF]$/, "").trimEnd() : name);
}
