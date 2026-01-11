import React, { useState, useEffect, useRef } from 'react';
import { Card, Button, Select, ListBox } from "@heroui/react";
import { Terminal, Trash2, Pause, Play, ChevronDown } from 'lucide-react';
import { usePM2 } from '../hooks/usePM2';

const LogViewer = () => {
  const [logs, setLogs] = useState([]);
  const [isPaused, setIsPaused] = useState(false);
  const logsEndRef = useRef(null);
  const { processes } = usePM2(10000); 
  const [selectedProcessId, setSelectedProcessId] = useState('all');

  useEffect(() => {
    // Setup log listener
    const cleanup = window.electron?.onLog((logEntry) => {
      if (isPaused) return;
      
      const processId = logEntry.data.process?.pm_id;
      
      if (selectedProcessId !== 'all' && processId !== Number(selectedProcessId)) {
        return;
      }

      setLogs(prev => {
        const newLogs = [...prev, { 
          id: Date.now() + Math.random(), 
          timestamp: new Date(),
          ...logEntry 
        }];
        return newLogs.slice(-1000); 
      });
    });

    return () => {
      if (cleanup) cleanup();
    };
  }, [selectedProcessId, isPaused]);

  useEffect(() => {
    if (!isPaused && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isPaused]);

  const clearLogs = () => setLogs([]);
  const togglePause = () => setIsPaused(!isPaused);

  return (
    <div className="p-6 h-full flex flex-col bg-gray-50">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
          <div className="p-2 bg-white border border-gray-200 rounded-lg text-primary-600 shadow-sm">
            <Terminal size={24} />
          </div>
          日志
        </h1>
        <div className="flex items-center gap-3">
           <Select 
            className="w-56" 
            placeholder="选择进程"
            selectedKeys={[selectedProcessId]}
            onSelectionChange={(keys) => {
                const key = Array.from(keys)[0];
                if (key) setSelectedProcessId(String(key));
            }}
          >
            <Select.Trigger className="bg-white border border-gray-200 text-gray-900 shadow-sm data-[hover=true]:bg-gray-50">
                <Select.Value className="text-gray-900 font-medium" />
                <Select.Indicator>
                    <ChevronDown className="text-gray-400" />
                </Select.Indicator>
            </Select.Trigger>
            <Select.Popover className="bg-white border border-gray-200 shadow-lg rounded-xl">
                <ListBox 
                    selectionMode="single" 
                    onAction={(key) => setSelectedProcessId(String(key))}
                    className="text-gray-700"
                    itemClasses={{
                        base: "text-gray-600 data-[hover=true]:bg-gray-100 data-[hover=true]:text-gray-900",
                        selected: "bg-primary-50 text-primary-700 font-medium"
                    }}
                >
                    <ListBox.Item key="all" textValue="所有进程">所有进程</ListBox.Item>
                    {processes.map(p => (
                        <ListBox.Item key={String(p.pm_id)} textValue={p.name}>
                            {p.name}
                        </ListBox.Item>
                    ))}
                </ListBox>
            </Select.Popover>
          </Select>
          
          <Button isIconOnly size="sm" variant="flat" onPress={togglePause} className={isPaused ? "bg-yellow-100 text-yellow-700" : "bg-white border border-gray-200 text-gray-500 shadow-sm hover:bg-gray-50"}>
            {isPaused ? <Play size={18} /> : <Pause size={18} />}
          </Button>
          <Button isIconOnly size="sm" color="danger" variant="flat" onPress={clearLogs} className="bg-red-50 text-red-600 hover:bg-red-100">
            <Trash2 size={18} />
          </Button>
        </div>
      </div>

      <Card className="flex-1 bg-[#1e1e1e] border border-gray-300 overflow-hidden p-0 shadow-sm">
        {/* Note: Keeping log terminal dark for better readability of code/logs */}
        <div className="p-0 font-mono text-sm overflow-auto custom-scrollbar h-full bg-[#1e1e1e]">
          <div className="p-4 space-y-1">
            {logs.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-zinc-600 pt-20">
                    <Terminal size={48} className="mb-4 opacity-20" />
                    <p>暂无日志显示...</p>
                </div>
            )}
            {logs.map(log => (
              <div key={log.id} className="flex gap-3 hover:bg-white/5 px-2 py-1 rounded transition-colors group">
                <span className="text-zinc-500 shrink-0 select-none text-xs pt-0.5 font-medium group-hover:text-zinc-400">
                  {log.timestamp.toLocaleTimeString()}
                </span>
                <span className={`shrink-0 w-24 truncate font-bold select-none text-xs pt-0.5 ${
                  log.data.process ? 'text-blue-400' : 'text-zinc-500'
                }`}>
                  {log.data.process?.name || 'System'}
                </span>
                <span className={`break-all font-medium ${
                  log.type === 'err' ? 'text-red-400' : 'text-gray-300'
                }`}>
                  {typeof log.data.data === 'string' ? log.data.data : JSON.stringify(log.data.data)}
                </span>
              </div>
            ))}
            <div ref={logsEndRef} />
          </div>
        </div>
      </Card>
    </div>
  );
};

export default LogViewer;
