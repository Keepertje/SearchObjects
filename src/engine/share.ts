export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

export interface ShareAdapter {
  share?: (data: SharePayload) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}

export type ShareOutcome =
  | { status: "shared" }
  | { status: "copied" }
  | { status: "cancelled" }
  | { status: "unavailable" };

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export async function shareGameResult(
  payload: SharePayload,
  adapter: ShareAdapter,
): Promise<ShareOutcome> {
  if (adapter.share) {
    try {
      await adapter.share(payload);
      return { status: "shared" };
    } catch (error) {
      if (isAbortError(error)) {
        return { status: "cancelled" };
      }
      // Fall through to clipboard copy fallback
    }
  }

  if (adapter.writeText) {
    try {
      await adapter.writeText(`${payload.text} ${payload.url}`);
      return { status: "copied" };
    } catch {
      return { status: "unavailable" };
    }
  }

  return { status: "unavailable" };
}
