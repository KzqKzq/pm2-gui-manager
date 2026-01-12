import React, { useState, useEffect, useMemo } from 'react';
import { Card, Chip, Button, Tooltip, Modal } from "@heroui/react";
import { Trash2, RotateCcw, Play, Square, Eye, Terminal } from 'lucide-react';
import { AreaChart, Area, ResponsiveContainer, YAxis } from 'recharts';
import { useDisclosure } from '../hooks/useDisclosure';
import { useNavigate } from 'react-router-dom';

const formatBytes = (bytes, decimals = 2) => {
  if (!+bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

const getStatusColor = (status) => {
  switch (status) {
    case 'online': return 'success';
    case 'stopping': 
    case 'stopped': return 'default';
    case 'errored': return 'danger';
    case 'launching': return 'warning';
    default: return 'default';
  }
};

const TinyChart = ({ data, color, dataKey }) => {
  // Safe default if data is empty or invalid
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return Array(20).fill({ [dataKey]: 0 });
    // Fill remaining spots if less than 20
    if (data.length < 20) {
      return [...Array(20 - data.length).fill({ [dataKey]: 0 }), ...data];
    }
    return data;
  }, [data, dataKey]);

  return (
    <div className="h-8 w-16">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData}>
          <defs>
            <linearGradient id={`gradient-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.3}/>
              <stop offset="95%" stopColor={color} stopOpacity={0}/>
            </linearGradient>
          </defs>
          <YAxis domain={[0, 'auto']} hide />
          <Area 
            type="monotone" 
            dataKey={dataKey} 
            stroke={color} 
            strokeWidth={1.5}
            fill={`url(#gradient-${dataKey})`} 
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

const ProcessCard = ({ process, onAction }) => {
  const { name, pm_id, pid, monit, pm2_env } = process;
  const status = pm2_env.status;
  const uptime = pm2_env.pm_uptime;
  const { isOpen, onOpen, onOpenChange, onClose } = useDisclosure();
  const { isOpen: isDetailOpen, onOpen: onDetailOpen, onOpenChange: onDetailOpenChange, onClose: onDetailClose } = useDisclosure();
  const navigate = useNavigate();
  
  // History state for charts
  const [history, setHistory] = useState([]);

  // Update history when monit data changes
  useEffect(() => {
    if (status !== 'online') {
      setHistory([]); // Reset on stop
      return;
    }

    setHistory(prev => {
      const point = {
        cpu: monit?.cpu || 0,
        memory: monit?.memory || 0,
        timestamp: Date.now()
      };
      
      const newHistory = [...prev, point];
      // Keep last 20 points
      if (newHistory.length > 20) {
        return newHistory.slice(newHistory.length - 20);
      }
      return newHistory;
    });
  }, [monit?.cpu, monit?.memory, status]);

  const handleDelete = () => {
    onAction('delete', pm_id);
    onClose();
  };

  const handleViewLogs = () => {
    // Navigate to logs page with process filter
    navigate('/logs', { state: { selectedProcessId: String(pm_id) } });
  };

  return (
    <>
      <Card className="w-full max-w-[350px] bg-white border border-gray-200 shadow-sm hover:shadow-md transition-shadow p-0 group">
        {/* Header */}
        <div className="flex flex-row justify-between items-center px-4 py-3 border-b border-gray-100 bg-gray-50/50">
          <div className="flex flex-col gap-0.5">
            <p className="text-base font-bold text-gray-900 tracking-tight truncate max-w-[150px]">{name}</p>
            <div className="flex items-center gap-2 text-xs font-mono text-gray-500">
              <span>ID: {pm_id}</span>
              <span className="w-1 h-1 rounded-full bg-gray-300"></span>
              <span>PID: {pid}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Chip 
              color={getStatusColor(status)} 
              variant="flat" 
              size="sm" 
              className="capitalize font-medium h-6"
            >
              {status}
            </Chip>
            <Tooltip content="删除任务" color="danger">
              <Button 
                isIconOnly 
                size="sm" 
                variant="light" 
                color="danger" 
                className="opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 min-w-6"
                onPress={onOpen}
              >
                <Trash2 size={14} />
              </Button>
            </Tooltip>
          </div>
        </div>
        
        {/* Body */}
        <div className="p-4">
          {/* Error Display for Failed Processes */}
          {status === 'errored' && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-start gap-2">
                <span className="text-red-600 font-semibold text-xs shrink-0">错误信息:</span>
                <div className="flex-1 text-xs text-red-700 font-mono break-all">
                  {pm2_env.pm_err_log_path && (
                    <Tooltip content="点击查看完整日志" placement="top">
                      <span className="cursor-help">
                        重启次数: {pm2_env.restart_time || 0} | 最后错误时间: {pm2_env.pm_err_time ? new Date(pm2_env.pm_err_time).toLocaleString() : 'N/A'}
                      </span>
                    </Tooltip>
                  )}
                  {!pm2_env.pm_err_log_path && (
                    <span>进程已崩溃，请检查日志页面获取详细信息</span>
                  )}
                </div>
              </div>
            </div>
          )}
          
          <div className="grid grid-cols-2 gap-y-4 gap-x-2">
            {/* Memory */}
            <div className="flex flex-col gap-1">
              <div className="flex justify-between items-center pr-2">
                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-semibold">内存</span>
                {status === 'online' && (
                  <TinyChart data={history} dataKey="memory" color="#8b5cf6" />
                )}
              </div>
              <span className="text-sm font-mono text-gray-700 font-medium bg-gray-100 p-1.5 rounded w-fit min-w-[80px]">
                {formatBytes(monit?.memory || 0)}
              </span>
            </div>
            {/* CPU */}
            <div className="flex flex-col gap-1">
              <div className="flex justify-between items-center pr-2">
                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-semibold">CPU</span>
                {status === 'online' && (
                  <TinyChart data={history} dataKey="cpu" color="#10b981" />
                )}
              </div>
              <span className="text-sm font-mono text-gray-700 font-medium bg-gray-100 p-1.5 rounded w-fit min-w-[80px]">
                {monit?.cpu || 0}%
              </span>
            </div>
            <div className="flex flex-col gap-1 col-span-2">
               <span className="text-[10px] uppercase tracking-wider text-gray-500 font-semibold">运行时间</span>
               <span className="text-sm font-mono text-gray-600">
                 {status === 'online' ? new Date(uptime).toLocaleString() : '-'}
               </span>
            </div>
          </div>
        </div>
        
        {/* Footer */}
        <div className="flex justify-between gap-2 px-4 py-3 border-t border-gray-100 bg-gray-50/30">
          <div className="flex gap-2">
            <Tooltip content="查看详情">
              <Button 
                isIconOnly
                size="sm" 
                color="default" 
                variant="flat" 
                onPress={onDetailOpen}
                className="font-medium bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
              >
                <Eye size={16} />
              </Button>
            </Tooltip>
            <Tooltip content="查看日志">
              <Button 
                isIconOnly
                size="sm" 
                color="primary" 
                variant="flat" 
                onPress={handleViewLogs}
                className="font-medium"
              >
                <Terminal size={16} />
              </Button>
            </Tooltip>
          </div>
          <div className="flex gap-2">
            <Tooltip content="停止">
              <Button 
                isIconOnly
                size="sm" 
                color="danger" 
                variant="flat" 
                onPress={() => onAction('stop', pm_id)}
                isDisabled={status === 'stopped'}
                className="font-medium"
              >
                <Square size={16} fill="currentColor" />
              </Button>
            </Tooltip>
            <Tooltip content="重启">
              <Button 
                isIconOnly
                size="sm" 
                color="warning" 
                variant="flat" 
                onPress={() => onAction('restart', pm_id)}
                className="font-medium"
              >
                <RotateCcw size={16} />
              </Button>
            </Tooltip>
            <Tooltip content="启动">
              <Button 
                isIconOnly
                size="sm" 
                color="success" 
                variant="solid" 
                onPress={() => onAction('start', pm_id)}
                isDisabled={status === 'online'}
                className="font-medium text-white shadow-sm"
              >
                <Play size={16} />
              </Button>
            </Tooltip>
          </div>
        </div>
      </Card>

      {/* Delete Confirmation Modal (v3 API) */}
      <Modal>
        <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
          <Modal.Container>
            <Modal.Dialog className="bg-white rounded-xl shadow-xl">
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading className="text-lg font-bold">确认删除</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <div className="py-2">
                  <p>您确定要删除进程 <strong>{name}</strong> (ID: {pm_id}) 吗？</p>
                  <p className="text-sm text-gray-500 mt-2">此操作将停止进程并将其从 PM2 列表中移除。</p>
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button color="default" variant="light" onPress={onClose}>
                  取消
                </Button>
                <Button color="danger" onPress={handleDelete}>
                  删除
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* Process Details Modal */}
      <Modal>
        <Modal.Backdrop isOpen={isDetailOpen} onOpenChange={onDetailOpenChange}>
          <Modal.Container>
            <Modal.Dialog className="bg-white rounded-xl shadow-xl max-w-2xl">
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading className="text-lg font-bold">进程详情</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <div className="space-y-4 py-2">
                  {/* Basic Info */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">进程名称</label>
                      <p className="mt-1 text-sm font-mono text-gray-900">{name}</p>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">状态</label>
                      <div className="mt-1">
                        <Chip color={getStatusColor(status)} variant="flat" size="sm" className="capitalize">
                          {status}
                        </Chip>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">PM2 ID</label>
                      <p className="mt-1 text-sm font-mono text-gray-900">{pm_id}</p>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">进程 PID</label>
                      <p className="mt-1 text-sm font-mono text-gray-900">{pid || 'N/A'}</p>
                    </div>
                  </div>

                  {/* Command & Environment */}
                  <div className="border-t border-gray-200 pt-4">
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">启动脚本</label>
                    <div className="mt-2 bg-gray-900 rounded-lg p-3 overflow-x-auto">
                      <code className="text-xs text-green-400 font-mono break-all">
                        {pm2_env.pm_exec_path || 'N/A'}
                      </code>
                    </div>
                  </div>

                  {pm2_env.args && pm2_env.args.length > 0 && (
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">启动参数</label>
                      <div className="mt-2 bg-gray-50 rounded-lg p-3">
                        <code className="text-xs text-gray-700 font-mono">
                          {pm2_env.args.join(' ')}
                        </code>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">工作目录</label>
                      <p className="mt-1 text-xs font-mono text-gray-700 break-all">{pm2_env.pm_cwd || 'N/A'}</p>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">解释器</label>
                      <p className="mt-1 text-xs font-mono text-gray-700">{pm2_env.exec_interpreter || 'node'}</p>
                    </div>
                  </div>

                  {/* Runtime Stats */}
                  <div className="border-t border-gray-200 pt-4">
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 block">运行统计</label>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="text-xs text-gray-500">重启次数</label>
                        <p className="mt-1 text-sm font-semibold text-gray-900">{pm2_env.restart_time || 0}</p>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">运行时长</label>
                        <p className="mt-1 text-sm font-semibold text-gray-900">
                          {status === 'online' && uptime ? new Date(uptime).toLocaleString() : '-'}
                        </p>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">版本号</label>
                        <p className="mt-1 text-sm font-semibold text-gray-900">{pm2_env.version || 'N/A'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Log Paths */}
                  <div className="border-t border-gray-200 pt-4">
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 block">日志路径</label>
                    <div className="space-y-2">
                      <div>
                        <label className="text-xs text-gray-500">标准输出</label>
                        <p className="mt-1 text-xs font-mono text-gray-700 break-all bg-gray-50 p-2 rounded">
                          {pm2_env.pm_out_log_path || 'N/A'}
                        </p>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500">错误输出</label>
                        <p className="mt-1 text-xs font-mono text-gray-700 break-all bg-gray-50 p-2 rounded">
                          {pm2_env.pm_err_log_path || 'N/A'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button color="primary" onPress={onDetailClose}>
                  关闭
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
};

export default ProcessCard;
