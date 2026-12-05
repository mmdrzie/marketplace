import type { LucideIcon } from 'lucide-react';
import {
  Bike,
  BookOpen,
  Car,
  Circle,
  CircleDot,
  Cog,
  Droplets,
  FileText,
  Gauge,
  Hammer,
  PaintBucket,
  ScanLine,
  Settings2,
  ShoppingCart,
  Sprout,
  Thermometer,
  Truck,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  car_news: Car,
  motorcycle_news: Bike,
  truck_news: Truck,
  industrial_news: Gauge,
  agri_news: Sprout,
  market_prices: Gauge,
  regulations: FileText,
  buying_news: ShoppingCart,
  engine_basics: Cog,
  drivetrain: Settings2,
  electrical: Zap,
  suspension_steering: Car,
  brakes_safety: CircleDot,
  body_paint: PaintBucket,
  wheels_tires: Circle,
  fluids_lubricants: Droplets,
  cooling_fuel: Thermometer,
  hvac_comfort: Wind,
  diagnostics: ScanLine,
  maintenance_schedule: Wrench,
  specialized_repair: Hammer,
  tools_equipment: Wrench,
};

export function CategoryIcon({
  slug,
  className,
}: {
  slug: string;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[slug] ?? BookOpen;
  return <Icon className={className} aria-hidden="true" />;
}
