/**
 * Dashboard.tsx — updated to respond to panel visibility from store
 * All add/remove/reorder actions now flow through SmartChatPanel → store → here
 */
import { useState } from "react";
import { useDashboardStore } from "../stores/dashboardStore";
import { ChartRenderer } from "./ChartRenderer";
import type { PanelId, ChartType } from "../types";

const ACCENT: Record<string, string> = {
  BrightSpeed: "#2563eb", NCC: "#7c3aed", Convergence: "#0891b2",
  Deloitte: "#059669", Coinstar: "#d97706", Verizon: "#dc2626",
  Liberty: "#db2777", Western: "#475569",
};

const PROJ_COLORS = ["#2563eb","#d97706","#dc2626","#7c3aed","#0891b2","#059669"];

const CHART_OPTIONS: { label: string; value: ChartType }[] = [
  { label: "Line",  value: "line"  }, { label: "Area",  value: "area"  },
  { label: "Bar",   value: "bar"   }, { label: "Pie",   value: "pie"   },
];

const PERIOD_ORDER = [
  "AUG-H1","AUG-H2","SEP-H1","SEP-H2","OCT-H1","OCT-H2",
  "NOV-H1","NOV-H2","DEC-H1","DEC-H2","JAN-H1","JAN-H2",
];

// ── Small helpers ─────────────────────────────────────────────────────────

function RAGDot({ status }: { status: string }) {
  const map: Record<string,{bg:string;fg:string;letter:string}> = {
    Green: {bg:"#dcfce7",fg:"#15803d",letter:"G"},
    Amber: {bg:"#fef3c7",fg:"#b45309",letter:"A"},
    Red:   {bg:"#fee2e2",fg:"#dc2626",letter:"R"},
  };
  const s = map[status] ?? {bg:"#f1f5f9",fg:"#94a3b8",letter:"—"};
  return (
    <span style={{ display:"inline-flex", alignItems:"center", justifyContent:"center",
      width:26, height:26, borderRadius:"50%", background:s.bg, color:s.fg,
      fontSize:9, fontWeight:700 }}>{s.letter}</span>
  );
}

function VelPill({ v }: { v: number | null }) {
  if (v == null) return <span style={{ fontSize:11, color:"#94a3b8" }}>N/A</span>;
  const [bg, fg] = v >= 70 ? ["#dcfce7","#15803d"] : v >= 40 ? ["#fef3c7","#b45309"] : ["#fee2e2","#dc2626"];
  return <span style={{ fontSize:11, fontWeight:600, padding:"2px 8px", borderRadius:20, background:bg, color:fg }}>{v}%</span>;
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background:"#fff", borderRadius:12, border:"1px solid #e8f0f8",
      boxShadow:"0 1px 4px rgba(30,60,100,.06)", ...style }}>
      {children}
    </div>
  );
}

function NoData({ msg = "No data for this portfolio" }: { msg?: string }) {
  return <div style={{ padding:"24px 0", textAlign:"center", color:"#94a3b8", fontSize:12 }}>{msg}</div>;
}

// ── Panel wrapper ─────────────────────────────────────────────────────────

