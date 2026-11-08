import { retry } from "@/lib/utils";

describe("retry", () => {
  const options = { retries: 3, delayMs: () => 0 };

  it("returns the first result when it shouldn't be retried", async () => {
    const fn = jest.fn().mockResolvedValue("ok");

    await expect(retry(fn, { ...options, shouldRetry: (result) => result !== "ok" })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries until the result shouldn't be retried", async () => {
    const fn = jest.fn().mockResolvedValueOnce("failed").mockResolvedValueOnce("failed").mockResolvedValue("ok");
    const onRetry = jest.fn();

    await expect(retry(fn, { ...options, shouldRetry: (result) => result !== "ok", onRetry })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onRetry.mock.calls).toEqual([
      ["failed", 1],
      ["failed", 2],
    ]);
  });

  it("returns the last result once the retries are exhausted", async () => {
    const fn = jest.fn().mockResolvedValue("failed");

    await expect(retry(fn, { ...options, shouldRetry: () => true })).resolves.toBe("failed");
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("waits the given delay before each retry", async () => {
    jest.useFakeTimers();
    const fn = jest.fn().mockResolvedValueOnce("failed").mockResolvedValue("ok");

    const promise = retry(fn, { retries: 1, shouldRetry: (result) => result !== "ok", delayMs: () => 1000 });
    await jest.advanceTimersByTimeAsync(999);
    expect(fn).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
