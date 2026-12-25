'use client';

import React from 'react';
import { Globe, Instagram, Play, Sparkles, Video, Youtube } from 'lucide-react';
import { PLATFORM_META, SourcePlatform } from '@/types/recipe';

interface PlatformBadgeProps {
  platform: SourcePlatform;
  compact?: boolean;
  className?: string;
}

export function PlatformBadge({ platform, compact = false, className = '' }: PlatformBadgeProps) {
  const meta = PLATFORM_META[platform];

  const icon = (() => {
    switch (platform) {
      case 'tiktok':
        return <Video className="h-3 w-3" />;
      case 'youtube':
        return <Youtube className="h-3.5 w-3.5" />;
      case 'youtube_shorts':
        return <Play className="h-3 w-3 fill-current" />;
      case 'instagram':
        return <Instagram className="h-3 w-3" />;
      case 'website':
        return <Globe className="h-3 w-3" />;
      default:
        return <Sparkles className="h-3 w-3" />;
    }
  })();

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight shadow-sm ${meta.colorClass} ${className}`}
    >
      {icon}
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
