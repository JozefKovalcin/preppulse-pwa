import { useSyncExternalStore } from "react";
import { syncStore } from "../../data/syncStore";

export function SyncBadge() {
  const state = useSyncExternalStore(syncStore.subscribe, syncStore.getSnapshot);
  const labels = {
    synced: "Sync",
    "saved-local": "Lokálne",
    offline: "Offline",
    error: "Chyba syncu"
  };
  return (
    <span className={`sync-badge ${state}`} aria-label={`Stav synchronizácie: ${labels[state]}`}>
      <span className="sync-dot" aria-hidden="true" />
      <span>{labels[state]}</span>
    </span>
  );
}
