import type { Metadata } from "next";
import { ToolPageShell } from "@/components/shared/tool-page-shell";
import { CropPhotoTool } from "@/components/tools/crop-photo-tool";
import { buildToolMetadata } from "@/lib/seo";

export const metadata: Metadata = buildToolMetadata("potong-foto");

export default function PotongFotoPage() {
  return (
    <ToolPageShell toolSlug="potong-foto">
      <CropPhotoTool />
    </ToolPageShell>
  );
}
