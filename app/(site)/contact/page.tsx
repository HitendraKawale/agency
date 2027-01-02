import type { Metadata } from "next";
import { RequestForm } from "@/components/contact/request-form";
import { contact } from "@/content/contact";
import { sitePeople } from "@/lib/server/site-people";

export const metadata: Metadata = {
  title: "Request a project · Blank Interfaces",
  description: "Tell us who you are and what you'd like built. We write back by the evening of the next working day.",
};

// Only the form: no nav and no footer, so nothing on the page competes with it. The page padding is
// the same on top as on the sides, so the title sits in the corner.
export default async function ContactPage() {
  const people = await sitePeople();
  // someone who left and joined again has a number after their id: "mayank-2"
  const faces = contact.close.team.flatMap((id) => people.find((p) => p.id.replace(/-\d+$/, "") === id)?.picture.src ?? []);
  return (
    <div className="page pt-[22px] max-[760px]:pt-4">
      <RequestForm faces={faces} />
    </div>
  );
}
