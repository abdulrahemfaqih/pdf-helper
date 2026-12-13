"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, FileStack } from "lucide-react";
import { InstallPwaButton } from "@/components/pwa/install-pwa-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PDF_TOOLS,
  PHOTO_TOOLS,
  TOOLS_CONFIG,
  type ToolCategory,
  type ToolConfig,
} from "@/lib/tools-config";
import { cn } from "@/lib/utils";

function renderDropdownTools(tools: ToolConfig[], pathname: string) {
  return tools.map((tool) => {
    const Icon = tool.icon;
    const isActive = pathname === tool.href;
    return (
      <DropdownMenuItem
        key={tool.slug}
        render={
          <Link
            href={tool.href}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm",
              isActive && "bg-accent-blue font-medium text-primary"
            )}
          />
        }
      >
        <Icon
          className={cn(
            "size-4 shrink-0",
            isActive ? "text-primary" : "text-muted-foreground"
          )}
          strokeWidth={1.75}
        />
        <span className="truncate">{tool.title}</span>
      </DropdownMenuItem>
    );
  });
}

function subscribeHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function getHashSnapshot(): string {
  return window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

export function Navbar() {
  const pathname = usePathname();
  const activeTool = TOOLS_CONFIG.find((tool) => tool.href === pathname);
  const currentHash = React.useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot
  );
  const [clickedHomeCategory, setClickedHomeCategory] =
    React.useState<ToolCategory | null>(null);

  const activeCategory: ToolCategory | null =
    activeTool?.category ??
    (pathname === "/"
      ? currentHash === "#alat-foto"
        ? "photo"
        : currentHash === "#alat-pdf"
          ? "pdf"
          : (clickedHomeCategory ?? "pdf")
      : null);

  return (
    <header className="sticky top-0 z-40 h-14 w-full border-b border-border bg-background">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-foreground transition-colors hover:text-primary"
          >
            <span className="flex size-7 items-center justify-center rounded-md border border-border bg-muted text-foreground">
              <FileStack className="size-4" strokeWidth={1.75} />
            </span>
            <span className="text-base font-semibold tracking-tight">
              PDFAlat
            </span>
          </Link>

          {activeTool ? (
            <div className="hidden min-w-0 items-center gap-2.5 text-sm sm:flex">
              <span className="text-border select-none">/</span>
              <span className="truncate font-medium text-foreground">
                {activeTool.title}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <nav
            aria-label="Navigasi kategori alat"
            className="inline-flex h-8 items-center rounded-lg border border-border bg-muted p-0.5 text-xs"
          >
            <Link
              href="/#alat-pdf"
              onClick={() => {
                if (pathname === "/") setClickedHomeCategory("pdf");
              }}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                activeCategory === "pdf"
                  ? "bg-background text-primary shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              PDF
            </Link>
            <Link
              href="/#alat-foto"
              onClick={() => {
                if (pathname === "/") setClickedHomeCategory("photo");
              }}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                activeCategory === "photo"
                  ? "bg-background text-primary shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Foto
            </Link>
          </nav>

          <InstallPwaButton />

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="sm" className="gap-1.5" />
              }
            >
              <span className="hidden xs:inline sm:inline">Semua Alat</span>
              <span className="sm:hidden">Alat</span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-h-[75vh] w-64 p-1.5"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Alat PDF ({PDF_TOOLS.length})
                </DropdownMenuLabel>
                {renderDropdownTools(PDF_TOOLS, pathname)}
              </DropdownMenuGroup>

              <DropdownMenuSeparator className="my-1.5" />

              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Alat Foto ({PHOTO_TOOLS.length})
                </DropdownMenuLabel>
                {renderDropdownTools(PHOTO_TOOLS, pathname)}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
