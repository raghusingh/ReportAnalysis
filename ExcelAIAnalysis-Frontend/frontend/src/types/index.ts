// ── Dashboard data shapes ─────────────────────────────────────────────────

export interface SubRAG {
  id:     number;
  name:   string;
  ov:     string;
  del:    string;
  qual:   string;
  fin:    string;
  remark: string;
  on:     number;
  off:    number;
  tot:    number;
  vel:    number | null;
}

export interface VelPoint   { period: string; v: number }
export interface DefPoint   { period: string; logged: number; closed: number; prod: number }
export interface VelProject { name: string; trend: VelPoint[] }
export interface DefProject { name: string; trend: DefPoint[] }

export interface PortfolioData {
  onsite:          number;
  offshore:        number;
  total:           number;
  avg_velocity:    number | null;
  vel_trend:       VelPoint[];
  vel_by_project:  VelProject[];
  def_trend:       DefPoint[];
  def_by_project:  DefProject[];
  sub_rag:         SubRAG[];
  team_trend?:     any[];
}

export type DashboardData = Record<string, Record<string, PortfolioData>>;

// ── Panel layout ──────────────────────────────────────────────────────────

export type PanelId =
  | "velocity"
  | "defects"
  | "remarks"
  | "rag"
  | "heatmap"
  | "team";

export type ChartType = "line" | "bar" | "area" | "scatter" | "radar" | "pie" | "donut";

export interface PanelState {
  id:          PanelId;
  chartType?:  ChartType;
  visible?:    boolean;   // NEW — controls add/remove
}

// ── AI dashboard command ──────────────────────────────────────────────────

export interface FilteredChart {
  panel:   string;
  months:  string[];
  data:    unknown[];
}

export interface DashboardCommand {
  action:          string;
  panel?:          string;
  chart_type?:     ChartType;
  new_layout?:     string[];
  scope?:          string;
  insight_text?:   string;
  pptx_base64?:    string;
  pptx_filename?:  string;
  ppt_error?:      string;
  filtered_chart?: FilteredChart;
  filter_months?:  string[];
  period?:         string;
  reply:           string;
  error?:          string | null;
}

// ── Chart / data chat ─────────────────────────────────────────────────────

export interface BubblePoint { x: number; y: number; r?: number; label?: string }

export interface ChartDataset {
  label:            string;
  data:             number[] | BubblePoint[];
  backgroundColor?: string;
  borderColor?:     string;
  fill?:            boolean;
}

export interface ChartData {
  labels:     string[];
  datasets:   ChartDataset[];
  chart_type: string;
  title:      string;
  y_label?:   string;
  x_label?:   string;
}

export interface ChatMessage {
  id:       string;
  role:     "user" | "assistant";
  text:     string;
  chart?:   ChartData;
  loading?: boolean;
}

export interface ChatResponse {
  chart_data: ChartData;
  analysis:   string;
  intent:     Record<string, unknown>;
  error?:     string | null;
}
