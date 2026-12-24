"use client";

import { useEffect } from "react";
import { Button } from "@/components/platform/button";
import { StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";

/** A page that failed to load, inside /admin or in place of all of it. Try again asks the server for it again. */
export function LoadError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <section className="pf-page" aria-label="This page didn't load">
      <div className="pf-notice" role="alert">
        <StateNotice
          lead={<StatusGlyph state="failed" />}
          title="This page didn't load"
          body="Everything you've saved is still there. Try again in a moment."
          action={
            <Button tone="primary" onClick={retry}>
              Try again
            </Button>
          }
          meta={error.digest ? `Error ${error.digest}` : undefined}
        />
      </div>
    </section>
  );
}
