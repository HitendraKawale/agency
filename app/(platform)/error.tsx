"use client";

import { LoadError } from "@/components/platform/load-error";

export default function PlatformError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <LoadError error={error} retry={retry} />;
}
