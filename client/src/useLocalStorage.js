import { useEffect, useState } from "react";

// Health profile and preferences stay in this browser only; they are sent with
// each request but never stored on the server.
export function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const saved = JSON.parse(raw);
      // Merge so new settings added in later versions get their defaults.
      return initial && typeof initial === "object" && !Array.isArray(initial) ? { ...initial, ...saved } : saved;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  }, [key, value]);
  return [value, setValue];
}
