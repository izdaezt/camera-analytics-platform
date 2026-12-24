import { ModelsBoard } from "@/components/models-board";
import { PageHeader } from "@/components/page";
import { requirePermission } from "@/lib/auth";
import { listModels } from "@/lib/queries";

export default async function ModelsPage() {
  await requirePermission("models.manage");
  const models = await listModels();
  return (
    <>
      <PageHeader title="Model" description="Model AI cho từng tác vụ: tải về, chọn model đang dùng, tải lên" />
      <ModelsBoard initial={models} />
    </>
  );
}
