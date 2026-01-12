import React, { useState } from 'react';
import { Spinner, Button, Modal } from "@heroui/react";
import { motion } from "framer-motion";
import { Plus } from 'lucide-react';
import { usePM2 } from '../hooks/usePM2';
import ProcessCard from './ProcessCard';
import { useDisclosure } from '../hooks/useDisclosure';

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1
    }
  }
};

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0 }
};

const Dashboard = () => {
  const { processes, loading, error, performAction, refetch } = usePM2(2000); // Faster polling: 2s instead of 3s
  const { isOpen, onOpen, onOpenChange, onClose } = useDisclosure();
  const [newProcessName, setNewProcessName] = useState('');
  const [startCommand, setStartCommand] = useState('');
  const [workingDir, setWorkingDir] = useState('');
  const [scriptMode, setScriptMode] = useState('cmd'); // 'cmd' or 'bash'
  const [isStarting, setIsStarting] = useState(false);

  const handleSelectDir = async () => {
    if (window.electron && window.electron.selectDirectory) {
      const path = await window.electron.selectDirectory();
      if (path) {
        setWorkingDir(path);
      }
    }
  };

  const handleStartProcess = async () => {
    if (!startCommand || !newProcessName) return;
    setIsStarting(true);
    
    // Process multiline commands
    // For CMD: join with &&
    // For Bash: keep newlines (will be written to .sh)
    let finalCommand = startCommand;
    if (scriptMode === 'cmd') {
      finalCommand = startCommand
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .join(' && ');
    } else {
      // Bash mode: just ensure clean newlines
      finalCommand = startCommand.trim();
    }

    try {
      if (window.electron && window.electron.startProcessWithCommand) {
        const initialProcessCount = processes.length;
        
        await window.electron.startProcessWithCommand({
          name: newProcessName,
          command: finalCommand,
          cwd: workingDir || undefined,
          mode: scriptMode
        });
        
        // Poll for new process with retry mechanism (max 5 seconds)
        let attempts = 0;
        const maxAttempts = 10;
        let processDetected = false;
        
        while (attempts < maxAttempts && !processDetected) {
          await new Promise(resolve => setTimeout(resolve, 500));
          await refetch();
          
          // Check if process count increased (simple detection)
          const currentList = await window.electron.getProcessList();
          if (currentList.length > initialProcessCount) {
            processDetected = true;
            break;
          }
          attempts++;
        }
        
        // Final refresh to ensure UI is up-to-date
        await refetch();
        
        onClose();
        setNewProcessName('');
        setStartCommand('');
        setWorkingDir('');
        setScriptMode('cmd');
      }
    } catch (err) {
      console.error("Failed to start process:", err);
      alert("Failed to start process: " + err);
    } finally {
      setIsStarting(false);
    }
  };

  const handleAction = async (action, processId) => {
    await performAction(action, processId);
    // Force additional refresh after action completes
    setTimeout(() => refetch(), 300);
  };

  if (loading && processes.length === 0) {
    return (
      <div className="flex justify-center items-center h-full w-full min-h-[500px]">
        <Spinner label="正在加载 PM2 进程..." color="primary" labelColor="primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex justify-center items-center h-full text-danger">
        <p>连接 PM2 失败: {error.message}</p>
        <p className="text-sm text-gray-500 mt-2">请确保 PM2 已在本地运行。</p>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">进程列表 ({processes.length})</h1>
        {/* Trigger Button handled manually via onPress={onOpen} */}
        <Button onPress={onOpen} color="primary" startContent={<Plus size={18} />}>
          添加任务
        </Button>
      </div>

      <motion.div 
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
      >
        {processes.map((proc) => (
          <motion.div key={proc.pm_id} variants={item}>
            <ProcessCard 
              process={proc} 
              onAction={handleAction} 
            />
          </motion.div>
        ))}
      </motion.div>
      {processes.length === 0 && (
        <div className="text-center text-gray-500 mt-10">
          暂无 PM2 进程。
        </div>
      )}

      {/* Add Process Modal (v3 API) */}
      <Modal>
        <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
          <Modal.Container>
            <Modal.Dialog className="bg-white rounded-xl shadow-xl">
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading className="text-lg font-bold">添加新任务</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <div className="flex flex-col gap-4 py-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-sm font-medium text-gray-700">任务名称</label>
                    <input
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                      placeholder="例如: my-python-app"
                      value={newProcessName}
                      onChange={(e) => setNewProcessName(e.target.value)}
                    />
                  </div>
                  
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                      <label className="text-sm font-medium text-gray-700">启动命令</label>
                      <div className="flex bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                        <button
                          onClick={() => setScriptMode('cmd')}
                          className={`px-3 py-0.5 text-xs font-medium rounded-md transition-all ${
                            scriptMode === 'cmd' 
                              ? 'bg-white text-gray-900 shadow-sm' 
                              : 'text-gray-500 hover:text-gray-700'
                          }`}
                        >
                          CMD / Batch
                        </button>
                        <button
                          onClick={() => setScriptMode('bash')}
                          className={`px-3 py-0.5 text-xs font-medium rounded-md transition-all ${
                            scriptMode === 'bash' 
                              ? 'bg-white text-blue-600 shadow-sm' 
                              : 'text-gray-500 hover:text-gray-700'
                          }`}
                        >
                          Bash / Shell
                        </button>
                      </div>
                    </div>
                    <textarea
                      className={`w-full h-32 px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 transition-all font-mono text-sm leading-relaxed ${
                        scriptMode === 'bash' 
                          ? 'bg-[#1e1e1e] text-blue-400 border-gray-700 focus:ring-blue-500' 
                          : 'bg-gray-900 text-green-400 border-gray-700 focus:ring-green-500'
                      }`}
                      placeholder={scriptMode === 'bash' 
                        ? `#!/bin/bash\nsource .venv/bin/activate\nuv run main.py`
                        : `@echo off\ncall .venv\\Scripts\\activate\nuv run main.py`
                      }
                      value={startCommand}
                      onChange={(e) => setStartCommand(e.target.value)}
                      spellCheck={false}
                    />
                    <p className="text-xs text-gray-500 flex justify-between">
                      <span>{scriptMode === 'cmd' ? '多行命令将使用 "&&" 连接' : '将作为 .sh 脚本运行 (需 Git Bash/WSL)'}</span>
                    </p>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-sm font-medium text-gray-700">工作目录（可选）</label>
                    <div className="flex gap-2">
                      <input 
                        className="flex-1 px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                        placeholder="留空则使用当前目录" 
                        value={workingDir}
                        onChange={(e) => setWorkingDir(e.target.value)}
                      />
                      <Button onPress={handleSelectDir} variant="flat">选择</Button>
                    </div>
                  </div>

                  <div className="text-xs text-gray-500 bg-gray-50 p-3 rounded-lg mt-2">
                    <p className="font-semibold mb-1">💡 示例:</p>
                    <ul className="space-y-1 ml-4 list-disc">
                      <li>Node.js: <code className="bg-white px-1 rounded">node server.js</code></li>
                      <li>Python (uv): <code className="bg-white px-1 rounded">uv run main.py</code></li>
                      <li>Python (直接): <code className="bg-white px-1 rounded">python app.py</code></li>
                      <li>npm: <code className="bg-white px-1 rounded">npm start</code></li>
                    </ul>
                  </div>
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button color="danger" variant="light" onPress={onClose}>
                  取消
                </Button>
                <Button color="primary" onPress={handleStartProcess} isLoading={isStarting}>
                  启动
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
};

export default Dashboard;
