import type { Metadata } from "next";
import { ToolPageShell } from "@/components/shared/tool-page-shell";
import { ResizePhotoTool } from "@/components/tools/resize-photo-tool";
import { buildToolMetadata } from "@/lib/seo";

export const metadata: Metadata = buildToolMetadata("ubah-ukuran-foto");

export default function UbahUkuranFotoPage() {
  return (
    <ToolPageShell toolSlug="ubah-ukuran-foto">
      <ResizePhotoTool />
    </ToolPageShell>
  );
}
