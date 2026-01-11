import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Terminal } from 'lucide-react';
import { Card } from "@heroui/react";

const Sidebar = () => {
  const location = useLocation();
  const menuItems = [
    { name: '仪表盘', path: '/', icon: <LayoutDashboard size={20} /> },
    { name: '日志', path: '/logs', icon: <Terminal size={20} /> },
  ];

  return (
    <Card className="h-full w-64 rounded-none border-r border-gray-200 bg-white min-h-screen flex flex-col p-0">
      {/* Draggable Header Area */}
      <div className="p-6 border-b border-gray-100" style={{ WebkitAppRegion: 'drag' }}>
        <h1 className="text-xl font-bold text-gray-900 tracking-wide flex items-center gap-2 select-none">
          <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center text-primary-600">
            <Terminal size={18} strokeWidth={3} />
          </div>
          <span>PM2 <span className="text-gray-400 font-normal">管理器</span></span>
        </h1>
      </div>
      
      <nav className="flex-1 p-4 space-y-1">
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 group ${
                isActive 
                  ? 'bg-primary-50 text-primary-700 font-medium' 
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              {React.cloneElement(item.icon, { 
                className: isActive ? "text-primary-600" : "text-gray-400 group-hover:text-gray-600" 
              })}
              <span className="font-medium text-sm">{item.name}</span>
            </Link>
          );
        })}
      </nav>
      
      <div className="p-4 border-t border-gray-100 bg-gray-50/50">
        <div className="text-[10px] text-gray-400 text-center font-mono w-full">
          v1.0.0
        </div>
      </div>
    </Card>
  );
};

export default Sidebar;
