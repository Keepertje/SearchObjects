import { describe, expect, it, vi } from "vitest";
import { shareGameResult } from "./share.ts";

describe("shareGameResult", () => {
  const payload = {
    title: "Louise & Thelma — Village Bakery",
    text: "I found all 18 Targets in the Village Bakery Scene!",
    url: "https://keepertje.github.io/SearchObjects/",
  };

  it("uses Web Share API when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);

    const outcome = await shareGameResult(payload, { share, writeText });

    expect(outcome).toEqual({ status: "shared" });
    expect(share).toHaveBeenCalledWith(payload);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("returns cancelled without falling back to clipboard when user aborts Web Share", async () => {
    const abortError = new Error("Share cancelled");
    abortError.name = "AbortError";
    const share = vi.fn().mockRejectedValue(abortError);
    const writeText = vi.fn().mockResolvedValue(undefined);

    const outcome = await shareGameResult(payload, { share, writeText });

    expect(outcome).toEqual({ status: "cancelled" });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("falls back to clipboard when Web Share is unavailable or fails", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    // No Web Share API
    const outcomeNoShare = await shareGameResult(payload, { writeText });
    expect(outcomeNoShare).toEqual({ status: "copied" });
    expect(writeText).toHaveBeenCalledWith(`${payload.text} ${payload.url}`);

    // Web Share throws a non-abort error
    writeText.mockClear();
    const share = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    const outcomeFallback = await shareGameResult(payload, {
      share,
      writeText,
    });
    expect(outcomeFallback).toEqual({ status: "copied" });
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("returns unavailable when neither Web Share nor clipboard succeeds", async () => {
    const outcome = await shareGameResult(payload, {});
    expect(outcome).toEqual({ status: "unavailable" });
  });
});
