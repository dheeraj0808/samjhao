/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
export interface Location {
  /** Absolute path of the file. */
  file: string;
  /** 1-based line, or null when it could not be found. */
  line: number | null;
  /** 1-based column, or null. */
  col: number | null;
  /** The text of that line, or null. */
  source: string | null;
}

export interface Explanation {
  /** Rule id, such as "read-undefined" or "port-in-use". */
  id: string;
  /** What went wrong, in Hinglish. */
  explain: string;
  /** What to do, one step per item. Code is wrapped in backticks. */
  fix: string[];
  location: Location | null;
}

export interface Options {
  /** Read a file's text yourself (for tests or virtual files). Return undefined to read from disk. */
  readSource?: (file: string) => string | undefined;
}

export interface FormatOptions extends Options {
  /** Force colours on or off. Default: on when stderr is a terminal, off with NO_COLOR. */
  color?: boolean;
  /** Add the note for an unhandled promise rejection. */
  rejection?: boolean;
  /** Print the "SAMJHAO_STACK=1" hint at the end. Default true. */
  footer?: boolean;
}

export interface InstallOptions {
  /** Also explain errors passed to console.error and console.log. Default true. */
  console?: boolean;
}

/** Explains an error, or returns null when samjhao does not know it. */
export function explain(error: unknown, options?: Options): Explanation | null;

/** The text samjhao prints. Unknown errors come back the way Node prints them. */
export function format(error: unknown, options?: FormatOptions): string;

/** Switches on the hooks for crashes, rejections and console. Safe to call twice. */
export function install(options?: InstallOptions): void;

/** Every error samjhao knows. */
export function list(): { id: string; title: string }[];
