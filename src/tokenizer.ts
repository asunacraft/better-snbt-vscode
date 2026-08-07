export type TokenType =
  | "LBRACE"
  | "RBRACE"
  | "LBRACKET"
  | "RBRACKET"
  | "COLON"
  | "COMMA"
  | "SEMICOLON"
  | "LPAREN"
  | "RPAREN"
  | "STRING"
  | "IDENT"
  | "EOF";

export interface Token {
  type: TokenType;
  value: string;
  quote?: '"' | "'";
  start: number;
  end: number;
  error?: { message: string; start: number; end: number };
}

const SIMPLE_ESCAPES = "bfnrst'\"\\";

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const c = input[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") {
      i++;
      continue;
    }

    const start = i;

    if (c === "{") {
      tokens.push({ type: "LBRACE", value: "{", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "}") {
      tokens.push({ type: "RBRACE", value: "}", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "[") {
      tokens.push({ type: "LBRACKET", value: "[", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "]") {
      tokens.push({ type: "RBRACKET", value: "]", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ":") {
      tokens.push({ type: "COLON", value: ":", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ type: "COMMA", value: ",", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ";") {
      tokens.push({ type: "SEMICOLON", value: ";", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === "(") {
      tokens.push({ type: "LPAREN", value: "(", start, end: i + 1 });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ type: "RPAREN", value: ")", start, end: i + 1 });
      i++;
      continue;
    }

    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      let raw = "";
      let error: { message: string; start: number; end: number } | undefined;
      let unterminated = false;

      const setError = (message: string, errStart: number, errEnd: number) => {
        if (!error) error = { message, start: errStart, end: errEnd };
      };

      while (j < n && input[j] !== quote) {
        const ch = input[j];
        if (ch === "\\") {
          if (j + 1 >= n) {
            unterminated = true;
            break;
          }
          const esc = input[j + 1];
          if (SIMPLE_ESCAPES.includes(esc)) {
            raw += "\\" + esc;
            j += 2;
          } else if (esc === "x" || esc === "u" || esc === "U") {
            const need = esc === "x" ? 2 : esc === "u" ? 4 : 8;
            const hex = input.slice(j + 2, j + 2 + need);
            if (hex.length < need || !/^[0-9a-fA-F]+$/.test(hex)) {
              setError(
                `Invalid \\${esc} escape sequence - expected ${need} hex digits.`,
                j,
                Math.min(j + 2 + need, n)
              );
            }
            raw += "\\" + esc + hex;
            j += 2 + hex.length;
          } else if (esc === "N") {
            if (input[j + 2] !== "{") {
              setError(
                "Invalid \\N escape sequence - expected '{' after \\N.",
                j,
                Math.min(j + 2, n)
              );
              raw += "\\N";
              j += 2;
            } else {
              let k = j + 3;
              while (k < n && input[k] !== "}") k++;
              if (k >= n) {
                setError("Unterminated \\N{...} escape sequence.", j, n);
                raw += input.slice(j, n);
                j = n;
              } else {
                const name = input.slice(j + 3, k);
                if (name.length === 0) {
                  setError("Empty \\N{...} character name.", j, k + 1);
                }
                raw += "\\N{" + name + "}";
                j = k + 1;
              }
            }
          } else {
            setError(`Invalid escape sequence '\\${esc}'.`, j, Math.min(j + 2, n));
            raw += "\\" + esc;
            j += 2;
          }
        } else {
          raw += ch;
          j++;
        }
      }

      if (j >= n) unterminated = true;

      const end = unterminated ? n : j + 1;
      const token: Token = { type: "STRING", value: raw, quote, start, end };
      if (unterminated) {
        token.error = { message: "Unterminated string literal.", start, end: n };
      } else if (error) {
        token.error = error;
      }
      tokens.push(token);
      i = end;
      continue;
    }

    const identMatch = /^[A-Za-z0-9_.+-]+/.exec(input.slice(i));
    if (identMatch) {
      const text = identMatch[0];
      tokens.push({
        type: "IDENT",
        value: text,
        start,
        end: start + text.length,
      });
      i += text.length;
      continue;
    }

    i++; // unknown character - skip defensively
  }

  tokens.push({ type: "EOF", value: "", start: n, end: n });
  return tokens;
}
