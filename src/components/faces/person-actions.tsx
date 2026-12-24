"use client";

import { useRouter } from "next/navigation";
import { deleteFace, deletePerson } from "@/app/actions/people";
import { ConfirmButton } from "@/components/forms";

export function DeletePersonButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      run={() => deletePerson(id)}
      label="Xoá người này"
      title={`Xoá ${name}?`}
      description="Ảnh và dữ liệu khuôn mặt bị xoá hẳn, không khôi phục được."
      onDone={() => router.push("/people")}
    />
  );
}

export function DeleteFaceButton({ id, index }: { id: string; index: number }) {
  const router = useRouter();
  return (
    <ConfirmButton
      iconOnly
      run={() => deleteFace(id)}
      label={`Xoá ảnh mẫu ${index}`}
      title="Xoá ảnh mẫu này?"
      description="Ảnh và vector khuôn mặt của mẫu bị xoá hẳn."
      onDone={() => router.refresh()}
    />
  );
}
