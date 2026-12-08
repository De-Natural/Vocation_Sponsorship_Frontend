"use client";

import { useRef, useState } from "react";
import { SectionHeader } from "@/components/dashboard/widgets";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { FileIcon, UploadIcon } from "@/components/ui/icons";
import { studentApi } from "@/lib/student-api";
import { apiErrorMessage, useApi } from "@/lib/use-api";
import { formatDate } from "@/lib/format";

const LABELS = ["Admission Letter", "Formation ID", "Letter from Superior", "Other Document"];

/** The student's private verification documents, seen only by the admin team. */
export function DocumentsCard({ onUploaded }: { onUploaded?: () => void }) {
  const { data, error, reload } = useApi(() => studentApi.documents());
  const [label, setLabel] = useState(LABELS[0]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  async function upload(file: File) {
    if (file.size > 20 * 1024 * 1024) return toast("The file must be 20MB or smaller.", "warning");
    setBusy(true);
    try {
      await studentApi.addDocument(label, file);
      toast("Document sent to the admin team.", "success");
      await reload();
      onUploaded?.();
    } catch (err) {
      toast(apiErrorMessage(err, "Couldn't upload the document."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="p-6">
        <SectionHeader title="My Documents" />
        <p className="mb-3 text-caption text-muted">Private: only the admin team can open them.</p>
        {error ? (
          <p className="text-caption text-alert">{error}</p>
        ) : data?.length === 0 ? (
          <p className="text-caption text-muted">None uploaded yet.</p>
        ) : (
          <ul className="space-y-2">
            {data?.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-caption text-navy">
                <FileIcon size={14} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">{d.label}</span>
                <span className="text-label text-muted">{formatDate(d.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 space-y-3">
          <Select
            label="Add a document"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            options={LABELS.map((l) => ({ value: l, label: l }))}
          />
          <input
            ref={input}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            aria-label="Choose a document"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button variant="secondary" size="sm" fullWidth loading={busy} disabled={busy} onClick={() => input.current?.click()}>
            <UploadIcon size={15} /> Choose PDF or image
          </Button>
        </div>
      </div>
    </Card>
  );
}
