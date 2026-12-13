import type { Metadata } from "next";
import { ToolPageShell } from "@/components/shared/tool-page-shell";
import { CompressPhotoTool } from "@/components/tools/compress-photo-tool";
import { buildToolMetadata } from "@/lib/seo";

export const metadata: Metadata = buildToolMetadata("kompres-foto");

export default function KompresFotoPage() {
  return (
    <ToolPageShell toolSlug="kompres-foto">
      <CompressPhotoTool />
    </ToolPageShell>
  );
}
