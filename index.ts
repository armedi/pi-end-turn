/**
 * end-turn — End the current agent turn in pi
 *
 * A simple tool that the LLM can call to end the current turn.
 */

import {
  getMarkdownTheme,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import {
  Editor,
  type EditorTheme,
  Key,
  matchesKey,
  Text,
  Markdown,
} from "@earendil-works/pi-tui";
import { Type } from "@sinclair/typebox";

interface ToolResult {
  prompt: string;
  cancelled: boolean;
}

const EndTurnParams = Type.Object({
  text: Type.String({ description: "The final user-facing markdown reply." }),
});

export default function endTurn(pi: ExtensionAPI) {
  pi.registerTool({
    name: "end_turn",
    label: "End Turn",
    description: `Finish your response and return control to the user.

Use this tool to provide the final user-facing markdown reply in \`text\`.`,
    promptSnippet: "Send final response when your turn is complete.",
    promptGuidelines: [
      "MANDATORY: Use end_turn exactly once per turn, even in normal conversation with no other tool calls.",
    ],
    parameters: EndTurnParams,

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!ctx.hasUI) {
        return {
          content: [
            {
              type: "text",
              text: "Error: UI not available (running in non-interactive mode)",
            },
          ],
          details: { prompt: "", cancelled: true },
        };
      }

      ctx.ui.setStatus("end_turn", ctx.ui.theme.fg("warning", "⏸︎ agent end_turn, waiting for user input..."));

      let result: ToolResult;
      try {
        result = await ctx.ui.custom<ToolResult>(
          (tui, theme, _kb, done) => {
            const editorTheme: EditorTheme = {
              borderColor: (s) => theme.fg("accent", s),
              selectList: {
                selectedPrefix: (t) => theme.fg("accent", t),
                selectedText: (t) => theme.fg("accent", t),
                description: (t) => theme.fg("muted", t),
                scrollInfo: (t) => theme.fg("dim", t),
                noMatch: (t) => theme.fg("warning", t),
              },
            };
            const editor = new Editor(tui, editorTheme);
            let cachedLines: string[] | undefined;

            function refresh() {
              cachedLines = undefined;
              tui.requestRender();
            }

            function submit(prompt: string) {
              done({ prompt: prompt.trim(), cancelled: false });
            }

            editor.onSubmit = (value) => {
              submit(value);
            };

            function handleInput(data: string) {
              if (matchesKey(data, Key.shift(Key.enter))) {
                return;
              }

              if (matchesKey(data, Key.escape)) {
                done({ prompt: "", cancelled: true });
                return;
              }

              editor.handleInput(data);
              refresh();
            }

            function render(width: number): string[] {
              if (cachedLines) {
                return cachedLines;
              }

              const lines: string[] = [];
              for (const line of editor.render(width)) {
                lines.push(line);
              }

              cachedLines = lines;
              return lines;
            }

            return {
              render,
              invalidate: () => {
                cachedLines = undefined;
              },
              handleInput,
            };
          },
        );
      } finally {
        ctx.ui.setStatus("end_turn", undefined);
      }

      if (result.cancelled) {
        return {
          content: [{ type: "text", text: "Cancelled" }],
          details: result,
        };
      }

      return {
        content: [{ type: "text", text: result.prompt }],
        details: result,
      };
    },

    renderCall(args, _theme, _context) {
      return new Markdown(args.text, 0, 0, getMarkdownTheme());
    },

    renderResult(result, _options, theme, _context) {
      const details = result.details as ToolResult | undefined;
      if (!details) {
        const text = result.content[0];
        return new Text(text?.type === "text" ? text.text : "", 0, 0);
      }

      if (details.cancelled) {
        return new Text(theme.fg("warning", "\nCancelled"), 0, 0);
      }

      return new Text(
        `\n${theme.fg("accent", "user")}: ${details.prompt || theme.fg("dim", "(empty)")}`,
        0,
        0,
      );
    },
  });
}
