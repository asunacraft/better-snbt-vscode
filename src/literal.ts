export type NbtNumericType =
  | "byte"
  | "short"
  | "int"
  | "long"
  | "float"
  | "double";

export interface LiteralInfo {
  literalType: "number" | "boolean" | "string";
  nbtType?: NbtNumericType;
}

export type ClassifyError = { ok: false; message: string };

export type ClassifyResult = { ok: true; info: LiteralInfo } | ClassifyError;

const DIGIT = /[0-9]/;
const HEX_DIGIT = /[0-9a-fA-F]/;
const TYPE_SUFFIXES = "bBsSlLiI";
const SIGNEDNESS_SUFFIXES = "uUsS";
const FLOAT_MAX = 3.4028234663852886e38;
const DOUBLE_MAX = 1.7976931348623157e308;

const RANGES: Record<string, { min: bigint; max: bigint }> = {
  byte: { min: -128n, max: 127n },
  ubyte: { min: 0n, max: 255n },
  short: { min: -32768n, max: 32767n },
  ushort: { min: 0n, max: 65535n },
  int: { min: -2147483648n, max: 2147483647n },
  uint: { min: 0n, max: 4294967295n },
  long: { min: -9223372036854775808n, max: 9223372036854775807n },
  ulong: { min: 0n, max: 18446744073709551615n },
};

type IntType = "byte" | "short" | "int" | "long";

const TYPE_CHAR_TO_TYPE: Record<string, IntType> = {
  b: "byte",
  B: "byte",
  s: "short",
  S: "short",
  i: "int",
  I: "int",
  l: "long",
  L: "long",
};

const TYPE_NAMES: Record<IntType, string> = {
  byte: "byte",
  short: "short",
  int: "int",
  long: "long",
};

function fail(message: string): ClassifyError {
  return { ok: false, message };
}

function pass(info: LiteralInfo): ClassifyResult {
  return { ok: true, info };
}

function checkIntRange(
  value: bigint,
  unsigned: boolean,
  type: IntType
): ClassifyError | null {
  const range = RANGES[(unsigned ? "u" : "") + type];
  if (value < range.min || value > range.max) {
    return fail(
      `Value ${value} is out of range for a ${TYPE_NAMES[type]}${
        unsigned ? " (unsigned)" : ""
      }.`
    );
  }
  return null;
}

function typeCharToType(ch: string): IntType {
  return TYPE_CHAR_TO_TYPE[ch];
}

function readDigits(
  input: string,
  start: number,
  isDigit: (ch: string) => boolean
): { digits: string; next: number } | null {
  let digits = "";
  let j = start;
  while (j < input.length) {
    const ch = input[j];
    if (isDigit(ch)) {
      digits += ch;
      j++;
    } else if (ch === "_") {
      if (digits.length === 0) return null;
      j++;
    } else {
      break;
    }
  }
  if (digits.length === 0) return null;
  if (input[j - 1] === "_") return null;
  return { digits, next: j };
}

function resolveIntSuffix(
  suffix: string,
  negative: boolean
): { ok: true; type: IntType; unsigned: boolean } | ClassifyError {
  if (suffix.length === 0) return { ok: true, type: "int", unsigned: false };

  if (suffix.length === 1) {
    const ch = suffix;
    if (TYPE_SUFFIXES.includes(ch)) {
      return { ok: true, type: typeCharToType(ch), unsigned: false };
    }
    if (SIGNEDNESS_SUFFIXES.includes(ch)) {
      return fail(
        `Signedness suffix '${ch}' must be followed by a data type suffix (b, s, i, or l).`
      );
    }
    return fail(`Invalid suffix '${suffix}'.`);
  }

  if (suffix.length === 2) {
    const a = suffix[0];
    const b = suffix[1];
    if (!SIGNEDNESS_SUFFIXES.includes(a))
      return fail(`Invalid suffix '${suffix}'.`);
    if (!TYPE_SUFFIXES.includes(b)) return fail(`Invalid suffix '${suffix}'.`);
    if ((a === "u" || a === "U") && negative) {
      return fail("Unsigned values cannot be negative.");
    }
    return {
      ok: true,
      type: typeCharToType(b),
      unsigned: a === "u" || a === "U",
    };
  }

  return fail(`Invalid suffix '${suffix}'.`);
}

function parseRadixInteger(
  raw: string,
  base: 16 | 2,
  negative: boolean
): ClassifyResult {
  const isRadixDigit =
    base === 16
      ? (ch: string) => HEX_DIGIT.test(ch)
      : (ch: string) => ch === "0" || ch === "1";
  const read = readDigits(raw, 2, isRadixDigit);
  if (!read) {
    return fail(
      `Invalid ${base === 16 ? "hexadecimal" : "binary"} number '${raw}'.`
    );
  }

  const suffix = raw.slice(read.next);
  const suffixResult = resolveIntSuffix(suffix, negative);
  if (!suffixResult.ok) return suffixResult;

  const value =
    BigInt(base === 16 ? "0x" + read.digits : "0b" + read.digits) *
    (negative ? -1n : 1n);
  const rangeErr = checkIntRange(
    value,
    suffixResult.unsigned,
    suffixResult.type
  );
  if (rangeErr) return rangeErr;

  return pass({ literalType: "number", nbtType: suffixResult.type });
}

