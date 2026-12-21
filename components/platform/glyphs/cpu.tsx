// Vendored from Bakai Tolondu uulu's animated icons (bakai.me/lab, "Animated icons", Jul 2026),
// copied as published from the "code" button on 21 Dec 2026. Edit upstream, not here.

/* CPU — Phosphor "cpu" (fill). 256 viewBox.

   The source is one compound path (pins traced into the body outline), so it
   is rebuilt: body (40,40-216,216 r16) with the die window (88,88-168,168 r8)
   as an opposite-winding subpath, the core block (104,104-152,152) as its own
   path, and 8 pin capsules — 16 wide, r8 round caps, coordinates verbatim
   from the source — each overlapped 4u INTO the body edge so there are no
   butted seams. Union == source ink (x16-240 both axes).

   The gesture: the chip computes. The core blinks twice (contract-release,
   like a heartbeat under load) while the pins fire outward 5u one at a time
   in a clockwise ripple around the package — signals leaving the chip. Pin
   pulses are 220ms each, staggered 70ms (the pulse-family stagger), so the
   ripple laps the chip in ~700ms while the core finishes its second beat. */

const CP_BODY =
    "M56,40H200a16,16,0,0,1,16,16V200a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V56A16,16,0,0,1,56,40ZM168,96a8,8,0,0,0-8-8H96a8,8,0,0,0-8,8v64a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8Z";
const CP_CORE = "M104,104h48v48H104Z";
const CP_PINS: { cls: string; d: string }[] = [
    { cls: "cp-t1", d: "M96,44V24A8,8,0,0,1,112,24V44Z" },
    { cls: "cp-t2", d: "M144,44V24A8,8,0,0,1,160,24V44Z" },
    { cls: "cp-r1", d: "M212,96H232A8,8,0,0,1,232,112H212Z" },
    { cls: "cp-r2", d: "M212,144H232A8,8,0,0,1,232,160H212Z" },
    { cls: "cp-b2", d: "M144,212H160V232A8,8,0,0,1,144,232Z" },
    { cls: "cp-b1", d: "M96,212H112V232A8,8,0,0,1,96,232Z" },
    { cls: "cp-l2", d: "M44,160H24A8,8,0,0,1,24,144H44Z" },
    { cls: "cp-l1", d: "M44,112H24A8,8,0,0,1,24,96H44Z" },
];

export function CpuLive({ size = 16, className }: { size?: number; className?: string }) {
    return (
        <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className}>
            {CP_PINS.map(({ cls, d }) => (
                <path key={cls} className={cls} d={d} />
            ))}
            <path d={CP_BODY} />
            <path className="cp-core" d={CP_CORE} />
        </svg>
    );
}

export const CPU_CSS = `
.cp-core { transform-box: view-box; transform-origin: 128px 128px; }

/* pins STRETCH from their base (the body edge), never detach — each pin's
   origin is its inner end, so the 1.22 axis-scale extends the capsule ~6u
   outward and back with no gap ever opening against the body */
.cp-t1 { transform-box: view-box; transform-origin: 104px 44px; }
.cp-t2 { transform-box: view-box; transform-origin: 152px 44px; }
.cp-b1 { transform-box: view-box; transform-origin: 104px 212px; }
.cp-b2 { transform-box: view-box; transform-origin: 152px 212px; }
.cp-l1 { transform-box: view-box; transform-origin: 44px 104px; }
.cp-l2 { transform-box: view-box; transform-origin: 44px 152px; }
.cp-r1 { transform-box: view-box; transform-origin: 212px 104px; }
.cp-r2 { transform-box: view-box; transform-origin: 212px 152px; }

@keyframes lg-cpu-core {
  0%   { transform: scale(1); }
  10%  { transform: scale(1); animation-timing-function: cubic-bezier(0.45,0,0.55,1); }
  22%  { transform: scale(0.7); animation-timing-function: cubic-bezier(0.25,0.9,0.3,1); }
  34%  { transform: scale(1); animation-timing-function: cubic-bezier(0.45,0,0.55,1); }
  46%  { transform: scale(0.78); animation-timing-function: cubic-bezier(0.25,0.9,0.3,1); }
  58%  { transform: scale(1); }
  100% { transform: scale(1); }
}
@keyframes lg-cpu-pin-v {
  0%   { transform: scaleY(1); animation-timing-function: cubic-bezier(0.3,0.9,0.4,1); }
  50%  { transform: scaleY(1.22); animation-timing-function: cubic-bezier(0.33,1,0.68,1); }
  100% { transform: scaleY(1); }
}
@keyframes lg-cpu-pin-h {
  0%   { transform: scaleX(1); animation-timing-function: cubic-bezier(0.3,0.9,0.4,1); }
  50%  { transform: scaleX(1.22); animation-timing-function: cubic-bezier(0.33,1,0.68,1); }
  100% { transform: scaleX(1); }
}
`;
