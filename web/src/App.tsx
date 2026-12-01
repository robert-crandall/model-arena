import { For, Show } from "solid-js";
import { AppShell } from "./components/AppShell";
import { AuthScreen } from "./components/AuthScreen";
import { AuthProvider, useAuth } from "./lib/auth";

function RootContent() {
  const auth = useAuth();
  const signedInList = () => {
    const u = auth.user();
    return u ? [u] : [];
  };

  return (
    <Show
      when={auth.ready()}
      fallback={<div class="status-center">Loading workspace...</div>}
    >
      <For each={signedInList()} keyed={(u) => u.id} fallback={<AuthScreen />}>
        {(signedInUser) => <AppShell user={signedInUser()} />}
      </For>
    </Show>
  );
}

export function App() {
  return (
    <AuthProvider>
      <RootContent />
    </AuthProvider>
  );
}
