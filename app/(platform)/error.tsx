"use client";

import { LoadError } from "@/components/platform/load-error";

export default function PlatformError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return <LoadError error={error} retry={unstable_retry} />;
}
