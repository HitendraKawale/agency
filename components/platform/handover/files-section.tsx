"use client";

import { useRef, useTransition } from "react";
import { saveFileAction } from "@/app/(platform)/admin/clients/[id]/handover";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { toast } from "@/components/platform/toast";
import { filesByPhase, hostOf, type FileLink } from "@/lib/handover/handover";
import type { FileChange } from "@/lib/handover/write";
import { notSaved } from "@/lib/server/saved";
import "./handover.css";

/** What we delivered, under its phases, on the Work tab. The client has the same list in /c from the first one on. */
export function FilesSection({ projectId, about, files, phases, onEdit, onSaved }: { projectId: string; about: string; files: FileLink[]; phases: { id: string; name: string }[]; /** null adds one */ onEdit: (file: FileLink | null) => void; onSaved: (said: string, done: FileChange) => void }) {
  const may = useMay("clients");
  const [removing, start] = useTransition();
  const running = useRef(false);
  const remove = (file: FileLink) => {
    if (running.current) return;
    running.current = true;
    start(async () => {
      const result = await saveFileAction({ projectId, of: file.id, fields: null }).catch(() => notSaved());
      running.current = false;
      if (result.ok) onSaved(`${file.label} taken off`, result);
      else toast(result.message, { about });
    });
  };
  return (
    <section className="pf-client-section pf-ho-files" aria-label="Files" id="files">
      <div className="pf-ho-head">
        <h3 className="pf-h">Files {files.length > 0 && <span>{files.length}</span>}</h3>
        {may && <Button onClick={() => onEdit(null)}>Add file</Button>}
      </div>
      {files.length === 0 && <p className="pf-none">None yet.</p>}
      {filesByPhase(files, phases).map((group) => (
        <div key={group.id} className="pf-ho-group">
          {phases.length > 0 && <h4>{group.name}</h4>}
          <ul>
            {group.files.map((f) => (
              <li key={f.id}>
                <a href={f.url} target="_blank" rel="noreferrer">
                  {f.label}
                </a>
                <span>{hostOf(f.url)}</span>
                {may && (
                  <span className="pf-ho-do">
                    <Button tone="ghost" onClick={() => onEdit(f)} aria-label={`Change ${f.label}`}>
                      Change
                    </Button>
                    <Button tone="ghost" disabled={removing} onClick={() => remove(f)} aria-label={`Take off ${f.label}`}>
                      Take off
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
