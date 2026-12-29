import { expect, it } from "bun:test";
import { generateSnakeAnimation } from "../generate";
import { parseOutputsOption } from "../outputsOptions";

const silent = (handler: () => void | Promise<void>) => async () => {
  const originalConsoleLog = console.log;
  console.log = () => undefined;
  try {
    await handler();
  } finally {
    console.log = originalConsoleLog;
  }
};

const weeks = Array.from({ length: 8 }, (_, x) => ({
  contributionDays: Array.from({ length: 7 }, (_, y) => ({
    contributionCount: (x + y) % 5,
    contributionLevel: "FIRST_QUARTILE",
    weekday: y,
    date: `2026-01-${String(x + y + 1).padStart(2, "0")}`,
  })),
}));

it(
  "should generate contribution snake offline",
  silent(async () => {
    const originalFetch = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      requests++;
      expect(String(input)).toContain("api.github.com/graphql");
      return new Response(
        JSON.stringify({
          data: {
            user: {
              contributionsCollection: {
                contributionCalendar: { weeks },
              },
            },
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const entries = [
        "out.svg",
        "out-dark.svg?palette=github-dark&color_snake=orange",
      ];
      const outputs = parseOutputsOption(entries);

      const results = await generateSnakeAnimation(
        {
          platform: "github",
          username: "h1s97x",
          githubToken: "fake",
        },
        outputs,
      );

      expect(requests).toBe(1);
      expect(results).toHaveLength(outputs.length);
      expect(results[0]).toContain("<svg");
      expect(results[1]).toContain("<svg");
      expect(results[0]).not.toBe(results[1]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }),
);
