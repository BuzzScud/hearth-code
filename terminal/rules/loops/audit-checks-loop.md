# Audit checks loop
Watches the checks audit loop on the Mac: reads its battery results and names any red.

- Kind: task
- Every: 1h
- Until: no limit
- Mode: ask
- Picture: READ the results › NAME any red › FIND the log tail › TELL you

## Each run
Read ~/.looper/checks-state/status.json. Say: how many cycles it has done, how many green checks, and how many red. If any check is red, read the tail of its log in checks-state/report.md and name the failing check and its last lines. If the loop is stopped, say so and give the restart command (launchctl bootstrap gui/501 ~/.looper/net.hearth.audit-loops.plist). Change nothing. If the status file is not there, say there are no audit loops on this machine and end. End with LOOP DONE if everything is green and the loop is running.
