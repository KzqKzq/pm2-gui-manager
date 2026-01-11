import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';

const Layout = () => {
  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      {/* Window Drag Region */}
      <div className="fixed top-0 left-0 right-0 h-8 z-50 drag-region" />
      
      <Sidebar />
      <main className="flex-1 overflow-auto bg-gray-50 relative pt-10">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-50/30 to-purple-50/30 pointer-events-none" />
        <div className="relative z-10 h-full">
           <Outlet />
        </div>
      </main>
    </div>
  );
};

export default Layout;
