import { render } from "preact-render-to-string";
import { expect, test } from "vitest";
import { App } from "./app";

test("the home screen identifies the app with a heading", () => {
  expect(render(<App />)).toContain("<h1>hshelf</h1>");
});
