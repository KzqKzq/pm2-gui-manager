import { exec, spawn } from 'node:child_process';

// Helper to run PM2 commands via CLI
const runPM2Command = (command) => {
  return new Promise((resolve, reject) => {
    // Ensure we use a shell to pick up the PATH where pm2 is installed
    exec(`pm2 ${command}`, { encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error) {
        console.error(`PM2 Command Error (${command}):`, stderr || error.message);
        return reject(error);
      }
      resolve(stdout.trim());
    });
  });
};

export const connectPM2 = async () => {
  // Verify PM2 is installed and accessible
  try {
    await runPM2Command('-v');
    return true;
  } catch (e) {
    throw new Error('PM2 not found in PATH. Please install it globally (npm i -g pm2).');
  }
};

export const disconnectPM2 = () => {
  killLogStream();
};

export const getProcessList = async () => {
  try {
    const jsonStr = await runPM2Command('jlist');
    const list = JSON.parse(jsonStr);

    // Windows Compat: Inject stats manually if PM2 fails (missing wmic)
    // Only fetch if platform is win32
    if (process.platform === 'win32') {
      try {
        await injectWindowsStats(list);
      } catch (err) {
        // Silently fail or debug log
      }
    }

    return list;
  } catch (e) {
    console.error('Failed to parse PM2 list:', e);
    return [];
  }
};

/**
 * Fetch CPU/Mem stats via PowerShell for processes where PM2 returns 0/0
 * This bypasses the broken 'wmic' dependency in pm2's pidusage
 */
const injectWindowsStats = async (list) => {
  const pids = list
    .filter(p => p.pid && p.pm2_env.status === 'online')
    .map(p => p.pid);

  if (pids.length === 0) return;

  // 1. Try generic Get-Process (Fast, reliable for Memory, CPU is total time not %)
  // We use this as baseline so at least Memory shows up
  const basicScript = `
    $pids = @(${pids.join(',')})
    Get-Process -Id $pids -ErrorAction SilentlyContinue | 
    Select-Object Id, WorkingSet | 
    ConvertTo-Json -Compress
  `;

  try {
    const basicOutput = await runPowerShell(basicScript);
    if (basicOutput) {
      let stats = JSON.parse(basicOutput);
      if (!Array.isArray(stats)) stats = [stats];
      
      stats.forEach(s => {
        const proc = list.find(p => p.pid === s.Id);
        if (proc) {
          proc.monit = proc.monit || {};
          proc.monit.memory = s.WorkingSet; // Bytes
        }
      });
    }
  } catch (e) {
    // console.error("Basic stats failed", e);
  }

  // 2. Try PerfCounters for CPU % (Slower, might fail on some systems)
  const perfScript = `
    $pids = @(${pids.join(',')})
    Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -ErrorAction SilentlyContinue | 
    Where-Object { $pids -contains $_.IDProcess } | 
    Select-Object IDProcess, PercentProcessorTime | 
    ConvertTo-Json -Compress
  `;

  try {
    const perfOutput = await runPowerShell(perfScript);
    if (perfOutput) {
      let stats = JSON.parse(perfOutput);
      if (!Array.isArray(stats)) stats = [stats];
      
      stats.forEach(s => {
        const proc = list.find(p => p.pid === s.IDProcess);
        if (proc) {
          proc.monit = proc.monit || {};
          proc.monit.cpu = s.PercentProcessorTime;
        }
      });
    }
  } catch (e) {
    // console.error("Perf stats failed", e);
  }
};

const runPowerShell = (script) => {
  return new Promise((resolve) => {
    const ps = spawn('powershell', ['-NoProfile', '-Command', script], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    let output = '';
    ps.stdout.on('data', (data) => { output += data.toString(); });
    
    ps.on('close', (code) => {
      resolve(code === 0 ? output.trim() : null);
    });
    
    ps.on('error', () => resolve(null));
  });
};

export const executeAction = async (action, processId) => {
  const allowedActions = ['start', 'stop', 'restart', 'delete', 'reload'];
  if (!allowedActions.includes(action)) {
    throw new Error(`Invalid action: ${action}`);
  }
  return runPM2Command(`${action} ${processId}`);
};

// Log streaming management
let logChild = null;

export const startLogStream = (onLog, onErr) => {
  if (logChild) {
    killLogStream();
  }

  // "pm2 logs --raw" streams all logs
  logChild = spawn('pm2', ['logs', '--raw'], { 
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  logChild.stdout.on('data', (data) => {
    const lines = data.toString().split('\n');
    lines.forEach(line => {
      if (!line.trim()) return;
      // Parsing logic: Try to extract process name if possible, or default to system
      // With --raw, it is just the log.
      onLog({ 
        process: { name: 'unknown' },
        data: line 
      });
    });
  });

  logChild.stderr.on('data', (data) => {
    const lines = data.toString().split('\n');
    lines.forEach(line => {
      if (!line.trim()) return;
      onErr({ 
        process: { name: 'unknown' }, 
        data: line 
      });
    });
  });

  logChild.on('error', (err) => {
    console.error('Log stream error:', err);
  });
};

export const killLogStream = () => {
  if (logChild) {
    logChild.kill();
    logChild = null;
  }
};

export const getSystemStats = () => {
  return Promise.resolve({});
};
