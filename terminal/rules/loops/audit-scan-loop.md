# Audit scan loop
Watches the scan audit loop on the Mac: reads its report and names anything new it found.

- Kind: task
- Every: 2h
- Until: no limit
- Mode: ask
- Picture: READ the report › NAME new hits › FIND where they are › TELL you

## Each run
Read ~/.looper/scan-state/report.md. Say: how many cycles it has done, how many files it has scanned, and what is under "New since the last report". If there are new hits, name each one with its file and line. If the loop is stopped, say so and give the restart command (launchctl bootstrap gui/501 ~/.looper/net.hearth.audit-loops.plist). Change nothing. If the status file is not there, say there are no audit loops on this machine and end. End with LOOP DONE if nothing is new and the loop is running.
