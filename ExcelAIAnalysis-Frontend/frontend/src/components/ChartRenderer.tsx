import {
  BarChart, Bar, LineChart, Line, AreaChart, Area,
  ScatterChart, Scatter, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import type { ChartData, BubblePoint } from "../types";

// Colour set — works on both light and dark backgrounds
const COLORS = [
  "#2563eb", "#059669", "#dc2626", "#d97706",
  "#7c3aed", "#0891b2", "#db2777",
];

const AXIS = {
  tick: { fill: "var(--text-muted)", fontSize: 10 },
  axisLine: false  as const,
  tickLine: false  as const,
};
const GRID = {
  strokeDasharray: "3 3",
  stroke: "var(--border-light)",
  vertical: false as const,
};
const TIP = {
  contentStyle: {
    background: "var(--bg-card)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 12,
    color: "var(--text-primary)",
  },
  cursor: { fill: "rgba(100,130,180,.06)" },
};
const LEG = { wrapperStyle: { fontSize: 11, paddingTop: 8 } };

interface Props {
  chart:   ChartData;
  height?: number;
}

export function ChartRenderer({ chart, height = 210 }: Props) {
  const { labels, datasets, chart_type } = chart;

  // Flatten for all non-bubble chart types
  const flat = labels.map((name, i) => {
    const row: Record<string, number | string> = { name };
    datasets.forEach(ds => {
      const v = ds.data[i];
      if (typeof v === "number") row[ds.label] = v;
    });
    return row;
  });

  // ── Line / Area ──────────────────────────────────────────────────────
  if (chart_type === "line" || chart_type === "area") {
    return (
      <ResponsiveContainer width="100%" height={height}>
        {chart_type === "area" ? (
          <AreaChart data={flat} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="name" {...AXIS} />
            <YAxis {...AXIS} />
            <Tooltip {...TIP} />
            {datasets.map((ds, i) => (
              <Area key={ds.label} type="monotone" dataKey={ds.label}
                stroke={COLORS[i % COLORS.length]}
                fill={COLORS[i % COLORS.length] + "18"}
                strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            ))}
            {datasets.length > 1 && <Legend {...LEG} />}
          </AreaChart>
        ) : (
          <LineChart data={flat} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="name" {...AXIS} />
            <YAxis {...AXIS} />
            <Tooltip {...TIP} />
            {datasets.map((ds, i) => (
              <Line key={ds.label} type="monotone" dataKey={ds.label}
                stroke={COLORS[i % COLORS.length]}
                strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
            ))}
            {datasets.length > 1 && <Legend {...LEG} />}
          </LineChart>
        )}
      </ResponsiveContainer>
    );
  }

  // ── Scatter / Bubble ─────────────────────────────────────────────────
  if (chart_type === "scatter" || chart_type === "bubble") {
    const pts = (datasets[0]?.data ?? []) as BubblePoint[];
    return (
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: -10 }}>
          <CartesianGrid {...GRID} />
          <XAxis type="number" dataKey="x" {...AXIS}
            label={{ value: chart.x_label, position: "insideBottom",
                     offset: -4, fill: "var(--text-muted)", fontSize: 10 }} />
          <YAxis type="number" dataKey="y" {...AXIS}
            label={{ value: chart.y_label, angle: -90, position: "insideLeft",
                     fill: "var(--text-muted)", fontSize: 10 }} />
          <Tooltip content={({ payload }) => {
            const d = payload?.[0]?.payload as BubblePoint | undefined;
            if (!d) return null;
            return (
              <div style={{ background: "var(--bg-card)",
                border: "1px solid var(--border)", borderRadius: 8,
                padding: "8px 12px", fontSize: 12, color: "var(--text-primary)" }}>
                {d.label && <div style={{ fontWeight: 500, marginBottom: 4 }}>{d.label}</div>}
                <div>X: {d.x?.toFixed(1)} · Y: {d.y?.toFixed(1)}</div>
              </div>
            );
          }} />
          <Scatter data={pts}>
            {pts.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length] + "cc"} />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    );
  }

  // ── Radar ────────────────────────────────────────────────────────────
  if (chart_type === "radar") {
    return (
      <ResponsiveContainer width="100%" height={height}>
        <RadarChart data={flat}>
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="name"
            tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
          {datasets.map((ds, i) => (
            <Radar key={ds.label} dataKey={ds.label}
              stroke={COLORS[i % COLORS.length]}
              fill={COLORS[i % COLORS.length]}
              fillOpacity={0.15} />
          ))}
          <Legend {...LEG} />
        </RadarChart>
      </ResponsiveContainer>
    );
  }

  // ── Pie / Donut ──────────────────────────────────────────────────────
  if (chart_type === "pie" || chart_type === "donut") {
    // For pie: sum each dataset's values into one slice per label
    const pieData = labels.map((name, i) => ({
      name,
      value: datasets.reduce((sum, ds) => {
        const v = ds.data[i];
        return sum + (typeof v === "number" ? v : 0);
      }, 0),
    })).filter(d => d.value > 0);

    const innerRadius = chart_type === "donut" ? "55%" : 0;

    return (
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={pieData}
            dataKey="value"
            nameKey="name"
            cx="50%" cy="50%"
            outerRadius="75%"
            innerRadius={innerRadius}
            paddingAngle={2}
            label={({ name, percent }) =>
              `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
            }
            labelLine={false}
          >
            {pieData.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              borderRadius: 8, fontSize: 12,
              color: "var(--text-primary)",
            }}
            formatter={(v) => [v ?? 0, "label"]}
          />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  // ── Bar (default) ────────────────────────────────────────────────────
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={flat} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="name" {...AXIS} tick={{ fill: "var(--text-muted)", fontSize: 9 }} />
        <YAxis {...AXIS} />
        <Tooltip {...TIP} />
        {datasets.map((ds, i) => (
          <Bar key={ds.label} dataKey={ds.label}
            fill={COLORS[i % COLORS.length]}
            radius={[4, 4, 0, 0]} maxBarSize={40} />
        ))}
        {datasets.length > 1 && <Legend {...LEG} />}
      </BarChart>
    </ResponsiveContainer>
  );
}