/** Chuẩn hoá biển số: chữ hoa, bỏ dấu cách/chấm/gạch, Đ -> D. Trả null nếu còn ký tự lạ hoặc độ dài vô lý. */
export function normalizePlate(input: string): string | null {
  const plate = input
    .toUpperCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/Đ/g, "D")
    .replace(/[\s.\-–—_·]/g, "");
  return /^[A-Z0-9]{4,12}$/.test(plate) ? plate : null;
}