function parseDecimal(raw: string, negative: boolean): ClassifyResult {
  const signOffset = raw[0] === "-" || raw[0] === "+" ? 1 : 0;

  let int: { digits: string; next: number } | null = null;
  if (raw[signOffset] !== ".") {
    int = readDigits(raw, signOffset, (ch) => DIGIT.test(ch));
    if (!int) return fail(`Invalid number '${raw}'.`);
  }
  const intDigits = int ? int.digits : "";
  let j = int ? int.next : signOffset;

  let sawDot = false;
  let fracDigits = "";
  if (raw[j] === ".") {
    sawDot = true;
    j++;
    const frac = readDigits(raw, j, (ch) => DIGIT.test(ch));
    if (frac) {
      fracDigits = frac.digits;
      j = frac.next;
    }
  }

  let hasExp = false;
  let expDigits = "";
  if (raw[j] === "e" || raw[j] === "E") {
    hasExp = true;
    j++;
    let sign = "";
    if (raw[j] === "+" || raw[j] === "-") {
      sign = raw[j];
      j++;
    }
    const exp = readDigits(raw, j, (ch) => DIGIT.test(ch));
    if (!exp) return fail(`Invalid exponent in number '${raw}'.`);
    expDigits = sign + exp.digits;
    j = exp.next;
  }

  const isFloat = sawDot || hasExp;
  const numericText =
    (negative ? "-" : "") +
    intDigits +
    (sawDot ? "." + fracDigits : "") +
    (hasExp ? "e" + expDigits : "");
  const suffix = raw.slice(j);

  const asDouble = (): number | null => {
    const dv = Number(numericText);
    return Number.isFinite(dv) ? dv : null;
  };

  if (suffix.length === 0) {
    if (!isFloat) {
      const value = BigInt(intDigits) * (negative ? -1n : 1n);
      if (value >= RANGES.int.min && value <= RANGES.int.max) {
        return pass({ literalType: "number", nbtType: "int" });
      }
      if (value >= RANGES.long.min && value <= RANGES.long.max) {
        return pass({ literalType: "number", nbtType: "long" });
      }
      const dv = asDouble();
      if (dv !== null && Math.abs(dv) <= DOUBLE_MAX) {
        return pass({ literalType: "number", nbtType: "double" });
      }
      return fail(`Integer '${raw}' is out of range.`);
    }
    const dv = asDouble();
    if (dv === null) return fail(`Invalid number '${raw}'.`);
    if (Math.abs(dv) > DOUBLE_MAX) {
      return fail(`Number '${raw}' is out of range for a double.`);
    }
    return pass({ literalType: "number", nbtType: "double" });
  }

  if (suffix.length === 1) {
    const ch = suffix;
    if (ch === "f" || ch === "F") {
      const dv = asDouble();
      if (dv === null) return fail(`Invalid number '${raw}'.`);
      if (Math.abs(dv) > FLOAT_MAX) {
        return fail(`Number '${raw}' is out of range for a float.`);
      }
      return pass({ literalType: "number", nbtType: "float" });
    }
    if (ch === "d" || ch === "D") {
      const dv = asDouble();
      if (dv === null) return fail(`Invalid number '${raw}'.`);
      if (Math.abs(dv) > DOUBLE_MAX) {
        return fail(`Number '${raw}' is out of range for a double.`);
      }
      return pass({ literalType: "number", nbtType: "double" });
    }
    if (TYPE_SUFFIXES.includes(ch)) {
      if (isFloat) {
        return fail(
          `Integer suffix '${ch}' cannot be used on a decimal number.`
        );
      }
      const value = BigInt(intDigits) * (negative ? -1n : 1n);
      const type = typeCharToType(ch);
      const rangeErr = checkIntRange(value, false, type);
      if (rangeErr) return rangeErr;
      return pass({ literalType: "number", nbtType: type });
    }
    if (SIGNEDNESS_SUFFIXES.includes(ch)) {
      return fail(
        `Signedness suffix '${ch}' must be followed by a data type suffix (b, s, i, or l).`
      );
    }
    return fail(`Invalid suffix '${suffix}'.`);
  }

  if (suffix.length === 2) {
    const a = suffix[0];
    const b = suffix[1];
    if (!SIGNEDNESS_SUFFIXES.includes(a))
      return fail(`Invalid suffix '${suffix}'.`);
    if (!TYPE_SUFFIXES.includes(b)) return fail(`Invalid suffix '${suffix}'.`);
    if (isFloat) {
      return fail(
        `Signedness suffix '${a}' cannot be used on a decimal number.`
      );
    }
    if ((a === "u" || a === "U") && negative) {
      return fail("Unsigned values cannot be negative.");
    }
    const value = BigInt(intDigits) * (negative ? -1n : 1n);
    const type = typeCharToType(b);
    const rangeErr = checkIntRange(value, a === "u" || a === "U", type);
    if (rangeErr) return rangeErr;
    return pass({ literalType: "number", nbtType: type });
  }

  return fail(`Invalid suffix '${suffix}'.`);
}

function classifyNumber(raw: string): ClassifyResult {
  const negative = raw[0] === "-";
  const rest = raw[0] === "-" || raw[0] === "+" ? raw.slice(1) : raw;

  if (/^0[xX]/.test(rest)) return parseRadixInteger(rest, 16, negative);
  if (/^0[bB]/.test(rest)) return parseRadixInteger(rest, 2, negative);
  return parseDecimal(raw, negative);
}

export function classifyLiteral(raw: string): ClassifyResult {
  if (raw === "true" || raw === "false") {
    return pass({ literalType: "boolean" });
  }

  const first = raw[0];
  const startsNumeric =
    first !== undefined &&
    (DIGIT.test(first) || first === "-" || first === "." || first === "+");

  if (!startsNumeric) return pass({ literalType: "string" });
  return classifyNumber(raw);
}
