import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import type {
  CodingLeaderboard,
  Leaderboard,
  ShadowLeaderboard,
  User,
} from "../lib/api/client";
import { buildCacheKey } from "../lib/offline/cache";
import { openOfflineStorage } from "../lib/offline/storage";
import { notifySwUpdateReady } from "../lib/offline/store";

const DEMO_USER: User = {
  id: "00000000-0000-0000-0000-0000000000aa",
  email: "robert@example.com",
  name: "Robert",
  timezone: "UTC",
  createdAt: "2026-04-20T00:00:00Z",
  updatedAt: "2026-04-20T00:00:00Z",
};

function makeLeaderboard(
  windowDays: number,
  totalRuns: number,
  modelName: string,
): Leaderboard {
  return {
    windowDays,
    totalRuns,
    models: [
      {
        model: modelName,
        reasoningEffort: "high",
        lineage: "anthropic",
        isCurrentChampion: true,
        activeChallengerTrialId: null,
        reviewRuns: totalRuns,
        soloCatches: totalRuns,
        sharedCatches: 1,
        setAsideCount: 0,
        openQuestionCount: 0,
        approachPivots: 0,
        precision: 0.9,
        soloCatchRate: 1.0,
        plannerRuns: 0,
        corePlanWins: 0,
        cherryPicks: 0,
        debiasedTournamentScore: 0,
        criticRuns: 0,
        criticAdopted: 0,
        criticBloatDropped: 0,
        failuresCount: 0,
        retriedCount: 0,
        timedRuns: totalRuns,
        p50DurationMs: 12000,
        p90DurationMs: 18000,
        avgDurationMs: 13000,
        stragglerCount: 0,
        stragglerRate: 0,
        catchesPerMinute: 2.0,
      },
    ],
    lensMatrix: [],
    hostBiasMatrix: [],
    trials: [],
    roster: [],
    recentRuns: [],
  };
}

function makeCodingLeaderboard(
  windowDays: number,
  totalRuns: number,
  modelName: string,
): CodingLeaderboard {
  return {
    windowDays,
    totalRuns,
    models: [
      {
        model: modelName,
        reasoningEffort: "high",
        lineage: "anthropic",
        totalRuns,
        mergedRuns: totalRuns,
        abandonedRuns: 0,
        firstPassCleanRuns: totalRuns,
        firstPassCleanRate: 1.0,
        zeroTouchRuns: totalRuns,
        zeroTouchRate: 1.0,
        mergedClean24hRuns: totalRuns,
        mergedClean24hRate: 1.0,
        escapedRegressions: 0,
        escapedRegressionRate: 0,
        avgCcrRounds: 1,
        totalCcrActionable: 0,
        totalCcrNoise: 0,
        ccrNoiseRatio: 0,
        avgHumanThreads: 0,
        totalHumanThreads: 0,
        avgRedCiPushes: 0,
        avgPromptTurns: 2,
        avgLocChurn: 80,
        avgTestsDelta: 1,
        p50TimeToGreenSec: 60,
        p90TimeToGreenSec: 90,
        p50TimeToMergeSec: 120,
        p90TimeToMergeSec: 180,
      },
    ],
    slices: [],
    recentRuns: [],
  };
}

