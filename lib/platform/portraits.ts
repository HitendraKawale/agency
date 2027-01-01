// The crew's portraits, the ones on the People page, by crew id. `face` is where the face is in each, for a small circle.
const faces: Record<string, string> = { aryan: "60% 66%", mayank: "56% 46%", hitendra: "50% 42%", janvi: "50% 56%" };
/** Someone's portrait, or nothing for a crew member who hasn't one: their initials stand in. */
export const portraitOf = (id: string): { photo?: string; face?: string } => (faces[id] ? { photo: `/people/crew/${id}.webp`, face: faces[id] } : {});
