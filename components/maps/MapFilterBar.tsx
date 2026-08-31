"use client";

import { Search } from "lucide-react";
import type { ReactNode } from "react";

export type MapStatusFilter = "all" | "draft" | "confirmed";

const FILTERS: Array<{ key: MapStatusFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "draft", label: "待确认" },
  { key: "confirmed", label: "已确认" },
];

interface MapFilterBarProps {
  query: string;
  status: MapStatusFilter;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: MapStatusFilter) => void;
  actions?: ReactNode;
}

export default function MapFilterBar({
  query,
  status,
  onQueryChange,
  onStatusChange,
  actions,
}: MapFilterBarProps) {
  return (
    <div className="filter-bar">
      <div className="filter-search">
        <Search size={15} />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索岗位名称"
        />
      </div>
      <div className="filter-seg" role="group" aria-label="按确认状态筛选">
        {FILTERS.map((filter) => (
          <button
            key={filter.key}
            type="button"
            className={`filter-seg-btn${status === filter.key ? " active" : ""}`}
            onClick={() => onStatusChange(filter.key)}
          >
            {filter.label}
          </button>
        ))}
      </div>
      {actions}
    </div>
  );
}