function makeShadowLeaderboard(
  windowDays: number,
  track: string,
  boutKey: string,
): ShadowLeaderboard {
  return {
    windowDays,
    totalBouts: 1,
    judgedBouts: 1,
    models: [
      {
        track,
        model: `shadow-${track}-model`,
        reasoningEffort: "high",
        lineage: "openai",
        bouts: 1,
        judgedBouts: 1,
        wins: 1,
        losses: 0,
        ties: 0,
        bothFailed: 0,
        winRate: 1,
        ownTestPassRate: 1,
        medianCredits: 1.5,
        p50DurationMs: 25000,
        avgLocChurn: 40,
        avgTurns: 3,
        avgSubagentSpawns: 2,
        avgToolErrors: 0,
      },
    ],
    pairs: [],
    recentBouts: [
      {
        id: 1,
        boutKey,
        track,
        championSource: "headless",
        championHumanTurns: 0,
        repo: "robert-crandall/demo",
        baseSha: "abc123",
        taskRef: "PR #1",
        taskKind: "feature",
        matrix: {
          championImplChampionTest: "pass",
          challengerImplChallengerTest: "pass",
          championImplChallengerTest: "skipped",
          challengerImplChampionTest: "skipped",
        },
        winner: "challenger",
        judgeModel: "gemini-4-carbon",
        judgeLineage: "google",
        judgeRationale: "Faster and cleaner",
        occurredAt: "2026-11-26T00:00:00Z",
        champion: {
          side: "champion",
          model: "claude-opus-5.5",
          reasoningEffort: "high",
          lineage: "anthropic",
          status: "ok",
          durationMs: 30000,
          locAdded: 20,
          locDeleted: 5,
          filesChanged: 1,
          testsDelta: 1,
          usageAvailable: true,
          nanoAiu: 2000000000,
          credits: 2,
          premiumRequests: 1,
          inputTokens: 5000,
          outputTokens: 600,
          turnCount: 3,
          subagentSpawns: 2,
          toolErrors: 0,
        },
        challenger: {
          side: "challenger",
          model: `shadow-${track}-model`,
          reasoningEffort: "high",
          lineage: "openai",
          status: "ok",
          durationMs: 25000,
          locAdded: 20,
          locDeleted: 5,
          filesChanged: 1,
          testsDelta: 1,
          usageAvailable: true,
          nanoAiu: 1500000000,
          credits: 1.5,
          premiumRequests: 1,
          inputTokens: 4000,
          outputTokens: 500,
          turnCount: 3,
          subagentSpawns: 2,
          toolErrors: 0,
        },
      },
    ],
  };
}

function emptyArenaResp(pathname: string): Response | null {
  if (pathname === "/api/leaderboard") {
    return jsonResp({
      windowDays: 90,
      totalRuns: 0,
      models: [],
      lensMatrix: [],
      hostBiasMatrix: [],
      trials: [],
      roster: [],
      recentRuns: [],
    });
  }
  if (pathname === "/api/coding-leaderboard") {
    return jsonResp({
      windowDays: 90,
      totalRuns: 0,
      models: [],
      slices: [],
      recentRuns: [],
    });
  }
  if (pathname === "/api/shadow-leaderboard") {
    return jsonResp({
      windowDays: 90,
      totalBouts: 0,
      judgedBouts: 0,
      models: [],
      pairs: [],
      recentBouts: [],
    });
  }
  return null;
}

