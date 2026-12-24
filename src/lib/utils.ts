export { cn } from "cn"

/** `contains` của Prisma không thoát ký tự đại diện của LIKE: thoát để %, _ được so nguyên văn. */
export const likeEscape = (value: string) => value.replace(/[\\%_]/g, "\\$&");
