"use client";

import React, { useMemo } from "react";
import katex from "katex";

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;

/**
 * Renders plain text, Unicode mathematical symbols (∫, √, π, θ, ², ³, Hindi Devanagari),
 * AND inline/display LaTeX equations ($...$, $$...$$, \(...\), \[...\]) using KaTeX.
 * Falls back safely to raw text if any equation contains invalid LaTeX.
 */
export function MathText({
  text,
  className = "",
}: {
  text: string | null | undefined;
  className?: string;
}) {
  const parts = useMemo(() => {
    const rawLines = String(text || "")
      .replace(/\\n(?![a-z])/g, "\n")
      .split("\n");
    const isBareRoman = (s: string) => /^\(?(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\)?\.?$/i.test(s.trim());
    const romanCount = rawLines.filter((l) => isBareRoman(l)).length;
    const src = (romanCount >= 2 ? rawLines.filter((l) => !isBareRoman(l)) : rawLines)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!src) return [];
    const tokens = src.split(MATH_TOKEN_RE);
    return tokens.map((tok, i) => {
      const isDisplayDollar = tok.startsWith("$$") && tok.endsWith("$$") && tok.length > 4;
      const isDisplayBracket = tok.startsWith("\\[") && tok.endsWith("\\]") && tok.length > 4;
      const isInlineDollar = tok.startsWith("$") && tok.endsWith("$") && tok.length > 2 && !isDisplayDollar;
      const isInlineParen = tok.startsWith("\\(") && tok.endsWith("\\)") && tok.length > 4;

      if (isDisplayDollar || isDisplayBracket || isInlineDollar || isInlineParen) {
        const displayMode = isDisplayDollar || isDisplayBracket;
        const inner = tok.slice(displayMode ? 2 : 2, -2);
        const expr = isInlineDollar ? tok.slice(1, -1) : inner;
        try {
          const html = katex.renderToString(expr.trim(), {
            displayMode,
            throwOnError: false,
            strict: false,
          });
          return { key: i, html, displayMode };
        } catch {
          return { key: i, text: tok };
        }
      }
      const cleanTok = tok.replace(/(?<![a-zA-Z0-9$_])_([A-Za-z][A-Za-z ]{0,24})_(?![a-zA-Z0-9$_])/g, "$1");
      return { key: i, text: cleanTok };
    });
  }, [text]);

  if (!text) return null;

  return (
    <span className={`whitespace-pre-line break-words ${className}`}>
      {parts.map((p) =>
        "html" in p && p.html ? (
          p.displayMode ? (
            <span
              key={p.key}
              className="my-1.5 block overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: p.html }}
            />
          ) : (
            <span
              key={p.key}
              dangerouslySetInnerHTML={{ __html: p.html }}
            />
          )
        ) : (
          <React.Fragment key={p.key}>{p.text}</React.Fragment>
        )
      )}
    </span>
  );
}