function jsonResp(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function waitFor(assertion: () => void, timeoutMs = 1500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    flush();
    try {
      assertion();
      return;
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw lastError;
}

describe("Offline AuthProvider, OfflineStatusBar & cached Model Arena views", () => {
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    window.appTheme = {
      choices: [
        { value: "system", label: "System" },
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ],
      get: () => "system",
      set: () => {},
    };
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.restoreAllMocks();
  });

  it("boots cold offline with cached leaderboards and switches between cached filters cleanly", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.putCache({
      key: buildCacheKey("/api/leaderboard", { days: 90 }),
      data: makeLeaderboard(90, 12, "cached-90d-model"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/coding-leaderboard", { days: 90 }),
      data: makeCodingLeaderboard(90, 5, "cached-90d-model"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/shadow-leaderboard", { days: 90 }),
      data: makeShadowLeaderboard(90, "coding", "bout_all_90"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/leaderboard", { days: 30, repo: "owner/repo-a" }),
      data: makeLeaderboard(30, 4, "cached-30d-repo-a"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/coding-leaderboard", {
        days: 30,
        repo: "owner/repo-a",
      }),
      data: makeCodingLeaderboard(30, 2, "cached-30d-repo-a"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/shadow-leaderboard", {
        days: 30,
        repo: "owner/repo-a",
        track: "orchestration",
      }),
      data: makeShadowLeaderboard(30, "orchestration", "bout_orch_30_a"),
      cachedAt: Date.now(),
    });
    storage.close();

    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("Failed to fetch"),
    );

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);
    flush();

    // Hydrated synchronously from snapshot before any network response settles.
    expect(host.querySelector("h1")?.textContent).toBe("Ready for Model Arena");

    await waitFor(() => {
      expect(host.textContent).toContain("cached-90d-model");
      expect(host.textContent).toContain("Offline - viewing cached data.");
    });
    // No fatal error banner when cached leaderboards are shown offline.
    expect(host.querySelector(".alert-error")).toBeNull();

    // Switch to a previously cached (days=30, repo=owner/repo-a) filter while offline.
    const repoInput = host.querySelector(
      "#arena-repo-filter",
    ) as HTMLInputElement;
    repoInput.value = "owner/repo-a";
    repoInput.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    const daysSelect = host.querySelector(
      "#arena-days-select",
    ) as HTMLSelectElement;
    daysSelect.value = "30";
    daysSelect.dispatchEvent(new Event("change", { bubbles: true }));

    await waitFor(() => {
      expect(host.textContent).toContain("cached-30d-repo-a");
    });
    expect(host.querySelector(".alert-error")).toBeNull();

    // Switch to Shadow Bouts tab and pick cached track="orchestration" offline.
    const shadowTab = Array.from(
      host.querySelectorAll<HTMLButtonElement>(".tab-btn"),
    ).find((b) => b.textContent?.includes("Shadow Bouts"))!;
    shadowTab.click();
    flush();

    const orchBtn = Array.from(
      host.querySelectorAll<HTMLButtonElement>(".tab-btn"),
    ).find((b) => b.textContent?.trim() === "Orchestration")!;
    orchBtn.click();

    await waitFor(() => {
      expect(host.textContent).toContain("bout_orch_30_a");
      expect(host.textContent).toContain("shadow-orchestration-model");
    });

    // Switch to a never-cached filter combo offline -> calm notice, no fatal error.
    daysSelect.value = "365";
    daysSelect.dispatchEvent(new Event("change", { bubbles: true }));

    await waitFor(() => {
      expect(host.textContent).toContain(
        "This filter combination is not cached on this device yet.",
      );
    });
    expect(host.querySelector(".alert-error")).toBeNull();
  });

  it("keeps personal access token mutations online-only with a calm offline notice", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("Failed to fetch"),
    );

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      expect(host.textContent).toContain("Offline - viewing cached data.");
    });

    const details = host.querySelector("details.disclosure") as HTMLDetailsElement;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));

    await waitFor(() => {
      expect(details.textContent).toContain(
        "You are offline. Reconnect to mint or revoke personal access tokens.",
      );
      const mintBtn = details.querySelector(
        'button[type="submit"]',
      ) as HTMLButtonElement;
      expect(mintBtn.disabled).toBe(true);
    });
  });

  it("clears auth and read cache on real 401 while preserving queued outbox items", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.putCache({
      key: "/api/leaderboard?days=90",
      data: { secret: 1 },
      cachedAt: Date.now(),
    });
    await storage.putOutbox({
      id: "ob-1",
      seq: 1,
      lane: "global",
      method: "POST",
      path: "/api/items",
      body: { title: "Do not lose me" },
      label: "Create item",
      idempotencyKey: "idem-1",
      status: "pending",
      attempts: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      return jsonResp({ error: "authentication required" }, 401);
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      expect(host.querySelector("h1")?.textContent).toBe("Sign in");
    });

    expect(localStorage.getItem("model-arena:auth:v1")).toBeNull();
    expect(await storage.getCache("/api/leaderboard?days=90")).toBeNull();
    expect(await storage.listOutbox()).toHaveLength(1);
  });

  it("surfaces Cloudflare Access expiry without kicking user out or deleting outbox", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return {
        type: "opaqueredirect",
        status: 0,
        ok: false,
        headers: new Headers(),
        text: async () => "",
      } as unknown as Response;
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      const section = host.querySelector('section[aria-label="Sync status"]');
      expect(section?.textContent).toContain("Session expired");
      expect(section?.querySelector('a[href="/api/auth/reauth"]')).not.toBeNull();
    });
    expect(host.querySelector("h1")?.textContent).toBe("Ready for Model Arena");
  });

  it("renders conflict disclosure with Retry/Discard, confirms logout with unsynced items, and shows SW update button", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.putOutbox({
      id: "ob-conflict",
      seq: 1,
      lane: "trial:1",
      method: "PATCH",
      path: "/api/trials/1",
      body: { status: "retired" },
      label: "Update trial",
      idempotencyKey: "idem-c1",
      status: "conflict",
      httpStatus: 409,
      error: "trial was updated elsewhere",
      attempts: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const applyUpdate = vi.fn();
    let logoutCalled = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return jsonResp(DEMO_USER);
      }
      if (url.pathname === "/api/auth/logout") {
        logoutCalled = true;
        return new Response(null, { status: 204 });
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      const section = host.querySelector('section[aria-label="Sync status"]');
      expect(section?.textContent).toContain("1 change needs attention");
      expect(section?.textContent).toContain("Update trial");
      expect(section?.textContent).toContain("trial was updated elsewhere");
    });

    // Clicking Sign out with unsynced changes shows confirmation instead of signing out immediately.
    const signOutBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Sign out",
    )!;
    signOutBtn.click();
    await waitFor(() => {
      expect(host.textContent).toContain("1 unsynced change on this device");
    });
    expect(logoutCalled).toBe(false);

    // Cancel dismisses confirmation.
    const cancelBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cancel",
    )!;
    cancelBtn.click();
    flush();

    // Discard removes the conflicted item and hides the bar (once online & synced).
    const discardBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Discard",
    )!;
    discardBtn.click();
    await waitFor(() => {
      expect(host.querySelector('section[aria-label="Sync status"]')).toBeNull();
    });

    // SW update notification surfaces Reload button.
    notifySwUpdateReady(applyUpdate);
    await waitFor(() => {
      const reloadBtn = Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === "Reload",
      );
      expect(reloadBtn).toBeDefined();
      reloadBtn!.click();
    });
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it("gates outbox replay until /api/auth/me confirms the matching user", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.appendOutbox({
      id: "ob-gated",
      lane: "item:1",
      method: "POST",
      path: "/api/items",
      body: { title: "Wait for verify" },
      label: "Create item",
      idempotencyKey: "idem-gated",
      status: "pending",
      attempts: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    storage.close();

    let resolveMe!: (resp: Response) => void;
    const itemPosts: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return new Promise<Response>((resolve) => {
          resolveMe = resolve;
        });
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      if (url.pathname === "/api/items") {
        itemPosts.push(req.headers.get("X-Expected-User-Id") ?? "");
        return jsonResp({ ok: true }, 201);
      }
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await new Promise((r) => setTimeout(r, 40));
    expect(itemPosts).toEqual([]);

    resolveMe(jsonResp(DEMO_USER));
    await waitFor(() => {
      expect(itemPosts).toEqual([DEMO_USER.id]);
    });
  });

  it("revalidates session when clicking Sync now after a failed cold-launch /api/auth/me", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.appendOutbox({
      id: "ob-revalidate",
      lane: "item:1",
      method: "POST",
      path: "/api/items",
      body: { title: "Revalidate then sync" },
      label: "Create item",
      idempotencyKey: "idem-revalidate",
      status: "pending",
      attempts: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    storage.close();

    let meAttempts = 0;
    const itemPosts: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        meAttempts += 1;
        if (meAttempts === 1) {
          return jsonResp({ error: "temporary outage" }, 503);
        }
        return jsonResp(DEMO_USER);
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      if (url.pathname === "/api/items") {
        itemPosts.push(req.headers.get("Idempotency-Key") ?? "");
        return jsonResp({ ok: true }, 201);
      }
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    let syncNowBtn: HTMLButtonElement | undefined;
    await waitFor(() => {
      expect(meAttempts).toBe(1);
      syncNowBtn = Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === "Sync now",
      );
      expect(syncNowBtn).toBeDefined();
    });
    expect(itemPosts).toEqual([]);

    syncNowBtn!.click();
    await waitFor(() => {
      expect(meAttempts).toBe(2);
      expect(itemPosts).toEqual(["idem-revalidate"]);
    });
  });

  it("guards Sign in again navigation when unsynced changes live only in memory storage", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const { MemoryOfflineStorage } = await import("../lib/offline/storage");
    const mem = new MemoryOfflineStorage(DEMO_USER.id, true);
    await mem.appendOutbox({
      id: "mem-reauth-1",
      lane: "global",
      method: "POST",
      path: "/api/items",
      label: "In memory",
      idempotencyKey: "k-reauth-1",
      status: "pending",
      attempts: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      type: "opaqueredirect",
      status: 0,
      ok: false,
      headers: new Headers(),
      text: async () => "",
    } as unknown as Response);

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    let reauthLink: HTMLAnchorElement | null = null;
    await waitFor(() => {
      reauthLink = host.querySelector('a[href="/api/auth/reauth"]');
      expect(reauthLink).not.toBeNull();
    });

    const clickEv = new MouseEvent("click", { bubbles: true, cancelable: true });
    reauthLink!.dispatchEvent(clickEv);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(clickEv.defaultPrevented).toBe(true);
  });

  it("clones synced responses so multiple onItemSynced subscribers can each read JSON", async () => {
    const { OfflineProvider, useOffline } = await import("../lib/offline/store");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResp({ saved: 42 }, 201));

    const resultsA: unknown[] = [];
    const resultsB: unknown[] = [];
    let enqueueFn!: ReturnType<typeof useOffline>["enqueue"];

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(
      () => (
        <OfflineProvider userId="clone-user" verified={true}>
          {(() => {
            const offline = useOffline();
            enqueueFn = offline.enqueue;
            offline.onItemSynced((_item, resp) => {
              void resp.json().then((data) => resultsA.push(data));
            });
            offline.onItemSynced((_item, resp) => {
              void resp.json().then((data) => resultsB.push(data));
            });
            return null;
          })()}
        </OfflineProvider>
      ),
      host,
    );

    await enqueueFn({ method: "POST", path: "/api/items", label: "Create" });
    await waitFor(() => {
      expect(resultsA).toEqual([{ saved: 42 }]);
      expect(resultsB).toEqual([{ saved: 42 }]);
    });
  });

  it("gates fresh leaderboard fetches and cache writes on verified user identity", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    const storage = await openOfflineStorage(DEMO_USER.id);
    await storage.putCache({
      key: buildCacheKey("/api/leaderboard", { days: 90 }),
      data: makeLeaderboard(90, 3, "user-a-cached-model"),
      cachedAt: Date.now(),
    });
    await storage.putCache({
      key: buildCacheKey("/api/coding-leaderboard", { days: 90 }),
      data: makeCodingLeaderboard(90, 2, "user-a-cached-model"),
      cachedAt: Date.now(),
    });
    storage.close();

    let resolveMe!: (resp: Response) => void;
    let leaderboardFetches = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return new Promise<Response>((resolve) => {
          resolveMe = resolve;
        });
      }
      if (url.pathname === "/api/leaderboard") {
        leaderboardFetches += 1;
        return jsonResp(makeLeaderboard(90, 9, "verified-fresh-model"));
      }
      if (url.pathname === "/api/coding-leaderboard") {
        return jsonResp(makeCodingLeaderboard(90, 4, "verified-fresh-model"));
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    // Cached data renders immediately while /api/auth/me is still pending,
    // without issuing fresh leaderboard requests before identity is verified.
    await waitFor(() => {
      expect(host.textContent).toContain("user-a-cached-model");
    });
    await new Promise((r) => setTimeout(r, 40));
    expect(leaderboardFetches).toBe(0);

    // Once /api/auth/me verifies DEMO_USER, fresh leaderboards fetch and update the view.
    resolveMe(jsonResp(DEMO_USER));
    await waitFor(() => {
      expect(leaderboardFetches).toBe(1);
      expect(host.textContent).toContain("verified-fresh-model");
    });
  });

  it("does not trigger an unbounded refresh loop when one leaderboard read rejects and another succeeds", async () => {
    let leaderboardCalls = 0;
    let codingCalls = 0;
    let shadowCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return jsonResp(DEMO_USER);
      }
      if (url.pathname === "/api/leaderboard") {
        leaderboardCalls += 1;
        throw new TypeError("Failed to fetch");
      }
      if (url.pathname === "/api/coding-leaderboard") {
        codingCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResp(makeCodingLeaderboard(90, 1, "coding-ok-model"));
      }
      if (url.pathname === "/api/shadow-leaderboard") {
        shadowCalls += 1;
        return jsonResp(makeShadowLeaderboard(90, "coding", "bout-ok"));
      }
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      expect(leaderboardCalls).toBe(1);
      expect(codingCalls).toBe(1);
      expect(shadowCalls).toBe(1);
    });
    await new Promise((r) => setTimeout(r, 100));
    expect(leaderboardCalls).toBe(1);
    expect(codingCalls).toBe(1);
    expect(shadowCalls).toBe(1);
  });

  it("ignores delayed 401 from an earlier session after a new login", async () => {
    let signedInUser: User | null = DEMO_USER;
    let resolveDelayedLeaderboard!: (resp: Response) => void;
    let firstLeaderboardHeld = false;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return signedInUser
          ? jsonResp(signedInUser)
          : jsonResp({ error: "authentication required" }, 401);
      }
      if (url.pathname === "/api/auth/logout") {
        signedInUser = null;
        return new Response(null, { status: 204 });
      }
      if (url.pathname === "/api/auth/login") {
        signedInUser = DEMO_USER;
        return jsonResp(DEMO_USER);
      }
      if (url.pathname === "/api/leaderboard" && !firstLeaderboardHeld) {
        firstLeaderboardHeld = true;
        return new Promise<Response>((resolve) => {
          resolveDelayedLeaderboard = resolve;
        });
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    await waitFor(() => {
      expect(firstLeaderboardHeld).toBe(true);
    });

    // Sign out while the first session's /api/leaderboard request is still in flight.
    const signOutBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Sign out",
    )!;
    signOutBtn.click();
    await waitFor(() => {
      expect(host.querySelector("h1")?.textContent).toBe("Sign in");
    });

    // Sign back in to create a fresh session epoch.
    const emailInput = host.querySelector("#auth-email") as HTMLInputElement;
    const passwordInput = host.querySelector("#auth-password") as HTMLInputElement;
    emailInput.value = DEMO_USER.email;
    emailInput.dispatchEvent(new Event("input", { bubbles: true }));
    passwordInput.value = "correct-horse-battery";
    passwordInput.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    host
      .querySelector("form")!
      .dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));

    await waitFor(() => {
      expect(host.querySelector("h1")?.textContent).toBe("Ready for Model Arena");
    });

    // Now the stale request from the prior session resolves with 401: new session must survive.
    resolveDelayedLeaderboard(jsonResp({ error: "session expired" }, 401));
    await new Promise((r) => setTimeout(r, 40));
    flush();
    expect(host.querySelector("h1")?.textContent).toBe("Ready for Model Arena");
    expect(localStorage.getItem("model-arena:auth:v1")).not.toBeNull();
  });

  it("shows uncached offline notice when an unverified cold launch detects offline after initial cache check", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    let rejectMe!: (err: unknown) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/api/auth/me") {
        return new Promise<Response>((_resolve, reject) => {
          rejectMe = reject;
        });
      }
      throw new TypeError("Failed to fetch");
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    // Wait so initial unverified cache check finishes while navigator.onLine is still true.
    await new Promise((r) => setTimeout(r, 30));
    flush();

    // Now /api/auth/me rejects as unreachable -> uncached notice must appear without network reads.
    rejectMe(new TypeError("Failed to fetch"));
    await waitFor(() => {
      expect(host.textContent).toContain(
        "This filter combination is not cached on this device yet.",
      );
    });
  });

  it("gates personal access token fetches and mutations until identity verification succeeds", async () => {
    localStorage.setItem(
      "model-arena:auth:v1",
      JSON.stringify({
        user: DEMO_USER,
        registrationOpen: false,
      }),
    );

    let resolveMe!: (resp: Response) => void;
    let tokenGets = 0;
    let tokenPosts = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      if (url.pathname === "/api/app") {
        return jsonResp({ registrationOpen: false });
      }
      if (url.pathname === "/api/auth/me") {
        return new Promise<Response>((resolve) => {
          resolveMe = resolve;
        });
      }
      if (url.pathname === "/api/tokens" && req.method === "GET") {
        tokenGets += 1;
        return jsonResp([]);
      }
      if (url.pathname === "/api/tokens" && req.method === "POST") {
        tokenPosts += 1;
        return jsonResp({ error: "unexpected" }, 500);
      }
      const arena = emptyArenaResp(url.pathname);
      if (arena) return arena;
      return jsonResp({ ok: true });
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    dispose = render(() => <App />, host);

    const details = host.querySelector("details.disclosure") as HTMLDetailsElement;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    flush();

    const mintBtn = details.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(mintBtn.disabled).toBe(true);

    const tokenInput = details.querySelector("#new-token-name") as HTMLInputElement;
    tokenInput.value = "unverified-attempt";
    tokenInput.dispatchEvent(new Event("input", { bubbles: true }));
    details
      .querySelector("form")!
      .dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));

    await new Promise((r) => setTimeout(r, 30));
    expect(tokenGets).toBe(0);
    expect(tokenPosts).toBe(0);

    // Once /api/auth/me confirms DEMO_USER, the open disclosure loads tokens and enables minting.
    resolveMe(jsonResp(DEMO_USER));
    await waitFor(() => {
      expect(tokenGets).toBe(1);
      expect(mintBtn.disabled).toBe(false);
    });
  });
});
