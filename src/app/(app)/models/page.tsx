import { getT } from "@/i18n/server";
import { views } from "@/i18n/messages/views";
import { MAX_MODEL_BYTES } from "@/lib/model-upload";
import { ModelsBoard } from "@/components/models-board";
import { PageHeader } from "@/components/page";
import { requirePermission } from "@/lib/auth";
import { listModels } from "@/lib/queries";

export default async function ModelsPage() {
  await requirePermission("models.manage");
  const models = await listModels();
  const t = await getT(views);
  // Vercel chặn thân request quá 4,5 MB.
  const maxUploadBytes = process.env.VERCEL ? 4 * 1024 * 1024 : MAX_MODEL_BYTES;
  return (
    <>
      <PageHeader title={t("models.title")} description={t("models.description")} />
      <ModelsBoard initial={models} maxUploadBytes={maxUploadBytes} />
    </>
  );
}
