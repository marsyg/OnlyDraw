import { describe, it, expect, beforeEach } from 'vitest';
import { useAppStore } from './store';
import { KEYBINDINGS } from '@/lib/keybindings';

describe('Agent Sidebar state and keybinding', () => {
  beforeEach(() => {
    useAppStore.setState({ isAgentSidebarOpen: true });
  });

  it('toggles and explicitly sets agent sidebar open state', () => {
    expect(useAppStore.getState().isAgentSidebarOpen).toBe(true);

    useAppStore.getState().toggleAgentSidebar();
    expect(useAppStore.getState().isAgentSidebarOpen).toBe(false);

    useAppStore.getState().setIsAgentSidebarOpen(true);
    expect(useAppStore.getState().isAgentSidebarOpen).toBe(true);
  });

  it('registers Ctrl+/ shortcut for toggling the AI Canvas Agent sidebar', () => {
    const binding = KEYBINDINGS.find((kb) => kb.action === 'view.toggleAgentSidebar');
    expect(binding).toBeDefined();
    expect(binding?.ctrl).toBe(true);
    expect(binding?.key).toBe('/');
  });
});
