import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "@/app/page";

afterEach(cleanup);

function renderHome() {
  return render(<Home />).container;
}

describe("landing page", () => {
  it("renders the ten direction D sections in order", () => {
    const sections = Array.from(
      renderHome().querySelectorAll("[data-section]"),
    ).map((el) => el.getAttribute("data-section"));

    expect(sections).toEqual([
      "nav",
      "hero",
      "problem",
      "how-it-works",
      "features",
      "for-doctors",
      "privacy",
      "faq",
      "final-cta",
      "footer",
    ]);
  });

  it("sends every sign-in and get-started button to the sign-in page", () => {
    const links = Array.from(renderHome().querySelectorAll("a")).filter((a) =>
      /sign (in|up)|get started/i.test(a.textContent ?? ""),
    );

    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.getAttribute("href")).toBe("/sign-in");
  });

  it("has no link that goes nowhere or to a placeholder anchor", () => {
    const hrefs = Array.from(renderHome().querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    );

    expect(hrefs.filter((h) => h === "#signin" || h === "#signup")).toEqual([]);
  });

  it("shows no pricing, star ratings, testimonials or user counts", () => {
    const text = renderHome().textContent ?? "";

    expect(text).not.toMatch(/pric(e|ing)/i);
    expect(text).not.toMatch(/₹|\$\s?\d|per month|\/mo\b|free trial/i);
    expect(text).not.toMatch(/★|☆|stars?\b|rated|rating/i);
    expect(text).not.toMatch(
      /testimonial|what (our )?(users|patients|doctors) say/i,
    );
    expect(text).not.toMatch(
      /\d[\d,.]*\s*(k|\+)?\s*(users|patients|doctors|families|reports processed|downloads)/i,
    );
    expect(text).not.toMatch(/trusted by|loved by|join \d/i);
  });

  it("marks every piece of Devanagari text as Hindi or Marathi", () => {
    const container = renderHome();
    const devanagari = /[ऀ-ॿ]/;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const unmarked: string[] = [];
    let count = 0;

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? "";
      if (!devanagari.test(value)) continue;
      count += 1;
      const lang = node.parentElement?.closest("[lang]")?.getAttribute("lang");
      if (lang !== "hi" && lang !== "mr") unmarked.push(value);
    }

    expect(count).toBeGreaterThan(0);
    expect(unmarked).toEqual([]);
  });

  it("never sets text in the light coral, which fails contrast", () => {
    const container = renderHome();
    const lightCoralText = Array.from(container.querySelectorAll("*")).filter(
      (el) => el.classList.contains("text-accent"),
    );

    expect(lightCoralText).toEqual([]);
  });

  it("presses buttons to scale(0.97) only when motion is allowed", () => {
    const container = renderHome();
    const buttons = Array.from(
      container.querySelectorAll<HTMLAnchorElement>("a"),
    ).filter((a) => /get started|sign in|see how it works/i.test(a.text));

    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.className).toContain("motion-safe:active:scale-[0.97]");
      expect(button.className).not.toMatch(/(^|\s)active:scale/);
    }
  });
});
