// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import App from "../src/sidepanel/App";
import OptionsApp from "../src/options/OptionsApp";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Side Panel UI integration", () => {
  it("keeps manual mode override active, generates cue + code, and runs Follow-Up + History", async () => {
    render(<App />);

    const codingBtn = await screen.findByRole("button", { name: "Coding" });
    fireEvent.click(codingBtn);
    expect(codingBtn.className).toContain("active");

    const codeToggle = screen.getByRole("button", { name: /CODE/i });
    fireEvent.click(codeToggle);
    expect(codeToggle.className).toContain("code-active");
    expect(codingBtn.className).toContain("active");

    const quickBtn = screen.getByText(/Two sum with duplicate values/i);
    fireEvent.click(quickBtn);

    await waitFor(() => {
      expect(screen.getByText(/Mode A · Coding/i)).toBeTruthy();
      expect(screen.getByText(/Say First:/i)).toBeTruthy();
      expect(screen.getByText(/def solve/i)).toBeTruthy();
    });

    // Test Follow-Up Traps button
    const followUpBtn = screen.getByRole("button", { name: /Follow-Up Traps/i });
    fireEvent.click(followUpBtn);
    await waitFor(() => {
      expect(screen.getByText(/Probe 1:/i)).toBeTruthy();
    });

    // Test History drawer
    const historyBtn = screen.getByRole("button", { name: "Toggle History" });
    fireEvent.click(historyBtn);
    expect(screen.getByText(/Recent Cues \(/i)).toBeTruthy();
  });

  it("opens quick settings drawer and saves candidate context", async () => {
    render(<App />);
    const settingsBtn = await screen.findByRole("button", { name: "Toggle Settings" });
    fireEvent.click(settingsBtn);

    expect(screen.getByText(/Provider & Resume Grounding/i)).toBeTruthy();
    const saveBtn = screen.getByRole("button", { name: "Save Context" });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(/Saved to chrome.storage.local/i)).toBeTruthy();
    });
  });

  it("renders OptionsApp and saves settings", async () => {
    render(<OptionsApp />);
    const saveBtn = await screen.findByRole("button", { name: "Save Settings" });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText("Saved")).toBeTruthy();
    });
  });
});
