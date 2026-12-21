# Audit test loop
Watches the test audit loop on the Mac: reads its status, names anything new, and says if it has stopped.

- Kind: task
- Every: 30m
- Until: no limit
- Mode: ask
- Picture: READ the status › NAME what is new › FIND stopped loops › TELL you

## Each run
Read ~/.looper/audit-state/status.json. Say: what pass it is on, how many real findings it has, how many fixes it saved, and whether it is running or stopped. If the activity line says "stopped" and the launchd job net.hearth.audit-loops should be running, say so and give the command to restart it (launchctl bootstrap gui/501 ~/.looper/net.hearth.audit-loops.plist). If audit-state/digest.md has findings under "New since the last digest", name them. Change nothing. If the status file is not there, say there are no audit loops on this machine and end. End with LOOP DONE if nothing is new and the loop is running.
