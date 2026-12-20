// A unique file name in the system temp folder (moved here 19 Dec 2026 so the same
// name pattern is not written out in several files): the tag says what the file is
// for (mcp, media, check), the process id and clock keep two runs apart, the random
// tail keeps two writes in one run apart. `tail` is what follows, dot and all: the
// extension (.png) or '' when the caller's ext already carries it. The name pattern
// is the one these files used before, so nothing that matches on it changes.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tmpFile = (tag, tail) => join(tmpdir(), `agentic-${tag}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${tail}`);