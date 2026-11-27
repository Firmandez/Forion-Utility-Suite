import { CheckCircle2, ClipboardCopy, FileOutput, TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/Button";
import { truncateMiddle } from "@/lib/utils";
import type { PdfOperationResult } from "./pdf-tools.types";
import { getBaseName } from "./pdf-tools.utils";

interface PdfResultFileListProps {
  result?: PdfOperationResult;
  onCopyPath: (path: string, label: string) => void;
}

export function PdfResultFileList({ result, onCopyPath }: PdfResultFileListProps) {
  if (!result) {
    return (
      <EmptyState
        icon={FileOutput}
        title="No PDF operation results yet"
        description="Run a PDF operation to see output files here."
      />
    );
  }

  if (result.operation === "merge" || result.operation === "image-to-pdf") {
    const outputPath = result.data.outputPath;

    return (
      <ResultPathCard
        title={getBaseName(outputPath)}
        description={outputPath}
        status="success"
        onCopy={() => onCopyPath(outputPath, "output path")}
      />
    );
  }

  if (result.operation === "split") {
    return (
      <div className="space-y-3">
        {result.data.generatedFiles.map((path) => (
          <ResultPathCard
            key={path}
            title={getBaseName(path)}
            description={path}
            status="success"
            onCopy={() => onCopyPath(path, "result file path")}
          />
        ))}
      </div>
    );
  }

  if (result.data.generatedFiles.length === 0) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="No image results yet"
        description={result.data.note ?? "The operation has not generated images yet. Check the selected output folder."}
      />
    );
  }

  return (
    <div className="space-y-3">
      {result.data.generatedFiles.map((path) => (
        <ResultPathCard
          key={path}
          title={getBaseName(path)}
          description={path}
          status="success"
          onCopy={() => onCopyPath(path, "result image path")}
        />
      ))}
    </div>
  );
}

function ResultPathCard({
  title,
  description,
  status,
  onCopy,
}: {
  title: string;
  description: string;
  status: "success" | "warning";
  onCopy: () => void;
}) {
  const isSuccess = status === "success";

  return (
    <div className="rounded-lg border bg-(--surface-2) p-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-sm font-semibold text-(--text-primary)">
              {truncateMiddle(title, 28, 18)}
            </div>
            <span
              style={
                isSuccess
                  ? {
                      backgroundColor: "var(--status-ok-bg)",
                      borderColor: "var(--status-ok-border)",
                      color: "var(--status-ok-text)",
                    }
                  : {
                      backgroundColor: "var(--status-warn-bg)",
                      borderColor: "var(--status-warn-border)",
                      color: "var(--status-warn-text)",
                    }
              }
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
            >
              {isSuccess ? <CheckCircle2 className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
              {isSuccess ? "Ready" : "Review"}
            </span>
          </div>

          <div className="mt-2">
            <div className="text-[11px] font-medium text-(--text-muted)">Path</div>
            <div className="mt-1 break-all font-mono text-[12px] leading-5 text-(--text-primary)">{description}</div>
          </div>
        </div>

        <div className="shrink-0">
          <Button variant="outline" leadingIcon={ClipboardCopy} onClick={onCopy}>
            Copy path
          </Button>
        </div>
      </div>
    </div>
  );
}
