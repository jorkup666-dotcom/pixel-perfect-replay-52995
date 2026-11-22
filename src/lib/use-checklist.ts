import { useEffect, useState } from "react";
import { EMPTY_CHECKLIST, parseChecklistState, type ChecklistState } from "./strategies";

const KEY = "tradekit-strategy-checklist";
const EVENT = "tradekit-checklist-change";

export function readChecklist(): ChecklistState {
  try { return parseChecklistState(JSON.parse(localStorage.getItem(KEY) ?? "null")); }
  catch { return EMPTY_CHECKLIST; }
}

export function useChecklist() {
  const [state, setState] = useState<ChecklistState>(EMPTY_CHECKLIST);
  useEffect(() => {
    const sync = () => setState(readChecklist());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const update = (next: ChecklistState) => {
    setState(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Keep usable in memory when storage is unavailable. */ }
    window.dispatchEvent(new Event(EVENT));
  };
  return { state, update };
}