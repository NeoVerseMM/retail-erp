export { DashboardDonutChart, type DonutSliceItem } from "./dashboard-donut-chart";
export {
  aggregateTrendPoints,
  buildPaymentMixSlices,
  computeInventoryHealth,
  sortTopProducts,
  type AggregatedTrendPoint,
  type InventoryHealthSummary,
  type PaymentMixSlice,
  type TopProductMetric,
  type TrendGranularity,
} from "./dashboard-chart-helpers";
export { DashboardTopProductsChart } from "./dashboard-top-products-chart";
export { DashboardTrendChart, type TrendPoint } from "./dashboard-trend-chart";
export {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  isInteractiveRowTarget,
  RowChevronCell,
  type RowChevronCellProps,
} from "./detail-drawer-primitives";
export { EmptyState } from "./empty-state";
export { FilterToolbar } from "./filter-toolbar";
export { MetricStrip, type MetricStripItem, type MetricStripTone } from "./metric-strip";
export { PageHeader, type PageBreadcrumbItem, type PageHeaderProps } from "./page-header";
export {
  buildQuantityDisplayModel,
  QuantityDisplay,
  type QuantityDisplayModel,
  type QuantityDisplayProps,
} from "./quantity-display";
export {
  STATUS_REGISTRY,
  StatusBadge,
  formatStatusFallbackLabel,
  resolveStatusBadge,
  type ResolvedStatusBadge,
  type StatusBadgeProps,
  type StatusBadgeSize,
  type StatusIconKind,
  type StatusRegistryEntry,
  type StatusTone,
} from "./status-badge";
export { TableSkeleton } from "./table-skeleton";
