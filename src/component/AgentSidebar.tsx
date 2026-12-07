'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, PanelRightOpen } from 'lucide-react';
import PromptInput from '@/component/PromptInput';
import { useAppStore } from '@/Store/store';

export interface AgentSidebarProps {
  isDark: boolean;
  isTouchDevice: boolean;
  isCollaborating?: boolean;
}

export default function AgentSidebar({
  isDark,
  isTouchDevice,
  isCollaborating = false,
}: AgentSidebarProps) {
  const isOpen = useAppStore((s) => s.isAgentSidebarOpen);
  const setIsOpen = useAppStore((s) => s.setIsAgentSidebarOpen);
  const isWorking = useAppStore((s) => s.agentState.isWorking);

  // Auto-collapse on narrow touch viewports so the drawing surface stays spacious
  useEffect(() => {
    if (isTouchDevice) {
      setIsOpen(false);
    }
  }, [isTouchDevice, setIsOpen]);

  const stopCanvasLeak = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const bottomOffsetClass = isCollaborating
    ? isTouchDevice
      ? 'bottom-20'
      : 'bottom-32'
    : isTouchDevice
      ? 'bottom-16'
      : 'bottom-16';

  return (
    <AnimatePresence mode="wait" initial={false}>
      {isOpen ? (
        <motion.aside
          key="agent-sidebar-open"
          aria-label="AI Canvas Agent sidebar"
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          onPointerDown={stopCanvasLeak}
          onPointerMove={stopCanvasLeak}
          onPointerUp={stopCanvasLeak}
          onWheel={stopCanvasLeak}
          className={`fixed ${
            isTouchDevice
              ? 'top-14 right-2 w-[calc(100vw-16px)] max-w-[340px]'
              : 'top-16 right-4 w-[340px]'
          } ${bottomOffsetClass} z-40`}
        >
          <PromptInput
            isDark={isDark}
            variant="sidebar"
            onCollapse={() => setIsOpen(false)}
          />
        </motion.aside>
      ) : (
        <motion.button
          key="agent-sidebar-collapsed"
          type="button"
          onClick={() => setIsOpen(true)}
          onPointerDown={stopCanvasLeak}
          onPointerMove={stopCanvasLeak}
          onPointerUp={stopCanvasLeak}
          initial={{ x: 60, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 60, opacity: 0 }}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          className={`fixed ${
            isTouchDevice ? 'top-14 right-2 px-2.5 py-2' : 'top-16 right-4 px-3 py-2'
          } z-40 rounded-xl border backdrop-blur-md shadow-lg flex items-center gap-2 select-none transition-colors ${
            isDark
              ? 'bg-zinc-900/95 border-zinc-800 text-zinc-200 hover:bg-zinc-800 shadow-black/40'
              : 'bg-white/95 border-zinc-200 text-zinc-800 hover:bg-zinc-50 shadow-zinc-300/30'
          }`}
          title="Open AI Canvas Agent (Ctrl+/)"
          aria-label="Open AI Canvas Agent sidebar"
        >
          <div className="relative flex items-center justify-center">
            <Sparkles size={14} className="text-blue-500" />
            {isWorking && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-blue-500 animate-ping" />
            )}
          </div>
          <span className="text-xs font-semibold tracking-wide">
            {isWorking ? 'Agent working...' : 'AI Agent'}
          </span>
          <PanelRightOpen size={14} className="text-zinc-400" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
