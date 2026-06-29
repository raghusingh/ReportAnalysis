// ── Dashboard data shapes ─────────────────────────────────────────────────

export interface SubRAG {
  name:   string;
  ov:     string;    // Overall RAG
  del:    string;    // Delivery RAG
  qual:   string;    // Quality RAG
  fin:    string;    // Financials RAG
  remark: string;
  on:     number;    // Onsite headcount
  off:    number;    // Offshore headcount
  tot:    number;    // Total headcount
  vel:    number | null; // Avg velocity %
}

export interface VelPoint  { period: string; v: number }
export interface DefPoint  { period: string; logged: number; closed: number; prod: number }
export interface VelProject { name: string; trend: VelPoint[] }

export interface PortfolioData {
  onsite:          number;
  offshore:        number;
  total:           number;
  avg_velocity:    number | null;
  vel_trend:       VelPoint[];
  vel_by_project:  VelProject[];
  def_trend:       DefPoint[];
  sub_rag:         SubRAG[];
}

export type DashboardData = Record<string, Record<string, PortfolioData>>;

// ── Panel layout ──────────────────────────────────────────────────────────

export type PanelId   = "velocity" | "defects" | "remarks" | "rag";
export type ChartType = "line" | "bar" | "area" | "scatter" | "radar" | "pie" | "donut";

export interface PanelState {
  id:         PanelId;
  chartType?: ChartType;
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