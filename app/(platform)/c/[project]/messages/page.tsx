import { redirect } from "next/navigation";

// Where the links in emails we have already sent point. What was written is on Activity now.
export default async function Messages({ params }: { params: Promise<{ project: string }> }) {
  redirect(`/c/${encodeURIComponent((await params).project)}/activity`);
}
