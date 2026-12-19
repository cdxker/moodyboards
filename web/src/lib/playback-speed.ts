import { create } from "zustand";
import { prefs } from "@/lib/store";

export const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const savedSpeed = prefs.get<number>("videoSpeed", 1);
export const useSpeed = create<number>(() => (rates.includes(savedSpeed) ? savedSpeed : 1));

export function setSpeed(rate: number) {
  if (!rates.includes(rate)) return;
  prefs.set("videoSpeed", rate);
  useSpeed.setState(rate);
}
