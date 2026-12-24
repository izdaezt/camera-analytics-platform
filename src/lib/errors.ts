// Lỗi nghiệp vụ: message hiện thẳng cho người dùng. Lỗi khác chỉ ghi log.
export class UserError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "UserError";
  }
}

export const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

export function errorMessage(error: unknown): { message: string; status: number } {
  if (error instanceof UserError) return { message: error.message, status: error.status };
  console.error(error);
  return { message: "Có lỗi xảy ra, thử lại sau", status: 500 };
}
