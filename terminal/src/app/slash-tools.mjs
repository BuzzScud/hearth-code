// The slash commands of the hub's pages: /instructions (app-slash.mjs sends each its own).
export const TOOLS_COMMANDS = ['instructions'];

export function slashTools(self) {
  return async (cmd) => {
    switch (cmd) {
      case 'instructions': {
        const hub = self.openHub('instructions'); if (!hub) break;
        self.push({ type: 'note', text: `Instructions opened at ${hub.url} · saved changes apply to the next task`, tone: 'dim' });
        break;
      }
    }
  };
}
