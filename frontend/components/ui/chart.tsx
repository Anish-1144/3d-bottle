'use client';

import * as React from 'react';
import { ResponsiveContainer, Tooltip } from 'recharts';

export type ChartConfig = Record<
  string,
  { label?: string; color?: string } & Record<string, unknown>
>;

const ChartContext = React.createContext<{ config: ChartConfig }>({ config: {} });

export function ChartContainer({
  config,
  className,
  children,
}: {
  config: ChartConfig;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <ChartContext.Provider value={{ config }}>
      <div className={className}>
        <ResponsiveContainer width="100%" height="100%">
          {children as React.ReactElement}
        </ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

type ChartTooltipProps = React.ComponentProps<typeof Tooltip>;

export function ChartTooltip({ cursor = false, content, ...props }: ChartTooltipProps) {
  return <Tooltip cursor={cursor} content={content} {...props} />;
}

export function ChartTooltipContent({
  hideLabel = false,
  payload = [],
  label,
}: {
  hideLabel?: boolean;
  payload?: Array<{ name?: string; value?: number | string; dataKey?: string; color?: string; payload?: Record<string, unknown> }>;
  label?: string;
}) {
  if (!payload?.length) return null;
  const item = payload[0];
  const name = item.name ?? (item.payload as Record<string, unknown>)?.name;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 shadow-md">
      {(!hideLabel && (label != null || name != null)) && (
        <p className="text-sm font-medium text-gray-500 mb-1">{String(label ?? name ?? '')}</p>
      )}
      <div className="flex items-center gap-2">
        {item.color && (
          <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
        )}
        <span className="text-sm font-medium text-gray-900">
          {typeof item.value === 'number' ? `$${item.value.toLocaleString()}` : String(item.value)}
        </span>
      </div>
    </div>
  );
}

export { Tooltip };
