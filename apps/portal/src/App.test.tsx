import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "./App.js";

describe("guided portal", () => {
  const continueToHosting = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Continue to hosting" }));
  };

  it("starts with the agentic data workspace", () => {
    render(<App />);

    expect(screen.getByRole("heading", {
      name: "Explore data and compose a governed application",
    })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Dataset explorer" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ask about the dataset" })).toBeDisabled();
    expect(screen.getByRole("navigation", { name: "Application workflow" })).toHaveTextContent(
      "Explore data",
    );
  });

  it("continues from data exploration into Azure or Fabric hosting", async () => {
    const user = userEvent.setup();
    render(<App />);

    await continueToHosting(user);

    expect(screen.getByRole("heading", { name: "Hosting" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Secure Azure web app/u)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/^Fabric app/u));
    expect(screen.getByLabelText(/Fabric workload manifest package/u)).toBeInTheDocument();
  });

  it("progressively reveals conditional public ingress controls", async () => {
    const user = userEvent.setup();
    render(<App />);
    await continueToHosting(user);

    await user.click(screen.getByRole("button", { name: "Ingress" }));
    expect(screen.queryByLabelText(/Approved domain/u)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/Internet users/u));
    expect(screen.getByLabelText(/Approved domain/u)).toBeInTheDocument();
    expect(screen.getByText(/Public does not mean direct origin exposure/u)).toBeInTheDocument();
  });

  it("shows the authorization acknowledgement only for a design reference", async () => {
    const user = userEvent.setup();
    render(<App />);
    await continueToHosting(user);

    await user.click(screen.getByRole("button", { name: "Design reference" }));
    expect(screen.getByText("No external reference selected")).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Use an authorized website/u));

    expect(screen.getByText("Authorization is mandatory")).toBeInTheDocument();
    expect(screen.getByLabelText(/I confirm the customer owns this site/u)).toBeInTheDocument();
  });

  it("renders the normalized JSON preview on review", async () => {
    const user = userEvent.setup();
    render(<App />);
    await continueToHosting(user);

    await user.click(screen.getByRole("button", { name: "Review & submit" }));
    expect(screen.getByLabelText("Application JSON preview")).toHaveTextContent(
      '"apiVersion": "vibecode.platform/v1"',
    );
    expect(screen.getByLabelText(/I authorize request automation/u)).toBeInTheDocument();
  });
});
