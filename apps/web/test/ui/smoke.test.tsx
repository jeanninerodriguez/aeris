import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { expect, test } from "vitest";
import { server } from "./server";

function Probe() {
  const [text, setText] = useState("sin datos");
  return (
    <button
      type="button"
      onClick={async () => setText(await (await fetch("http://api.test/ping")).text())}
    >
      {text}
    </button>
  );
}

test("jsdom, Testing Library y MSW funcionan juntos", async () => {
  server.use(http.get("http://api.test/ping", () => HttpResponse.text("pong")));
  render(<Probe />);
  await userEvent.click(screen.getByRole("button"));
  expect(await screen.findByText("pong")).toBeTruthy();
});
