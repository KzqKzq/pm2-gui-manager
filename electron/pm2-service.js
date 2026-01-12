import { exec, spawn } from 'node:child_process';
import os from 'node:os';

// CPU Calculation State
const cpuHistory = new Map(); // pid -> { timestamp, cpuTime }
const CPU_CORES = os.cpus().length;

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
 * Robust CPU/Mem stats for Windows using Get-Process and JS-side differential calculation
 */
const injectWindowsStats = async (list) => {
  const pids = list
    .filter(p => p.pid && p.pm2_env.status === 'online')
    .map(p => p.pid);

  if (pids.length === 0) return;

  // Get-Process returns:
  // - WorkingSet (Memory in bytes)
  // - TotalProcessorTime.TotalSeconds (More reliable than CPU property)
  const script = `
    $pids = @(${pids.join(',')})
    Get-Process -Id $pids -ErrorAction SilentlyContinue | 
    ForEach-Object {
      [PSCustomObject]@{
        Id = $_.Id
        WorkingSet = $_.WorkingSet64
        CpuSeconds = if ($_.TotalProcessorTime) { $_.TotalProcessorTime.TotalSeconds } else { 0 }
      }
    } | ConvertTo-Json -Compress
  `;

  try {
    const output = await runPowerShell(script);
    if (!output) return;

    let stats = JSON.parse(output);
    if (!Array.isArray(stats)) stats = [stats];

    const now = Date.now();

    stats.forEach(s => {
      const proc = list.find(p => p.pid === s.Id);
      if (!proc) return;

      // 1. Memory is direct
      proc.monit = proc.monit || {};
      proc.monit.memory = s.WorkingSet;

      // 2. CPU Calculation (Differential)
      // s.CpuSeconds is total accumulated CPU seconds since process start
      const cpuTotalSeconds = s.CpuSeconds || 0;
      
      if (cpuHistory.has(s.Id)) {
        const last = cpuHistory.get(s.Id);
        const timeDelta = (now - last.timestamp) / 1000; // seconds
        const cpuDelta = cpuTotalSeconds - last.cpuTime; // seconds
        
        if (timeDelta > 0 && cpuDelta >= 0) {
          // Usage % = (CPU Time Used / Wall Time Passed) / Cores * 100
          // Multiplying by 100 for percentage
          let usage = (cpuDelta / timeDelta / CPU_CORES) * 100;
          
          // Clamp & Round
          usage = Math.min(100, Math.max(0, usage));
          proc.monit.cpu = Number(usage.toFixed(1));
        } else {
          proc.monit.cpu = 0;
        }
      } else {
        // First run, can't calculate delta yet. Assume 0 or keep existing.
        proc.monit.cpu = 0;
      }

      // Update history
      cpuHistory.set(s.Id, { timestamp: now, cpuTime: cpuTotalSeconds });
    });
    
    // Cleanup old PIDs from history
    for (const pid of cpuHistory.keys()) {
      if (!pids.includes(pid)) {
        cpuHistory.delete(pid);
      }
    }

  } catch (e) {
    // console.error("Windows stats injection failed", e);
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

  // Use "pm2 logs" without --raw to get process name prefix
  // Format: "PM2-ID|app-name | message"
  logChild = spawn('pm2', ['logs'], { 
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  // Helper function to strip ANSI color codes
  const stripAnsi = (str) => {
    // Remove actual ANSI escape sequences (ESC[...m)
    return str.replace(/\x1b\[[0-9;]*m/g, '');
  };

  const parseLogLine = (line) => {
    if (!line.trim()) return null;
    
    // Strip ANSI color codes before parsing
    const cleanLine = stripAnsi(line).trim();
    
    // PM2 default format: "ID|name | message"
    // Example: "10|test-logger  | [INFO] Log message..."
    const pipeMatch = cleanLine.match(/^(\d+)\|\s*([^\|]+?)\s*\|\s*(.*)$/);
    if (pipeMatch) {
      return {
        process: { 
          name: pipeMatch[2].trim(),
          pm_id: parseInt(pipeMatch[1], 10)
        },
        data: pipeMatch[3],
        type: 'out'
      };
    }

    // PM2 system logs: "PM2 | message"
    const pm2Match = cleanLine.match(/^PM2\s*\|\s*(.*)$/);
    if (pm2Match) {
      return {
        process: { name: 'PM2', pm_id: null },
        data: pm2Match[1],
        type: 'out'
      };
    }
    
    // Fallback: system message or unparseable
    return {
      process: { name: 'system', pm_id: null },
      data: cleanLine,
      type: 'out'
    };
  };

  logChild.stdout.on('data', (data) => {
    const lines = data.toString().split('\n');
    lines.forEach(line => {
      const parsed = parseLogLine(line);
      if (parsed) {
        onLog(parsed);
      }
    });
  });

  logChild.stderr.on('data', (data) => {
    const lines = data.toString().split('\n');
    lines.forEach(line => {
      const parsed = parseLogLine(line);
      if (parsed) {
        onErr({ ...parsed, type: 'err' });
      }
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
