import { cn } from "@/lib/utils";

// A stable hue per name, so the same person keeps the same colour on every screen.
const HUES = [212, 168, 262, 24, 340, 190, 128, 292, 44, 0];

export function initials(name: string) {
  const words = name.replace(/[^\p{L}\s.]/gu, " ").split(/[\s.]+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : words[0][1] || "";
  return (first + last).toUpperCase();
}

export function PersonAvatar({ name, muted = false, className }: { name: string; muted?: boolean; className?: string }) {
  let sum = 0;
  for (const ch of name) sum = (sum * 31 + ch.codePointAt(0)!) >>> 0;
  const hue = HUES[sum % HUES.length];
  return (
    <span
      aria-hidden="true"
      className={cn("person-avatar", className)}
      style={muted ? undefined : { background: `hsl(${hue} 70% 94%)`, color: `hsl(${hue} 55% 32%)` }}
    >
      {initials(name)}
    </span>
  );
}
