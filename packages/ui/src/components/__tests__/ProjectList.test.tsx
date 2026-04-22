import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectGroup } from '../../types.js';
import { ProjectList } from '../ProjectList.js';

const mockProjects: ProjectGroup[] = [
  {
    key: 'C--code--alpha',
    displayName: 'alpha',
    cwd: 'C:\\code\\alpha',
    sessionCount: 3,
    lastActive: new Date(Date.now() - 5 * 60 * 1000).toISOString(), // 5m ago
  },
  {
    key: 'C--code--beta',
    displayName: 'beta',
    cwd: 'C:\\code\\beta',
    sessionCount: 7,
    lastActive: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2h ago
  },
];

describe('ProjectList', () => {
  it('renders project names and session count badges', () => {
    render(
      <ProjectList projects={mockProjects} selectedKey={null} onSelect={vi.fn()} />
    );

    expect(screen.getByText('alpha')).toBeInTheDocument();
    expect(screen.getByText('beta')).toBeInTheDocument();
    // Session count badges
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('fires onSelect with the correct key when a project is clicked', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();

    render(
      <ProjectList projects={mockProjects} selectedKey={null} onSelect={onSelect} />
    );

    await user.click(screen.getByText('beta'));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledWith('C--code--beta');
  });

  it('highlights the selected project row', () => {
    render(
      <ProjectList
        projects={mockProjects}
        selectedKey="C--code--alpha"
        onSelect={vi.fn()}
      />
    );

    // The selected button should contain a blue class
    const alphaButton = screen.getByText('alpha').closest('button');
    expect(alphaButton?.className).toContain('bg-blue-900');
  });

  it('shows empty state when no projects', () => {
    render(<ProjectList projects={[]} selectedKey={null} onSelect={vi.fn()} />);

    expect(screen.getByText('No projects found')).toBeInTheDocument();
  });
});
