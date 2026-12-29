# Part 2 · The model

hearth, the service hearth code runs on: where it is, your key, the check that it answers, and the model list.

| | |
|---|---|
| `index.mjs` | The one file the terminal imports. This part in turn imports the terminal only through `../terminal/index.mjs`. |
| `registry.mjs` | Where hearth code keeps its state on this Mac (`~/.hearth-code`; `HEARTH_CODE_HOME` moves it), and how a model is asked to think at each effort. |
| `runtime/remote.mjs` | hearth: its address (`HEARTH_ADDRESS`), its models (`MODELS`, `DEFAULT_MODEL`), your key in the Keychain, the check Connect runs (`probe`), and the connection the app uses (`connectRemote`). |
| `runtime/ollama.mjs` | What hearth's door says of its model in Ollama's own calls (`/api/show`, `/api/ps`): what it can do, the window it holds, whether it is loaded. |
| `test/` | Unit tests of this part. |

A stand-in server (HEARTH_CODE_DEV_URL) (an OpenAI-compatible or llama.cpp server) goes through the same client:
that is how the tests run the app without reaching hearth.
