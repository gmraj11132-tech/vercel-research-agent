import net from 'node:net';

export interface ExtractedPageContent {
  title: string;
  description: string;
  headings: string[];
  excerpt: string;
  contentLength: number;
}

export interface NumericStatsSummary {
  count: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  percentChangeFirstToLast: number | null;
}

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (normalized.startsWith('fe80:')) return true;
  if (normalized.startsWith('::ffff:')) {
    return isPrivateIpv4(normalized.slice('::ffff:'.length));
  }
  return false;
}

/**
 * Validate that a user- or model-supplied URL targets a public HTTP(S) host,
 * blocking loopback, link-local metadata endpoints, and private network ranges.
 */
export function assertPublicHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}"; only http and https are allowed.`);
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host || PRIVATE_HOSTNAME_PATTERNS.some((re) => re.test(host))) {
    throw new Error(`Refusing non-public hostname "${host}".`);
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4 && isPrivateIpv4(host)) {
    throw new Error(`Refusing private or reserved IPv4 address "${host}".`);
  }
  if (ipVersion === 6 && isPrivateIpv6(host)) {
    throw new Error(`Refusing private or reserved IPv6 address "${host}".`);
  }

  return parsed;
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

function stripTags(htmlFragment: string): string {
  return decodeHtmlEntities(htmlFragment.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract readable metadata, top headings, and normalized body excerpt from HTML.
 */
export function extractReadableHtml(html: string, maxChars = 6000): ExtractedPageContent {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : '';

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i) ??
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i);
  const description = descMatch ? decodeHtmlEntities(descMatch[1]).trim() : '';

  const headings: string[] = [];
  const headingMatches = html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi);
  for (const match of headingMatches) {
    const clean = stripTags(match[1]);
    if (clean && !headings.includes(clean)) {
      headings.push(clean);
      if (headings.length >= 10) break;
    }
  }

  const cleanedBody = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

  const plainText = stripTags(cleanedBody);
  const excerpt =
    plainText.length > maxChars
      ? `${plainText.slice(0, maxChars).trimEnd()}... [truncated]`
      : plainText;

  return {
    title,
    description,
    headings,
    excerpt,
    contentLength: plainText.length,
  };
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < input.length && /[0-9._eE+-]/.test(input[i])) {
        const curr = input[i];
        if ((curr === '+' || curr === '-') && !/[eE]$/.test(numStr)) break;
        numStr += curr;
        i++;
      }
      const value = Number(numStr.replaceAll('_', ''));
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid numeric literal "${numStr}"`);
      }
      tokens.push({ type: 'num', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        ident += input[i];
        i++;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression`);
  }
  return tokens;
}

const MATH_FUNCTIONS: Record<string, (args: number[]) => number> = {
  abs: ([x]) => Math.abs(x),
  sqrt: ([x]) => Math.sqrt(x),
  round: ([x, d = 0]) => {
    const factor = 10 ** d;
    return Math.round(x * factor) / factor;
  },
  min: (args) => Math.min(...args),
  max: (args) => Math.max(...args),
  sum: (args) => args.reduce((acc, n) => acc + n, 0),
  avg: (args) => args.reduce((acc, n) => acc + n, 0) / args.length,
  pctchange: ([fromVal, toVal]) => ((toVal - fromVal) / fromVal) * 100,
};

/**
 * Safely evaluate arithmetic and analytical expressions without dynamic code execution.
 */
export function evaluateMathExpression(expression: string): number {
  const tokens = tokenizeMath(expression);
  if (tokens.length === 0) {
    throw new Error('Expression cannot be empty');
  }
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];
  const peekIsOp = (...ops: string[]): boolean => {
    const tok = peek();
    return tok?.type === 'op' && ops.includes(tok.value);
  };
  const peekIsParen = (ch: '(' | ')'): boolean => {
    const tok = peek();
    return tok?.type === 'paren' && tok.value === ch;
  };

  function parseExpression(): number {
    let left = parseTerm();
    while (peekIsOp('+', '-')) {
      const op = consume() as Extract<Token, { type: 'op' }>;
      const right = parseTerm();
      left = op.value === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peekIsOp('*', '/', '%')) {
      const op = consume() as Extract<Token, { type: 'op' }>;
      const right = parsePower();
      if ((op.value === '/' || op.value === '%') && right === 0) {
        throw new Error('Division by zero');
      }
      if (op.value === '*') left *= right;
      else if (op.value === '/') left /= right;
      else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peekIsOp('^')) {
      consume();
      const exponent = parsePower();
      return base ** exponent;
    }
    return base;
  }

  function parseUnary(): number {
    if (peekIsOp('+', '-')) {
      const op = consume() as Extract<Token, { type: 'op' }>;
      const operand = parseUnary();
      return op.value === '-' ? -operand : operand;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = consume();
    if (!tok) {
      throw new Error('Unexpected end of expression');
    }
    if (tok.type === 'num') {
      return tok.value;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      const value = parseExpression();
      const closing = consume();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new Error('Mismatched parentheses');
      }
      return value;
    }
    if (tok.type === 'ident') {
      if (tok.value === 'pi') return Math.PI;
      if (tok.value === 'e') return Math.E;
      const fn = MATH_FUNCTIONS[tok.value];
      if (!fn) {
        throw new Error(`Unsupported function "${tok.value}"`);
      }
      const open = consume();
      if (!open || open.type !== 'paren' || open.value !== '(') {
        throw new Error(`Expected "(" after function "${tok.value}"`);
      }
      const args: number[] = [];
      if (!peekIsParen(')')) {
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
      }
      const close = consume();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error(`Expected ")" closing function "${tok.value}"`);
      }
      if (args.length === 0) {
        throw new Error(`Function "${tok.value}" requires at least one argument`);
      }
      return fn(args);
    }
    throw new Error('Unexpected token in expression');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Expression evaluated to a non-finite value');
  }
  return result;
}

/**
 * Compute summary statistics for an ordered numeric series.
 */
export function computeNumericStats(values: number[]): NumericStatsSummary {
  if (values.length === 0) {
    throw new Error('At least one numeric value is required');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / values.length;
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance =
    values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const first = values[0];
  const last = values[values.length - 1];
  const percentChangeFirstToLast =
    values.length >= 2 && first !== 0
      ? Number((((last - first) / Math.abs(first)) * 100).toFixed(2))
      : null;

  return {
    count: values.length,
    sum: Number(sum.toFixed(6)),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: Number(mean.toFixed(6)),
    median: Number(median.toFixed(6)),
    stdDev: Number(Math.sqrt(variance).toFixed(6)),
    percentChangeFirstToLast,
  };
}