function Panel({ title, sub, badge, badgeColor, chartType, onChartChange, onMove, children }: {
  title:string; sub?:string; badge?:string; badgeColor?:string;
  chartType?:ChartType; onChartChange?:(t:ChartType)=>void;
  onMove:(d:"up"|"down")=>void; children:React.ReactNode;
}) {
  return (
    <Card style={{ marginBottom:14 }}>
      <div style={{ padding:"10px 14px", borderBottom:"1px solid #f1f7fc",
        display:"flex", alignItems:"center", justifyContent:"space-between",
        background:"#fafcff" }}>
        <div>
          <div style={{ fontSize:13, fontWeight:600, color:"#1a2433" }}>{title}</div>
          {sub && <div style={{ fontSize:10, color:"#8faabb", marginTop:2 }}>{sub}</div>}
        </div>
        <div style={{ display:"flex", gap:5, alignItems:"center" }}>
          {badge && (
            <span style={{ fontSize:10, fontWeight:600, padding:"2px 9px", borderRadius:20,
              background: badgeColor ? badgeColor+"18" : "#f1f5f9",
              color: badgeColor ?? "#64748b" }}>{badge}</span>
          )}
          {chartType && onChartChange && (
            <select value={chartType} onChange={e => onChartChange(e.target.value as ChartType)}
              style={{ fontSize:10, padding:"2px 6px", borderRadius:5, cursor:"pointer",
                border:"1px solid #e8f0f8", background:"#fff", color:"#4a6380", fontFamily:"inherit" }}>
              {CHART_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}
          {(["↑","↓"] as const).map((arrow,i) => (
            <button key={arrow} onClick={() => onMove(i===0?"up":"down")} style={{
              fontSize:12, padding:"1px 7px", borderRadius:5, cursor:"pointer",
              border:"1px solid #e8f0f8", background:"#fff", color:"#8faabb", fontFamily:"inherit",
            }}>{arrow}</button>
          ))}
        </div>
      </div>
      {children}
    </Card>
  );
}

// ── KPI strip ──────────────────────────────────────────────────────────────

function HeaderKPIs({ accent }: { accent: string }) {
  const port      = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  const acc       = useDashboardStore(s => s.account);
  const port_name = useDashboardStore(s => s.portfolio);
  const selectedPeriod = useDashboardStore(s => s.selectedPeriod);
  if (!port) return null;

  let { onsite, offshore, total, avg_velocity, def_trend, sub_rag, vel_trend, team_trend } = port;

  if (selectedPeriod !== "All") {
    // 1. Look up in team_trend
    if (team_trend) {
      const match = team_trend.find((t: any) => t.period === selectedPeriod);
      if (match) {
        onsite = match.onsite;
        offshore = match.offshore;
        total = match.total;
      } else {
        onsite = 0; offshore = 0; total = 0;
      }
    }

    // 2. Look up in vel_trend
    if (vel_trend) {
      const match = vel_trend.find((v: any) => v.period === selectedPeriod);
      avg_velocity = match ? match.v : null;
    }

    // 3. Look up in def_trend
    if (def_trend) {
      const match = def_trend.find((d: any) => d.period === selectedPeriod);
      def_trend = match ? [match] : [];
    } else {
      def_trend = [];
    }
  }

  const onPct   = total ? Math.round(onsite / total * 100) : 0;
  const offPct  = total ? Math.round(offshore / total * 100) : 0;
  const totalDef  = def_trend ? def_trend.reduce((s: any, d: any) => s + d.logged, 0) : 0;
  const closedDef = def_trend ? def_trend.reduce((s: any, d: any) => s + d.closed, 0) : 0;
  const closeRate = totalDef ? Math.round(closedDef / totalDef * 100) : 0;

  const kpis = [
    { label:"Onsite",       value:String(onsite),  sub:`${onPct}% of team` },
    { label:"Offshore",     value:String(offshore), sub:`${offPct}% of team` },
    { label:"On/Off ratio", value:`${onPct}% / ${offPct}%`, sub:`${total} total`, color:accent },
    { label:"Avg velocity", value:avg_velocity ? `${avg_velocity}%` : "N/A",
      sub: selectedPeriod !== "All" ? `${selectedPeriod} velocity` : "8-period avg", color:avg_velocity && avg_velocity >= 50 ? "#d97706" : "#dc2626" },
    ...(totalDef > 0 ? [{ label:"Defects", value:String(totalDef), sub:`${closeRate}% closed`, color:"#64748b" }] : []),
  ];

  return (
    <Card style={{ marginBottom:14 }}>
      <div style={{ padding:"14px 18px", borderBottom:"1px solid #f1f7fc",
        display:"flex", alignItems:"center", gap:12 }}>
        <div style={{ width:10, height:10, borderRadius:"50%", background:accent, flexShrink:0 }} />
        <div>
          <div style={{ fontSize:18, fontWeight:700, color:"#1a2433" }}>{port_name}</div>
          <div style={{ fontSize:11, color:"#8faabb", marginTop:2 }}>
            {acc} · Latest:{" "}
            {(port.vel_trend && port.vel_trend.length)
              ? port.vel_trend[port.vel_trend.length-1].period
              : (def_trend && def_trend.length) ? def_trend[def_trend.length-1].period : "—"}
            {" "}· {sub_rag ? sub_rag.length : 0} project{(sub_rag ? sub_rag.length : 0) !== 1 ? "s" : ""}
          </div>
        </div>
      </div>
      <div style={{ display:"flex" }}>
        {kpis.map((k, i) => (
          <div key={k.label} style={{ flex:1, padding:"12px 14px", textAlign:"center",
            borderRight: i < kpis.length-1 ? "1px solid #f1f7fc" : "none" }}>
            <div style={{ fontSize:20, fontWeight:700, color:k.color ?? "#1a2433", lineHeight:1 }}>
              {k.value}
            </div>
            <div style={{ fontSize:10, color:"#8faabb", marginTop:4, textTransform:"uppercase", letterSpacing:".05em" }}>
              {k.label}
            </div>
            <div style={{ fontSize:10, color:"#94a3b8", marginTop:2 }}>{k.sub}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ── RAG table ──────────────────────────────────────────────────────────────

function RAGTable() {
  const port = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  if (!port?.sub_rag || !port.sub_rag.length) return null;

  return (
    <Card style={{ marginBottom:14 }}>
      <div style={{ padding:"12px 16px", borderBottom:"1px solid #f1f7fc" }}>
        <div style={{ fontSize:13, fontWeight:600, color:"#1a2433" }}>RAG Status</div>
        <div style={{ fontSize:11, color:"#8faabb", marginTop:2 }}>Latest available period</div>
      </div>
      <div style={{ overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
          <thead>
            <tr>
              {["Sub-project","Overall","Delivery","Quality","Financials"].map(h => (
                <th key={h} style={{
                  padding:"8px 12px",
                  textAlign: h === "Sub-project" ? "left" : "center",
                  fontSize:10, fontWeight:600, color:"#8faabb",
                  textTransform:"uppercase", letterSpacing:".05em",
                  background:"#f8fbff", borderBottom:"1px solid #e8f0f8",
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {port.sub_rag.map((sub, i) => (
              <tr key={sub.name} style={{ background: i%2===0 ? "#fff" : "#fafcff" }}>
                <td style={{ padding:"10px 12px", fontWeight:500, color:"#1a2433" }}>{sub.name}</td>
                {[sub.ov, sub.del, sub.qual, sub.fin].map((s, j) => (
                  <td key={j} style={{ padding:"10px 12px", textAlign:"center" }}>
                    <RAGDot status={s} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ── Velocity chart ─────────────────────────────────────────────────────────

function VelocityPanel({ accent, chartType }: { accent:string; chartType:ChartType }) {
  const port = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  const selectedPeriod = useDashboardStore(s => s.selectedPeriod);
  if (!port?.vel_trend || !port.vel_trend.length) return <NoData msg="No velocity data" />;

  let { vel_trend, vel_by_project } = port;

  if (selectedPeriod !== "All") {
    vel_trend = vel_trend.filter((d: any) => d.period === selectedPeriod);
    if (vel_by_project) {
      vel_by_project = vel_by_project.map((proj: any) => ({
        ...proj,
        trend: proj.trend.filter((t: any) => t.period === selectedPeriod)
      }));
    }
  }

  const multi = vel_by_project && vel_by_project.length > 1;
  const allPeriods = multi
    ? (selectedPeriod !== "All" ? [selectedPeriod] : PERIOD_ORDER.filter(p => vel_by_project.some(proj => proj.trend.some(t => t.period === p))))
    : vel_trend.map(d => d.period);

  const chartData = {
    labels: allPeriods, chart_type: chartType, title: "Sprint Velocity",
    datasets: multi
      ? vel_by_project.map((proj, i) => {
          const map = Object.fromEntries(proj.trend.map((t: any) => [t.period, t.v]));
          return { label:proj.name, data:allPeriods.map(p => map[p] ?? null),
            backgroundColor:PROJ_COLORS[i%PROJ_COLORS.length], borderColor:PROJ_COLORS[i%PROJ_COLORS.length] };
        })
      : [{ label:"Velocity %", data:vel_trend.map(d=>d.v), backgroundColor:accent, borderColor:accent }],
  };

  const avg  = vel_trend.length ? (vel_trend.reduce((s,d)=>s+d.v,0)/vel_trend.length).toFixed(1) : "0";
  const peak = vel_trend.length ? Math.max(...vel_trend.map(d=>d.v)) : 0;
  const last = vel_trend.length ? vel_trend[vel_trend.length-1]?.v : 0;

  return (
    <>
      {multi && (
        <div style={{ display:"flex", flexWrap:"wrap", gap:10, padding:"0 16px 10px" }}>
          {vel_by_project.map((proj, i) => (
            <div key={proj.name} style={{ display:"flex", alignItems:"center", gap:5, fontSize:11, color:"#4a6380" }}>
              <span style={{ width:10, height:10, borderRadius:2, background:PROJ_COLORS[i%PROJ_COLORS.length], flexShrink:0 }} />
              {proj.name}
            </div>
          ))}
        </div>
      )}
      <div style={{ padding:"0 16px 16px" }}>
        <ChartRenderer chart={chartData} height={multi ? 200 : 175} />
        <div style={{ display:"flex", gap:24, marginTop:14, justifyContent:"center" }}>
          {[["Average",`${avg}%`],["Peak",`${peak}%`],["Latest",`${last}%`]].map(([lbl,val]) => (
            <div key={lbl} style={{ textAlign:"center" }}>
              <div style={{ fontSize:17, fontWeight:700, color:accent, lineHeight:1 }}>{val}</div>
              <div style={{ fontSize:9, color:"#8faabb", textTransform:"uppercase", letterSpacing:".06em", marginTop:3 }}>{lbl}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── Defect chart ───────────────────────────────────────────────────────────

function DefectsPanel({ accent, chartType }: { accent:string; chartType:ChartType }) {
  const port = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  const selectedPeriod = useDashboardStore(s => s.selectedPeriod);
  if (!port?.def_trend || !port.def_trend.length) return <NoData msg="No defect data" />;

  let { def_trend } = port;

  if (selectedPeriod !== "All") {
    def_trend = def_trend.filter((d: any) => d.period === selectedPeriod);
  }

  const chartData = {
    labels: def_trend.map(d => d.period), chart_type: chartType, title: "Defect Trend",
    datasets: [
      { label:"Logged",     data:def_trend.map(d=>d.logged), backgroundColor:"#f87171", borderColor:"#f87171" },
      { label:"Closed",     data:def_trend.map(d=>d.closed), backgroundColor:"#34d399", borderColor:"#34d399" },
      { label:"Production", data:def_trend.map(d=>d.prod),   backgroundColor:"#fbbf24", borderColor:"#fbbf24" },
    ],
  };
  const totalLogged = def_trend.reduce((s,d)=>s+d.logged,0);
  const totalClosed = def_trend.reduce((s,d)=>s+d.closed,0);
  const rate = totalLogged ? Math.round(totalClosed/totalLogged*100) : 0;

  return (
    <div style={{ padding:"0 16px 16px" }}>
      <div style={{ display:"flex", flexWrap:"wrap", gap:12, marginBottom:10 }}>
        {[["#f87171","Logged"],["#34d399","Closed"],["#fbbf24","Production"]].map(([c,l]) => (
          <div key={l} style={{ display:"flex", alignItems:"center", gap:5, fontSize:11, color:"#4a6380" }}>
            <span style={{ width:10, height:10, borderRadius:2, background:c, flexShrink:0 }} />{l}
          </div>
        ))}
      </div>
      <ChartRenderer chart={chartData} height={175} />
      <div style={{ fontSize:11, color:"#8faabb", marginTop:10 }}>
        Total: <strong style={{ color:"#1a2433" }}>{totalLogged}</strong> logged ·
        <strong style={{ color:"#1a2433" }}> {totalClosed}</strong> closed ·
        <strong style={{ color: rate>=80 ? "#15803d" : "#b45309" }}> {rate}%</strong> close rate
      </div>
    </div>
  );
}

// ── Velocity heatmap ───────────────────────────────────────────────────────

function VelocityHeatmap() {
  const port = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  const selectedPeriod = useDashboardStore(s => s.selectedPeriod);
  if (!port?.vel_by_project?.length) return <NoData msg="No velocity data" />;

  const { vel_by_project } = port;
  let activePeriods = PERIOD_ORDER.filter(p =>
    vel_by_project.some(proj => proj.trend.some(t => t.period === p))
  );
  if (selectedPeriod !== "All") {
    activePeriods = activePeriods.filter(p => p === selectedPeriod);
  }

  return (
    <div style={{ padding:"0 16px 16px", overflowX:"auto" }}>
      <div style={{ display:"flex", gap:3, marginLeft:110, marginBottom:3 }}>
        {activePeriods.map(p => (
          <div key={p} style={{ width:42, fontSize:8, color:"#8faabb", textAlign:"center", flexShrink:0 }}>{p}</div>
        ))}
      </div>
      {vel_by_project.map(proj => {
        const map = Object.fromEntries(proj.trend.map(t => [t.period, t.v]));
        return (
          <div key={proj.name} style={{ display:"flex", gap:3, alignItems:"center", marginBottom:3 }}>
            <div style={{ width:106, fontSize:10, color:"#4a6380", textAlign:"right",
              flexShrink:0, paddingRight:4, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
              {proj.name}
            </div>
            {activePeriods.map(p => {
              const v = map[p];
              const [bg, fg] = v == null
                ? ["#f8fbff","#94a3b8"]
                : v >= 70 ? ["#dcfce7","#15803d"]
                : v >= 40 ? ["#fef3c7","#b45309"]
                : ["#fee2e2","#dc2626"];
              return (
                <div key={p} title={v != null ? `${proj.name} ${p}: ${v}%` : "No data"} style={{
                  width:42, height:26, borderRadius:4, flexShrink:0,
                  background:bg, color:fg,
                  display:"flex", alignItems:"center", justifyContent:"center",
                  fontSize:9, fontWeight:600,
                }}>
                  {v != null ? `${v}%` : ""}
                </div>
              );
            })}
          </div>
        );
      })}
      <div style={{ display:"flex", gap:14, marginTop:10 }}>
        {[["#dcfce7","#15803d","≥70%"],["#fef3c7","#b45309","40-69%"],["#fee2e2","#dc2626","<40%"]].map(([bg,fg,lbl]) => (
          <div key={lbl} style={{ display:"flex", alignItems:"center", gap:5, fontSize:10, color:"#4a6380" }}>
            <span style={{ width:14, height:14, borderRadius:3, background:bg, border:`1px solid ${fg}44` }} />
            {lbl}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Team bars ──────────────────────────────────────────────────────────────

function TeamBars({ accent }: { accent: string }) {
  const port = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  if (!port?.sub_rag.length) return <NoData />;

  const subs = port.sub_rag.filter(s => s.tot > 0);
  if (!subs.length) return <NoData msg="No headcount data" />;
  const max = Math.max(...subs.map(s => s.tot), 1);

  return (
    <div style={{ padding:"0 16px 16px" }}>
      {subs.map(sub => {
        const onW  = Math.round(sub.on  / max * 100);
        const offW = Math.round(sub.off / max * 100);
        return (
          <div key={sub.name} style={{ display:"flex", alignItems:"center", gap:8, marginBottom:7 }}>
            <div style={{ width:100, fontSize:10, color:"#4a6380", textAlign:"right",
              flexShrink:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
              {sub.name}
            </div>
            <div style={{ flex:1, background:"#f1f7fc", borderRadius:4, height:22, overflow:"hidden", position:"relative" }}>
              <div style={{ display:"flex", height:"100%" }}>
                <div style={{ width:`${onW}%`, background:accent, transition:"width .3s" }} />
                <div style={{ width:`${offW}%`, background:accent+"55", transition:"width .3s" }} />
              </div>
              <div style={{ position:"absolute", right:6, top:"50%", transform:"translateY(-50%)",
                fontSize:10, fontWeight:600, color:"#1a2433" }}>{sub.tot}</div>
            </div>
            <div style={{ fontSize:10, color:"#8faabb", width:50, flexShrink:0 }}>
              {sub.on}/{sub.off}
            </div>
            <VelPill v={sub.vel} />
          </div>
        );
      })}
      <div style={{ display:"flex", gap:14, marginTop:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:5, fontSize:10, color:"#4a6380" }}>
          <span style={{ width:10, height:10, borderRadius:2, background:accent }} />Onsite
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:5, fontSize:10, color:"#4a6380" }}>
          <span style={{ width:10, height:10, borderRadius:2, background:accent+"55" }} />Offshore
        </div>
      </div>
    </div>
  );
}

// ── Remarks ────────────────────────────────────────────────────────────────

function RemarksPanel({ accent }: { accent: string }) {
  const port    = useDashboardStore(s => s.data[s.account]?.[s.portfolio] ?? null);
  const selectedPeriod = useDashboardStore(s => s.selectedPeriod);
  const remarks = port?.sub_rag.filter(s => s.remark) ?? [];
  if (!remarks.length) return <NoData msg="No remarks for this period" />;
  return (
    <div style={{ padding:"0 16px 16px", display:"flex", flexDirection:"column", gap:8 }}>
      {remarks.map(sub => (
        <div key={sub.name} style={{ background:"#f8fbff", borderRadius:8,
          padding:"10px 12px", borderLeft:`3px solid ${accent}` }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:4 }}>
            <span style={{ fontSize:11, fontWeight:600, color:accent }}>{sub.name}</span>
            <span style={{ fontSize:10, color:"#8faabb" }}>
              {selectedPeriod !== "All" ? selectedPeriod : (port?.vel_trend?.[port.vel_trend.length-1]?.period ?? "—")}
            </span>
          </div>
          <div style={{ fontSize:12, color:"#4a6380", lineHeight:1.55 }}>{sub.remark}</div>
        </div>
      ))}
    </div>
  );
}

// ── Main Dashboard ─────────────────────────────────────────────────────────

export function Dashboard() {
  const { account, portfolio, misProject, subProjectName, selectedPeriod, panels, setChartType, movePanel, data } = useDashboardStore();
  const accent = ACCENT[account] || "#2563eb";
  let port   = data[account]?.[portfolio];

  if (port && (misProject !== "All" || subProjectName !== "All")) {
    const activeName = subProjectName !== "All"
      ? subProjectName
      : (port.sub_rag.find((s: any) => `PRO-${s.id}` === misProject)?.name ?? "");

    const activeId = misProject !== "All"
      ? parseInt(misProject.replace("PRO-", ""), 10)
      : (port.sub_rag.find((s: any) => s.name === subProjectName)?.id ?? -1);

    const filteredSubRag = port.sub_rag.filter((s: any) => s.id === activeId || s.name === activeName);
    const filteredVelByProject = (port.vel_by_project ?? []).filter((proj: any) => proj.name === activeName);

    const matchSub = filteredSubRag[0];
    const onsite = matchSub ? matchSub.on : 0;
    const offshore = matchSub ? matchSub.off : 0;
    const total = matchSub ? matchSub.tot : 0;

    const matchedVelProj = (port.vel_by_project ?? []).find((proj: any) => proj.name === activeName);
    const velTrend = matchedVelProj ? matchedVelProj.trend : [];

    const avgVelocity = matchSub ? matchSub.vel : null;

    const matchedDefProj = (port.def_by_project ?? []).find((proj: any) => proj.name === activeName);
    const defTrend = matchedDefProj ? matchedDefProj.trend : [];

    port = {
      ...port,
      onsite,
      offshore,
      total,
      avg_velocity: avgVelocity,
      vel_trend: velTrend,
      vel_by_project: filteredVelByProject,
      def_trend: defTrend,
      sub_rag: filteredSubRag,
    };
  }

  if (!account || !portfolio) {
    return (
      <div style={{ padding:40, textAlign:"center", color:"#8faabb" }}>
        Select an account and portfolio to view the dashboard.
      </div>
    );
  }

  // Only render visible panels, in store order
  const visiblePanels = panels.filter(p => p.visible !== false);

  const velPeriods = port?.vel_trend?.length ?? 0;
  const defPeriods = port?.def_trend?.length ?? 0;
  const remarks    = port?.sub_rag?.filter(s => s.remark).length ?? 0;

  // Panels that go in the top 3-column grid
  const TOP_IDS = new Set(["velocity","defects","remarks"]);
  const topPanels    = visiblePanels.filter(p => TOP_IDS.has(p.id));
  const bottomPanels = visiblePanels.filter(p => !TOP_IDS.has(p.id) && p.id !== "rag");
  const ragVisible   = visiblePanels.some(p => p.id === "rag");

  return (
    <div>
      {/* Portfolio header + KPIs — always shown */}
      <HeaderKPIs accent={accent} />

      {/* RAG table */}
      {ragVisible && <RAGTable />}

      {/* Top row — velocity | defects | remarks */}
      {topPanels.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.min(topPanels.length, 3)}, 1fr)`,
          gap: 14, marginBottom: 14,
        }}>
          {topPanels.map(panel => {
            if (panel.id === "velocity") return (
              <Panel key="velocity" title="Sprint Velocity Trend"
                sub={selectedPeriod !== "All" ? `Period: ${selectedPeriod}` : (velPeriods > 0 ? `${velPeriods} periods` : "No data")}
                badge={selectedPeriod !== "All" ? selectedPeriod : (velPeriods > 0 ? `${velPeriods} Periods` : undefined)}
                badgeColor={accent}
                chartType={panel.chartType ?? "line"}
                onChartChange={t => setChartType("velocity", t)}
                onMove={d => movePanel("velocity", d)}>
                <VelocityPanel accent={accent} chartType={panel.chartType ?? "line"} />
              </Panel>
            );
            if (panel.id === "defects") return (
              <Panel key="defects" title="Defect Trend"
                sub={selectedPeriod !== "All" ? `Period: ${selectedPeriod}` : (defPeriods > 0 ? "Logged · Closed · Production" : "No data")}
                badge={selectedPeriod !== "All" ? selectedPeriod : (defPeriods > 0 ? `Quality · ${defPeriods} Periods` : undefined)}
                badgeColor="#d97706"
                chartType={panel.chartType ?? "bar"}
                onChartChange={t => setChartType("defects", t)}
                onMove={d => movePanel("defects", d)}>
                <DefectsPanel accent={accent} chartType={panel.chartType ?? "bar"} />
              </Panel>
            );
            if (panel.id === "remarks") return (
              <Panel key="remarks" title="Remarks"
                sub={selectedPeriod !== "All" ? `Period: ${selectedPeriod}` : "Latest notes per sub-project"}
                badge={remarks > 0 ? `${remarks} Note${remarks !== 1 ? "s" : ""}` : undefined}
                badgeColor="#7c3aed"
                onMove={d => movePanel("remarks", d)}>
                <RemarksPanel accent={accent} />
              </Panel>
            );
            return null;
          })}
        </div>
      )}

      {/* Bottom row — heatmap + team (only if visible) */}
      {bottomPanels.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.min(bottomPanels.length, 2)}, 1fr)`,
          gap: 14,
        }}>
          {bottomPanels.map(panel => {
            if (panel.id === "heatmap") return (
              <Panel key="heatmap" title="Velocity Heatmap"
                sub="% per project per period"
                onMove={d => movePanel("heatmap", d)}>
                <VelocityHeatmap />
              </Panel>
            );
            if (panel.id === "team") return (
              <Panel key="team" title="Team Composition"
                sub="Headcount · onsite/offshore · avg velocity"
                onMove={d => movePanel("team", d)}>
                <TeamBars accent={accent} />
              </Panel>
            );
            return null;
          })}
        </div>
      )}
    </div>
  );
}
