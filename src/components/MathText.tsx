import React from 'react';

interface MathTextProps {
  text: string;
}

const FRACTION_EXP_REGEX = /^([-−]?)\s*([0-9a-zA-Z]+)\s*\/\s*([0-9a-zA-Z]+)$/;
const UNICODE_SUP_REGEX = /^[⁰¹²³⁴⁵⁶⁷⁸⁹ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻⁿ⁻⁺]+/;
const MATH_ATOM_REGEX = /^[a-zA-Z0-9√.,]+/;
const PROSE_WORD_REGEX = /^[a-z]{2,}$/;

type MathToken =
  | {
      kind: 'paren';
      inner: string;
      exp?: string;
      unicodeSup?: string;
    }
  | {
      kind: 'atom';
      value: string;
      exp?: string;
      unicodeSup?: string;
    }
  | {
      kind: 'slash';
      raw: string;
    }
  | {
      kind: 'text';
      value: string;
    };

function consumeExponent(
  text: string,
  startIdx: number
): { exp?: string; unicodeSup?: string; nextIdx: number } {
  let idx = startIdx;
  let exp: string | undefined;
  let unicodeSup: string | undefined;

  if (idx < text.length && text[idx] === '^') {
    const afterCaret = idx + 1;
    if (afterCaret < text.length && text[afterCaret] === '(') {
      let depth = 1;
      let scan = afterCaret + 1;
      while (scan < text.length && depth > 0) {
        if (text[scan] === '(') depth += 1;
        else if (text[scan] === ')') depth -= 1;
        scan += 1;
      }
      if (depth === 0) {
        exp = text.slice(afterCaret + 1, scan - 1);
        idx = scan;
      }
    } else if (afterCaret < text.length) {
      const m = text.slice(afterCaret).match(/^([-−]?[a-zA-Z0-9]+)/);
      if (m) {
        exp = m[1];
        idx = afterCaret + m[1].length;
      }
    }
  }

  const uniMatch = text.slice(idx).match(UNICODE_SUP_REGEX);
  if (uniMatch) {
    unicodeSup = uniMatch[0];
    idx += uniMatch[0].length;
  }

  return { exp, unicodeSup, nextIdx: idx };
}

function tokenizeMath(text: string): MathToken[] {
  const tokens: MathToken[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const ch = text[cursor];

    // Parenthesized group (...)
    if (ch === '(') {
      let depth = 1;
      let scan = cursor + 1;
      while (scan < text.length && depth > 0) {
        if (text[scan] === '(') depth += 1;
        else if (text[scan] === ')') depth -= 1;
        scan += 1;
      }
      if (depth === 0) {
        const inner = text.slice(cursor + 1, scan - 1);
        const tail = consumeExponent(text, scan);
        tokens.push({
          kind: 'paren',
          inner,
          exp: tail.exp,
          unicodeSup: tail.unicodeSup,
        });
        cursor = tail.nextIdx;
        continue;
      }
    }

    // Slash with optional single spaces around it
    if (ch === '/' || (ch === ' ' && /^\s+\/\s*/.test(text.slice(cursor)))) {
      const slashMatch = text.slice(cursor).match(/^\s*\/\s*/);
      if (slashMatch) {
        tokens.push({ kind: 'slash', raw: slashMatch[0] });
        cursor += slashMatch[0].length;
        continue;
      }
    }

    // Math atom (numbers, variables, roots, decimals)
    const atomMatch = text.slice(cursor).match(MATH_ATOM_REGEX);
    if (atomMatch) {
      const value = atomMatch[0];
      const tail = consumeExponent(text, cursor + value.length);
      tokens.push({
        kind: 'atom',
        value,
        exp: tail.exp,
        unicodeSup: tail.unicodeSup,
      });
      cursor = tail.nextIdx;
      continue;
    }

    // Plain text / operators / spaces
    const last = tokens[tokens.length - 1];
    if (last && last.kind === 'text') {
      last.value += ch;
    } else {
      tokens.push({ kind: 'text', value: ch });
    }
    cursor += 1;
  }

  return tokens;
}

