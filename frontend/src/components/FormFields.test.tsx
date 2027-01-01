import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { LanguageSelect } from "./LanguageSelect";
import { SearchInput } from "./SearchInput";

it("search input is pill-shaped, borderless and uses the field fill", () => {
  render(<SearchInput id="q" label="Search" value="" onChange={() => {}} />);
  const input = screen.getByRole("searchbox");
  expect(input.className).toContain("search-field");
  expect(input.className).not.toContain("border");
});

it("language dropdown is borderless with right padding for the arrow", () => {
  render(<LanguageSelect value="en-IN" onChange={() => {}} />);
  const select = screen.getByRole("combobox");
  expect(select.className).toContain("select-field");
  expect(select.className).toContain("pr-10");
  expect(select.className).not.toContain("border");
});
