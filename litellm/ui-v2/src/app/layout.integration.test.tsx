import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "@/i18n/languages";
import RootLayout from "./layout";

const { passthrough } = vi.hoisted(() => ({
  passthrough: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("next/font/google", () => ({ Inter: () => ({ className: "inter" }) }));
vi.mock("./globals.css", () => ({}));
vi.mock("nuqs/adapters/next/app", () => ({ NuqsAdapter: passthrough }));
vi.mock("@/contexts/AuthContext", () => ({ AuthProvider: passthrough }));
vi.mock("@/contexts/ReactQueryProvider", () => ({ default: passthrough }));
vi.mock("@/contexts/HotkeysProvider", () => ({ default: passthrough }));
vi.mock("@/contexts/TerminologyContext", () => ({ TerminologyProvider: passthrough }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove("dark", "light");
  vi.unstubAllGlobals();
});

describe("root layout theme", () => {
  it("applies the saved theme while translations load and keeps it on the translated page", async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "zh-CN");
    localStorage.setItem("theme", "dark");
    render(
      <RootLayout>
        <main>Dashboard</main>
      </RootLayout>,
      { container: document },
    );

    expect(document.documentElement).toHaveClass("dark");
    expect(await screen.findByRole("main")).toHaveTextContent("Dashboard");
    expect(document.documentElement).toHaveAttribute("lang", "zh-CN");
    expect(document.documentElement).toHaveClass("dark");
  });

  it.each([
    { systemDark: true, saved: null, expected: "dark" },
    { systemDark: false, saved: null, expected: "light" },
    { systemDark: true, saved: "light", expected: "light" },
    { systemDark: false, saved: "dark", expected: "dark" },
    { systemDark: true, saved: "system", expected: "dark" },
  ])("uses $expected when systemDark=$systemDark and saved=$saved", ({ systemDark, saved, expected }) => {
    localStorage.clear();
    if (saved) localStorage.setItem("theme", saved);
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-color-scheme: dark)" && systemDark,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    render(
      <RootLayout>
        <main>Login or dashboard</main>
      </RootLayout>,
      { container: document },
    );

    expect(document.documentElement).toHaveClass(expected);
    expect(localStorage.getItem("theme")).toBe(saved);
  });
});
