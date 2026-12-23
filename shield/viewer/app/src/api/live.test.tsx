import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NotLiveBanner } from "../shell/NotLiveBanner";
import { FakeEventSource, fakeFetch, setTabHidden, useFakeEventSource } from "../test/fakes";
import { useApi } from "./client";
import { LiveProvider, useIsLive } from "./live";

const wrapper = LiveProvider;
const [stream, settled] = [() => FakeEventSource.open[0], () => act(async () => {})];

beforeEach(useFakeEventSource);
afterEach(() => {
  setTabHidden(false);
  vi.useRealTimers();
});

it("refetches when a change event arrives and keeps old data meanwhile", async () => {
  let release = (_: unknown) => {};
  const answers = [{ n: 1 }, new Promise((resolve) => (release = resolve))];
  const fetch = fakeFetch(() => answers.shift());
  const { result } = renderHook(() => useApi<{ n: number }>("/api/x"), { wrapper });
  expect(result.current).toEqual({ data: undefined, error: undefined, loading: true });
  await waitFor(() => expect(result.current.data).toEqual({ n: 1 }));

  stream().connect();
  expect(fetch).toHaveBeenCalledTimes(1);
  stream().change();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.current).toEqual({ data: { n: 1 }, error: undefined, loading: false });

  await act(async () => release({ n: 2 }));
  expect(result.current.data).toEqual({ n: 2 });
});

it("returns the same object when the response has not changed", async () => {
  const fetch = fakeFetch(() => ({ n: 1 }));
  const { result } = renderHook(() => useApi("/api/x"), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  const before = result.current.data;

  stream().change();
  await settled();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.current.data).toBe(before);
});

it("closes the stream when the tab is hidden, then reopens and refetches when visible", async () => {
  const fetch = fakeFetch(() => ({ n: 1 }));
  renderHook(() => useApi("/api/x"), { wrapper });
  stream().connect();
  await settled();

  setTabHidden(true);
  expect(FakeEventSource.open).toHaveLength(0);
  expect(fetch).toHaveBeenCalledTimes(1);

  setTabHidden(false);
  expect(FakeEventSource.open).toHaveLength(1);
  stream().connect();
  await settled();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not call a hidden tab not live", () => {
  render(<LiveProvider><NotLiveBanner /></LiveProvider>);
  stream().connect();
  setTabHidden(true);
  expect(screen.queryByText(/Not live/)).toBeNull();
});

it("opens no stream in a tab that starts hidden, and none after leaving the page", () => {
  setTabHidden(true);
  const { unmount } = renderHook(() => useIsLive(), { wrapper });
  expect(FakeEventSource.all).toHaveLength(0);
  setTabHidden(false);
  expect(FakeEventSource.open).toHaveLength(1);
  unmount();
  expect(FakeEventSource.open).toHaveLength(0);
});

it("reports not live after an error and live again after reconnecting", async () => {
  vi.useFakeTimers();
  const fetch = fakeFetch(() => ({ n: 1 }));
  const { result } = renderHook(() => ({ live: useIsLive(), api: useApi("/api/x") }), { wrapper });
  render(<LiveProvider><NotLiveBanner /></LiveProvider>);
  expect(result.current.live).toBe(false);
  // Still connecting is not the same as having stopped.
  expect(screen.queryByText(/Not live/)).toBeNull();

  FakeEventSource.open.forEach((source) => source.connect());
  expect(result.current.live).toBe(true);

  FakeEventSource.open.forEach((source) => source.fail());
  expect(result.current.live).toBe(false);
  screen.getByText("Not live. The viewer has stopped, so this page may be out of date.");
  expect(FakeEventSource.open).toHaveLength(0);

  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(FakeEventSource.open).toHaveLength(2);
  expect(result.current.live).toBe(false);
  FakeEventSource.open.forEach((source) => source.connect());
  expect(result.current.live).toBe(true);
  expect(screen.queryByText(/Not live/)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("ignores an answer that arrives after the address changed", async () => {
  const release: Record<string, (body: unknown) => void> = {};
  fakeFetch((url) => new Promise((resolve) => (release[url] = resolve)));
  const { result, rerender } = renderHook(({ url }) => useApi(url), {
    wrapper, initialProps: { url: "/api/a" },
  });
  rerender({ url: "/api/b" });
  await act(async () => release["/api/b"]("b"));
  await act(async () => release["/api/a"]("a"));
  expect(result.current.data).toBe("b");

  rerender({ url: "/api/c" });
  expect(result.current).toEqual({ data: undefined, error: undefined, loading: true });
});

it("says what went wrong, keeps the data it had, and recovers", async () => {
  let answer: () => unknown = () => ({ n: 1 });
  fakeFetch(() => answer());
  const { result } = renderHook(() => useApi("/api/x"), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ n: 1 }));

  answer = () => Response.json({ error: "not_found" }, { status: 404 });
  stream().change();
  await waitFor(() => expect(result.current.error?.status).toBe(404));
  expect(result.current.data).toEqual({ n: 1 });

  answer = () => { throw new TypeError("Failed to fetch"); };
  stream().change();
  await waitFor(() => expect(result.current.error?.status).toBeNull());
  expect(result.current.error?.message).toBe("The viewer did not answer.");

  answer = () => new Response("<html>");
  stream().change();
  await waitFor(() => expect(result.current.error?.message).toBe("The viewer's answer could not be read."));

  answer = () => ({ n: 1 });
  stream().change();
  await waitFor(() => expect(result.current.error).toBeUndefined());
});
