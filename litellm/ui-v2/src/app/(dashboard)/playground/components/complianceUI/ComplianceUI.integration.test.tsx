import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import ComplianceUI from "./ComplianceUI";

it("hydrates the prompt library and lets users select prompts independently of expanding a framework", async () => {
  const user = userEvent.setup();
  const client = new QueryClient();
  const ui = (
    <QueryClientProvider client={client}>
      <ComplianceUI accessToken={null} />
    </QueryClientProvider>
  );
  const root = document.body.appendChild(document.createElement("div"));
  root.innerHTML = renderToString(ui);
  const onRecoverableError = vi.fn();
  render(ui, { container: root, hydrate: true, onRecoverableError });
  expect(onRecoverableError).not.toHaveBeenCalled();

  const framework = within(screen.getByRole("group", { name: "GDPR" }));
  const toggle = framework.getByRole("button", { name: /GDPR/ });
  await user.click(framework.getByRole("button", { name: "All" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await user.click(toggle);
  expect(screen.getByRole("button", { name: /Right to Erasure/ })).toBeVisible();
  await user.click(framework.getByRole("button", { name: "Clear" }));
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(framework.getByRole("button", { name: "All" })).toBeVisible();
});
