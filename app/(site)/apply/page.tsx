import type { Metadata } from "next";
import { ApplyForm } from "@/components/apply/apply-form";

export const metadata: Metadata = {
  title: "Join the Crew · Blank Interfaces",
  description: "Tell us who you are, what you do and where we can see it.",
};

// Only the form, as /contact is. Nothing on the site links here yet.
export default function ApplyPage() {
  return (
    <div className="page pt-[22px] max-[760px]:pt-4">
      <ApplyForm />
    </div>
  );
}
