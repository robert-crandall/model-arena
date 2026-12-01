import { For, Show } from "solid-js";
import { useAuth } from "../lib/auth";
import { confirmDiscardInMemoryOutbox, useOffline } from "../lib/offline/store";

export function OfflineStatusBar() {
  const auth = useAuth();
  const offline = useOffline();

  const attentionItems = () =>
    offline.items().filter((i) => i.status === "conflict" || i.status === "failed");

  const needsReauth = () =>
    auth.cfAccessExpired() || offline.authPaused() === "cf_access";

  const visible = () =>
    needsReauth() ||
    !offline.online() ||
    offline.attentionCount() > 0 ||
    offline.pendingCount() > 0 ||
    offline.showSyncing() ||
    offline.degradedStorage() ||
    offline.swUpdateReady();

  const summaryText = () => {
    const pending = offline.pendingCount();
    const attention = offline.attentionCount();
    const degraded = offline.degradedStorage();
    if (needsReauth()) {
      return pending > 0
        ? `Session expired - sign in again to sync ${pending} ${degraded ? "unsaved in-memory" : "saved"} ${pending === 1 ? "change" : "changes"}.`
        : "Session expired - sign in again to reconnect.";
    }
    if (attention > 0) {
      return `${attention} ${attention === 1 ? "change needs" : "changes need"} attention.`;
    }
    if (!offline.online()) {
      if (pending > 0) {
        return degraded
          ? `Offline - ${pending} ${pending === 1 ? "change" : "changes"} held in temporary memory (keep this tab open).`
          : `Offline - ${pending} ${pending === 1 ? "change" : "changes"} saved on this device.`;
      }
      return "Offline - viewing cached data.";
    }
    if (offline.showSyncing()) {
      return pending > 0
        ? `Syncing ${pending} ${pending === 1 ? "change" : "changes"}...`
        : "Syncing...";
    }
    if (pending > 0) {
      return `${pending} ${pending === 1 ? "change" : "changes"} waiting to sync.`;
    }
    if (offline.swUpdateReady()) {
      return "A newer version of the app is ready.";
    }
    return "Offline storage is unavailable - changes stay in memory only while this tab is open.";
  };

  const alertTone = () => {
    if (needsReauth() || offline.attentionCount() > 0 || offline.degradedStorage()) {
      return "alert-warning";
    }
    return "alert-info";
  };

  return (
    <Show when={visible()}>
      <section aria-label="Sync status" class="offline-status-section">
        <div class={["alert-bar", alertTone()]}>
          <span role="status" aria-live="polite" aria-atomic="true">
            {summaryText()}
            <Show
              when={
                offline.degradedStorage() &&
                (needsReauth() || offline.attentionCount() > 0 || offline.pendingCount() > 0)
              }
            >
              {" "}
              (Temporary memory only - closing this tab will lose unsynced changes.)
            </Show>
          </span>

          <div class="alert-actions">
            <Show when={needsReauth()}>
              <a
                href="/api/auth/reauth"
                class="btn btn-primary btn-sm"
                onClick={(e) => {
                  if (!confirmDiscardInMemoryOutbox("Signing in again")) {
                    e.preventDefault();
                  }
                }}
              >
                Sign in again
              </a>
            </Show>

            <Show
              when={
                !needsReauth() &&
                offline.online() &&
                offline.pendingCount() > 0 &&
                !offline.syncing()
              }
            >
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                onClick={() => void offline.flush()}
              >
                Sync now
              </button>
            </Show>

            <Show when={offline.swUpdateReady()}>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                onClick={() => offline.applySwUpdate()}
              >
                Reload
              </button>
            </Show>
          </div>
        </div>

        <Show when={attentionItems().length > 0}>
          <details class="offline-attention-disclosure">
            <summary>
              Review {attentionItems().length}{" "}
              {attentionItems().length === 1 ? "unsynced change" : "unsynced changes"}
            </summary>
            <div class="offline-attention-list">
              <For each={attentionItems()}>
                {(item) => (
                  <div class="offline-attention-item">
                    <div class="offline-attention-meta">
                      <span class="offline-attention-label">{item.label}</span>
                      <span class="offline-attention-error">
                        {item.status === "conflict" ? "Conflict: " : ""}
                        {item.error ?? "Could not sync this change."}
                      </span>
                    </div>
                    <div class="alert-actions">
                      <Show when={!item.indeterminate}>
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm"
                          onClick={() => void offline.retryItem(item.id)}
                        >
                          Retry
                        </button>
                      </Show>
                      <button
                        type="button"
                        class="btn btn-danger btn-sm"
                        onClick={() => void offline.discardItem(item.id)}
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </details>
        </Show>
      </section>
    </Show>
  );
}
