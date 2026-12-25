/** The email as it arrives: who it is from, its subject, and the letter itself in a frame that can run nothing. `rev` draws it again. */
export function Letter({ id, rev, from, subject }: { id: number; rev: number; from: string; subject: string }) {
  return (
    <div className="pf-letter">
      <p>
        <strong>{subject || "No subject yet"}</strong>
        <span>{from} at Blank</span>
      </p>
      <iframe key={rev} src={`/admin/broadcasts/${id}/preview?rev=${rev}`} title="The email" sandbox="" />
    </div>
  );
}
