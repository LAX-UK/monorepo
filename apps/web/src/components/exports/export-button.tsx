"use client";

import { useViewerCapabilities } from "@/lib/auth/capabilities";
import { ExportApiError, previewExport } from "@/lib/exports/export-api";
import { type ExportEntityType, canExport } from "@auction/exports";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@auction/ui/components/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@auction/ui/components/tooltip";
import { Button } from "@auction/ui/lax/button";
import { ChevronDown, Download, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ExportConfirmSheet } from "./export-confirm-sheet";
import { useExportJobs } from "./export-jobs-provider";

type Props = {
  entityType: ExportEntityType;
  filters?: Record<string, unknown>;
  label?: string;
  className?: string;
  variant?: "secondary" | "primary";
  disabled?: boolean;
  disabledReason?: string;
  forceAsync?: boolean;
};

export function ExportButton({
  entityType,
  filters = {},
  label = "Export",
  className,
  variant = "secondary",
  disabled = false,
  disabledReason,
  forceAsync,
}: Props) {
  const { role, staffRoles } = useViewerCapabilities();
  const { startExport } = useExportJobs();
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [estimatedRows, setEstimatedRows] = useState<number | undefined>();
  const [syncMaxRows, setSyncMaxRows] = useState<number | undefined>();
  const [estimateNeedsSignIn, setEstimateNeedsSignIn] = useState(false);

  useEffect(() => {
    if (!confirmOpen) {
      setEstimatedRows(undefined);
      setSyncMaxRows(undefined);
      setEstimateNeedsSignIn(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    void previewExport({ entityType, filters })
      .then((data) => {
        if (cancelled) return;
        setEstimatedRows(data.estimatedRows);
        setSyncMaxRows(data.syncMaxRows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEstimatedRows(undefined);
        setSyncMaxRows(undefined);
        setEstimateNeedsSignIn(err instanceof ExportApiError && err.code === "step_up_required");
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [confirmOpen, entityType, filters]);

  const onExportCsv = async () => {
    setLoading(true);
    try {
      await startExport({
        entityType,
        format: "csv",
        filters,
        ...(forceAsync ? { forceAsync: true } : {}),
      });
      setConfirmOpen(false);
    } catch {
      /* toast handled in provider */
    } finally {
      setLoading(false);
    }
  };

  const trigger = (
    <Button
      type="button"
      variant={variant}
      size="md"
      className={className}
      disabled={disabled || loading}
      aria-busy={loading}
      aria-haspopup="menu"
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Download className="size-4" aria-hidden />
      )}
      {loading ? "Preparing…" : label}
      <ChevronDown className="size-3.5 opacity-70" aria-hidden />
    </Button>
  );

  const runsInBackground =
    forceAsync === true ||
    (estimatedRows != null && syncMaxRows != null && estimatedRows > syncMaxRows);

  // Same rule the export itself checks, so the button never leads to a refusal.
  if (!canExport(role, staffRoles, entityType, filters)) return null;

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          {disabled && disabledReason ? (
            <TooltipProvider delayDuration={400}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">{trigger}</span>
                </TooltipTrigger>
                <TooltipContent>{disabledReason}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            trigger
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={disabled}
            onSelect={(e) => {
              e.preventDefault();
              if (disabled) return;
              setConfirmOpen(true);
            }}
          >
            CSV (.csv)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ExportConfirmSheet
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        entityType={entityType}
        filters={filters}
        {...(estimatedRows !== undefined ? { estimatedRows } : {})}
        {...(syncMaxRows !== undefined ? { syncMaxRows } : {})}
        {...(forceAsync !== undefined
          ? { forceAsync }
          : runsInBackground
            ? { forceAsync: true }
            : {})}
        previewLoading={previewLoading}
        estimateNeedsSignIn={estimateNeedsSignIn}
        onConfirm={() => void onExportCsv()}
        loading={loading}
      />
    </>
  );
}
