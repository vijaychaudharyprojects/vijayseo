import {
  Activity,
  Clock,
  Cpu,
  FileSpreadsheet,
  FolderKanban,
  GitCompareArrows,
  Globe,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Link2,
  ListTree,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Swords,
  Target,
} from 'lucide-react';
import type { NavIconName } from '../../lib/config/navigation';

const ICON_MAP = {
  LayoutDashboard,
  Globe,
  Activity,
  Swords,
  Clock,
  Cpu,
  Search,
  Target,
  IndianRupee,
  GitCompareArrows,
  ListTree,
  ShieldCheck,
  Link2,
  Layers,
  FolderKanban,
  FileSpreadsheet,
  SlidersHorizontal,
} satisfies Record<NavIconName, React.ComponentType<{ className?: string }>>;

export function NavIcon({
  name,
  className = 'h-4 w-4 shrink-0',
}: {
  name: NavIconName;
  className?: string;
}) {
  const Icon = ICON_MAP[name];
  return <Icon className={className} />;
}
