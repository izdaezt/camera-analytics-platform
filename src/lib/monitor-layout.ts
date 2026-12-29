// Bố cục lưới camera ở trang Giám sát.
export const GRID_LAYOUTS = ["auto", "2", "3"] as const;
export type GridLayout = (typeof GRID_LAYOUTS)[number];

export const parseGridLayout = (value: string | null): GridLayout => GRID_LAYOUTS.find((layout) => layout === value) ?? "auto";

// Theo bề rộng của cột chứa lưới (container query), không theo màn hình: còn thanh menu và cột bên.
// Từ 28rem mới đủ chỗ cho 2 thẻ, từ 38rem cho 3 thẻ (màn 1280px còn khoảng 40rem, kể cả thanh cuộn).
export const GRID_CLASS: Record<GridLayout, string> = {
  auto: "grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))]",
  "2": "grid-cols-1 @md:grid-cols-2",
  "3": "grid-cols-1 @md:grid-cols-2 @min-[38rem]:grid-cols-3",
};