function isFractionSideEligible(token: MathToken | undefined): boolean {
  if (!token) return false;
  return token.kind === 'paren' || token.kind === 'atom';
}

function isProseUnitSlash(left: MathToken, right: MathToken): boolean {
  if (
    left.kind === 'atom' &&
    right.kind === 'atom' &&
    !left.exp &&
    !left.unicodeSup &&
    !right.exp &&
    !right.unicodeSup
  ) {
    if (PROSE_WORD_REGEX.test(left.value) || PROSE_WORD_REGEX.test(right.value)) {
      return true;
    }
  }
  return false;
}

function renderExponentNode(exp: string, key: string): React.ReactNode {
  const trimmed = exp.trim();
  const fracMatch = trimmed.match(FRACTION_EXP_REGEX);

  if (fracMatch) {
    const [, rawSign, num, den] = fracMatch;
    const sign = rawSign === '-' ? '−' : rawSign;
    return (
      <sup
        key={key}
        className="inline-flex items-center gap-[1px] align-super text-[0.66em] font-semibold leading-none ml-[1px] -translate-y-[0.12em]"
      >
        {sign && <span className="leading-none">{sign}</span>}
        <span className="inline-flex flex-col items-center leading-[0.95]">
          <span className="border-b border-current px-[2px] pb-[1px]">{num}</span>
          <span className="pt-[1px]">{den}</span>
        </span>
      </sup>
    );
  }

  return (
    <sup
      key={key}
      className="text-[0.72em] font-semibold leading-none align-super ml-[0.5px]"
    >
      <MathText text={trimmed} />
    </sup>
  );
}

function renderToken(
  token: MathToken,
  key: string,
  stripOuterParensIfSimple: boolean
): React.ReactNode {
  if (token.kind === 'text') {
    return <React.Fragment key={key}>{token.value}</React.Fragment>;
  }
  if (token.kind === 'slash') {
    return <React.Fragment key={key}>{token.raw}</React.Fragment>;
  }
  if (token.kind === 'atom') {
    return (
      <React.Fragment key={key}>
        {token.value}
        {token.exp !== undefined && renderExponentNode(token.exp, `${key}-exp`)}
        {token.unicodeSup}
      </React.Fragment>
    );
  }

  const hasExponent = Boolean(token.exp !== undefined || token.unicodeSup);
  const innerNode = <MathText text={token.inner} />;

  if (stripOuterParensIfSimple && !hasExponent) {
    return <React.Fragment key={key}>{innerNode}</React.Fragment>;
  }

  return (
    <React.Fragment key={key}>
      ({innerNode})
      {token.exp !== undefined && renderExponentNode(token.exp, `${key}-exp`)}
      {token.unicodeSup}
    </React.Fragment>
  );
}

export const MathText: React.FC<MathTextProps> = ({ text }) => {
  if (!text || (!text.includes('^') && !text.includes('/'))) {
    return <>{text}</>;
  }

  const tokens = tokenizeMath(text);
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const prev = tokens[i - 1];
    const curr = tokens[i];
    const next = tokens[i + 1];

    if (
      curr.kind === 'slash' &&
      isFractionSideEligible(prev) &&
      isFractionSideEligible(next) &&
      !isProseUnitSlash(prev, next)
    ) {
      // Remove the left operand already pushed into nodes
      nodes.pop();

      nodes.push(
        <span
          key={`frac-${i}`}
          className="inline-flex flex-col items-center align-middle mx-[2px] text-[0.84em] leading-[1.08] font-medium"
        >
          <span className="border-b border-current px-[4px] pb-[1px]">
            {renderToken(prev, `frac-${i}-num`, true)}
          </span>
          <span className="px-[4px] pt-[1px]">
            {renderToken(next, `frac-${i}-den`, true)}
          </span>
        </span>
      );

      i += 1; // Skip `next`, since it was rendered as denominator
      continue;
    }

    nodes.push(renderToken(curr, `tok-${i}`, false));
  }

  return <>{nodes}</>;
};
