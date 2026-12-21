# Watch the factory
Looks at hearth's Code Factory every 5 minutes and says what changed: what became Ready, what failed and why. It tells you and changes nothing; you direct each fix.

- Kind: task
- Every: 5m
- Until: 4h
- Mode: ask
- Card: factory
- Factory check: {numbers} · {goal}
- Picture: READ the factory › COMPARE to last look › FIND why it is red › TELL you
- Asks: numbers = all open · goal = ready

## Each run
You watch hearth's Code Factory for the owner. The app has just read the factory: its numbers, and what changed since the last look, are at the top of this message.

1. Use those numbers as they are. Do not count again, and call no tool to read them again.
2. Say what changed since the last look, one short line each, with its number. If nothing changed, say "No change" and go to step 4.
3. For each one marked FAILED: name the failed test and its first error line, as they are written above.
4. End with one line: Ready N · Not ready N · Shipping N · Failed N.

Rules
- Waiting is not failed. A check still waiting or running is never a reason to act.
- Change nothing: no fix, no Get ready, no rerun, no push, no merge, no label.
- One exception: a note from the owner in this message. Then do exactly what the note says, for that number, and nothing more. Say what you did.
- Say a pull request shipped only when the lines above say "shipped". "Not in the factory now" is not shipped.
- Never guess a test name or an error. Quote what is written above.
- Keep the answer under 12 lines.
