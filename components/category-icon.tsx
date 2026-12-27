'use client';

import {
  Bed,
  Bus,
  Camera,
  Car,
  Coffee,
  Fuel,
  HeartPulse,
  Home,
  Package,
  Plane,
  ShoppingBag,
  Tag,
  Ticket,
  Train,
  Utensils,
  Wifi,
  Wine
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ICON_MAP = {
  car: Car,
  plane: Plane,
  train: Train,
  bus: Bus,
  utensils: Utensils,
  coffee: Coffee,
  wine: Wine,
  bed: Bed,
  home: Home,
  ticket: Ticket,
  camera: Camera,
  'shopping-bag': ShoppingBag,
  'heart-pulse': HeartPulse,
  wifi: Wifi,
  fuel: Fuel,
  package: Package,
  tag: Tag
} as const;

export function CategoryIcon({
  name,
  className,
  style
}: {
  name?: string | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const key = (name ?? 'tag') as keyof typeof ICON_MAP;
  const Icon = ICON_MAP[key] ?? Tag;
  return <Icon className={cn('h-4 w-4 shrink-0', className)} style={style} />;
}
