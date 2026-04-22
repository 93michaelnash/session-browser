import type { ProjectGroup } from '../types.js';
import { formatRelative } from '../utils/time.js';

interface ProjectListProps {
  projects: ProjectGroup[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}

/**
 * Left panel: scrollable list of projects grouped by cwd.
 * Each row shows the project display name, session count badge,
 * and relative time of last activity.
 *
 * Why cwdRaw as key: it is the stable encoded directory name, unique per project.
 */
export function ProjectList({ projects, selectedKey, onSelect }: ProjectListProps): JSX.Element {
  if (projects.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500 text-sm px-4">
        No projects found
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-y-auto h-full">
      {projects.map((project) => {
        const isSelected = project.key === selectedKey;
        return (
          <button
            key={project.key}
            type="button"
            onClick={() => onSelect(project.key)}
            className={[
              'w-full text-left px-4 py-3 border-b border-gray-700 transition-colors',
              'hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-inset',
              isSelected ? 'bg-blue-900 border-l-2 border-l-blue-500' : 'bg-gray-900',
            ].join(' ')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-100 truncate flex-1 min-w-0">
                {project.displayName}
              </span>
              <span className="flex-shrink-0 bg-gray-700 text-gray-300 text-xs font-medium px-2 py-0.5 rounded-full">
                {project.sessionCount}
              </span>
            </div>
            <div className="text-xs text-gray-500 mt-1">
              {formatRelative(project.lastActive)}
            </div>
          </button>
        );
      })}
    </div>
  );
}
