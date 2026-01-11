import React, { useState } from 'react';
import { Spinner, Button, Modal, Input, Form } from "@heroui/react";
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
  const { processes, loading, error, performAction, refetch } = usePM2();
  const { isOpen, onOpen, onOpenChange, onClose } = useDisclosure();
  const [newProcessName, setNewProcessName] = useState('');
  const [scriptPath, setScriptPath] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  const handleSelectFile = async () => {
    if (window.electron && window.electron.selectFile) {
      const path = await window.electron.selectFile();
      if (path) {
        setScriptPath(path);
        const filename = path.split('\\').pop().split('/').pop();
        if (!newProcessName) {
          setNewProcessName(filename);
        }
      }
    }
  };

  const handleStartProcess = async () => {
    if (!scriptPath || !newProcessName) return;
    setIsStarting(true);
    try {
      if (window.electron && window.electron.startProcess) {
        await window.electron.startProcess(scriptPath, newProcessName);
        await refetch();
        onClose();
        setNewProcessName('');
        setScriptPath('');
      }
    } catch (err) {
      console.error("Failed to start process:", err);
      alert("Failed to start process: " + err);
    } finally {
      setIsStarting(false);
    }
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
              onAction={performAction} 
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
                    <div className="flex gap-2">
                    <Input 
                      label="脚本路径" 
                      placeholder="选择脚本文件或输入路径..." 
                      value={scriptPath}
                      onValueChange={setScriptPath}
                      variant="bordered"
                      className="flex-1"
                    />
                    <Button onPress={handleSelectFile} variant="flat">选择</Button>
                  </div>
                  <Input
                    label="任务名称"
                    placeholder="输入任务名称"
                    variant="bordered"
                    value={newProcessName}
                    onValueChange={setNewProcessName}
                  />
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
