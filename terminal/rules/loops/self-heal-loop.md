# Self-heal loop
Watches the self-heal loop on the Mac: reads its status, names anything new it learned, and says if it has stopped.

- Kind: task
- Every: 1h
- Until: no limit
- Mode: ask
- Picture: READ the status › NAME what is new › FIND stopped loops › TELL you

## Each run
Read ~/looper/self-state/status.json. Say: what pass it is on, how many findings it has, how many fixes or lessons it saved, and whether it is running or stopped. If the status line says "stopped" and the launchd job net.hearth.self-loop should be running, say so and give the command to restart it (launchctl bootstrap gui/501 ~/looper/net.hearth.self-loop.plist). If self-state/lessons.md holds a new lesson since the last look, name it. Change nothing. If the status file is not there, say there is no self-heal loop on this machine and end. End with LOOP DONE if nothing is new and the loop is running.