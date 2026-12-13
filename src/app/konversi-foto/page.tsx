import type { Metadata } from "next";
import { ToolPageShell } from "@/components/shared/tool-page-shell";
import { ConvertPhotoTool } from "@/components/tools/convert-photo-tool";
import { buildToolMetadata } from "@/lib/seo";

export const metadata: Metadata = buildToolMetadata("konversi-foto");

export default function KonversiFotoPage() {
  return (
    <ToolPageShell toolSlug="konversi-foto">
      <ConvertPhotoTool />
    </ToolPageShell>
  );
}
