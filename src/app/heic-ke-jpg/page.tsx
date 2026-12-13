import type { Metadata } from "next";
import { ToolPageShell } from "@/components/shared/tool-page-shell";
import { HeicToJpgTool } from "@/components/tools/heic-to-jpg-tool";
import { buildToolMetadata } from "@/lib/seo";

export const metadata: Metadata = buildToolMetadata("heic-ke-jpg");

export default function HeicKeJpgPage() {
  return (
    <ToolPageShell toolSlug="heic-ke-jpg">
      <HeicToJpgTool />
    </ToolPageShell>
  );
}
