// Where hearth code keeps its state on this Mac: ~/.hearth-code (HEARTH_CODE_HOME moves it for the app;
// these helpers name the real one).
import { homedir } from 'node:os';
import { join } from 'node:path';

export const STATE = '.hearth-code';
export const stateHome = (home = homedir()) => join(home, STATE);
// The one-file app the launcher builds and runs (~/.hearth-code/app/hearth-code).
export const installedApp = (path, home = homedir()) => path === join(home, STATE, 'app', 'hearth-code');
