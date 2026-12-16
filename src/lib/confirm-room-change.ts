import { useRegister } from "./store/use-register";
import type { Person } from "./store/types";

export function confirmRoomChange(person: Person, room: string) {
  const previous = person.room?.trim() || "";
  if (previous === room.trim()) return true;
  const count = useRegister.getState().assets.filter(asset => asset.holderId === person.id).length;
  return window.confirm(
    `Change ${person.name}’s room from ${previous || "Room not set"} to ${room.trim() || "Room not set"}? This updates ${count} assigned ${count === 1 ? "asset" : "assets"}.`
  );
}
