"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState icon={TriangleAlert} title="Không tải được trang" description="Máy chủ gặp lỗi. Thử lại sau ít phút.">
      <Button onClick={reset}>Thử lại</Button>
    </EmptyState>
  );
}
