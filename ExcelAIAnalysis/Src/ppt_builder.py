"""
ppt_builder.py
Generates a PowerPoint file from dashboard data using python-pptx.
One cover slide + one slide per portfolio.
"""
from __future__ import annotations

import io
from typing import Optional

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt, Emu

# Slide dimensions (widescreen 13.33 x 7.5 inches)
W = Inches(13.33)
H = Inches(7.5)

ACCENT_HEX: dict[str, str] = {
    "BrightSpeed": "0066CC",
    "NCC":         "7C3AED",
    "Convergence": "0891B2",
    "Deloitte":    "059669",
    "Coinstar":    "D97706",
    "Verizon":     "DC2626",
    "Liberty":     "DB2777",
    "Western":     "64748B",
}
DEFAULT_ACCENT = "185FA5"

WHITE  = RGBColor(0xFF, 0xFF, 0xFF)
DARK   = RGBColor(0x1E, 0x29, 0x3B)
MUTED  = RGBColor(0x64, 0x74, 0x8B)
GREEN  = RGBColor(0x16, 0x65, 0x34)
AMBER  = RGBColor(0x92, 0x40, 0x0E)
RED    = RGBColor(0x99, 0x1B, 0x1B)
GRAY   = RGBColor(0x94, 0xA3, 0xB8)
GREEN_BG = RGBColor(0xDC, 0xFC, 0xE7)
AMBER_BG = RGBColor(0xFE, 0xF3, 0xC7)
RED_BG   = RGBColor(0xFE, 0xE2, 0xE2)


def _hex(h: str) -> RGBColor:
    h = h.lstrip("#")
    return RGBColor(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _rag_color(status: str) -> tuple[RGBColor, RGBColor]:
    s = status or "N/A"
    if s == "Green": return GREEN,    GREEN_BG
    if s == "Amber": return AMBER,    AMBER_BG
    if s == "Red":   return RED,      RED_BG
    return GRAY, RGBColor(0xF1, 0xF5, 0xF9)


def _add_textbox(slide, left, top, width, height, text,
                 font_size=12, bold=False, color: RGBColor = DARK,
                 align=PP_ALIGN.LEFT, wrap=True):
    txb  = slide.shapes.add_textbox(left, top, width, height)
    tf   = txb.text_frame
    tf.word_wrap = wrap
    p    = tf.paragraphs[0]
    p.alignment = align
    run  = p.add_run()
    run.text = str(text)
    run.font.size    = Pt(font_size)
    run.font.bold    = bold
    run.font.color.rgb = color
    return txb


def _add_rect(slide, left, top, width, height,
              fill_color: Optional[RGBColor] = None,
              line_color: Optional[RGBColor] = None,
              line_width: float = 0.5):
    shape = slide.shapes.add_shape(1, left, top, width, height)  # MSO_SHAPE_TYPE.RECTANGLE
    if fill_color:
        shape.fill.solid()
        shape.fill.fore_color.rgb = fill_color
    else:
        shape.fill.background()
    if line_color:
        shape.line.color.rgb = line_color
        shape.line.width = Pt(line_width)
    else:
        shape.line.fill.background()
    return shape


def _cover_slide(prs: Presentation, account: str, data: dict):
    slide_layout = prs.slide_layouts[6]  # blank
    slide = prs.slides.add_slide(slide_layout)
    acc   = _hex(ACCENT_HEX.get(account, DEFAULT_ACCENT))

    # Dark background
    _add_rect(slide, 0, 0, W, H, fill_color=DARK)

    # Accent bar left
    _add_rect(slide, 0, 0, Inches(0.3), H, fill_color=acc)

    # Title
    _add_textbox(slide, Inches(0.6), Inches(1.8), Inches(10), Inches(1),
                 account, font_size=40, bold=True, color=WHITE, align=PP_ALIGN.LEFT)
    _add_textbox(slide, Inches(0.6), Inches(2.9), Inches(10), Inches(0.5),
                 "Delivery Status Dashboard · Aug 2025 – Jan 2026",
                 font_size=14, color=_hex("94A3B8"), align=PP_ALIGN.LEFT)

    # Summary strip
    ports  = data.get(account, {})
    total_on  = sum(p["onsite"]   for p in ports.values())
    total_off = sum(p["offshore"] for p in ports.values())
    total_hc  = sum(p["total"]    for p in ports.values())
    vels  = [p["avg_velocity"] for p in ports.values() if p.get("avg_velocity")]
    avg_v = round(sum(vels)/len(vels),1) if vels else None
    ratio = f"{round(total_on/total_hc*100) if total_hc else 0}% / {round(total_off/total_hc*100) if total_hc else 0}%"

    stats = [
        ("Portfolios", str(len(ports))),
        ("Onsite",     str(total_on)),
        ("Offshore",   str(total_off)),
        ("Total HC",   str(total_hc)),
        ("On/Off",     ratio),
        ("Avg Velocity", f"{avg_v}%" if avg_v else "N/A"),
    ]
    col_w = Inches(13.33 / len(stats))
    for i, (label, value) in enumerate(stats):
        x = col_w * i
        _add_textbox(slide, x, Inches(5.8), col_w, Inches(0.5),
                     value, font_size=22, bold=True, color=acc, align=PP_ALIGN.CENTER)
        _add_textbox(slide, x, Inches(6.4), col_w, Inches(0.4),
                     label, font_size=10, color=MUTED, align=PP_ALIGN.CENTER)


def _portfolio_slide(prs: Presentation, account: str, portfolio: str, port_data: dict):
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    acc   = _hex(ACCENT_HEX.get(account, DEFAULT_ACCENT))

    # Header bar
    _add_rect(slide, 0, 0, W, Inches(0.9), fill_color=acc)
    _add_textbox(slide, Inches(0.2), Inches(0.05), Inches(8), Inches(0.45),
                 f"{portfolio}  ·  {account}",
                 font_size=22, bold=True, color=WHITE)
    _add_textbox(slide, Inches(0.2), Inches(0.5), Inches(8), Inches(0.3),
                 f"{port_data['sub_rag']} sub-projects" if isinstance(port_data.get('sub_rag'), int)
                 else f"{len(port_data.get('sub_rag', []))} sub-projects",
                 font_size=10, color=_hex("BFDBFE"))

    # KPI strip
    onsite   = port_data.get("onsite",   0)
    offshore = port_data.get("offshore", 0)
    total    = port_data.get("total",    0)
    avg_v    = port_data.get("avg_velocity")
    on_pct   = round(onsite/total*100)   if total else 0
    off_pct  = round(offshore/total*100) if total else 0

    kpis = [
        ("Onsite",       str(onsite)),
        ("Offshore",     str(offshore)),
        ("Total HC",     str(total)),
        ("On/Off Ratio", f"{on_pct}% / {off_pct}%"),
        ("Avg Velocity", f"{avg_v}%" if avg_v else "N/A"),
    ]
    kpi_w = Inches(13.33 / len(kpis))
    for i, (lbl, val) in enumerate(kpis):
        x = kpi_w * i
        _add_rect(slide, x, Inches(0.9), kpi_w, Inches(0.9),
                  fill_color=RGBColor(0xF8, 0xFA, 0xFC))
        _add_textbox(slide, x, Inches(0.95), kpi_w, Inches(0.42),
                     val, font_size=18, bold=True, color=acc, align=PP_ALIGN.CENTER)
        _add_textbox(slide, x, Inches(1.37), kpi_w, Inches(0.3),
                     lbl, font_size=9, color=MUTED, align=PP_ALIGN.CENTER)

    # RAG table
    sub_rag = port_data.get("sub_rag", [])
    table_top = Inches(1.9)
    row_h     = Inches(0.42)
    col_widths = [Inches(2.4), Inches(1.4), Inches(1.4), Inches(1.4), Inches(1.4)]
    headers    = ["Sub-Project", "Overall", "Delivery", "Quality", "Financials"]
    col_x      = [Inches(0.15)]
    for w in col_widths[:-1]:
        col_x.append(col_x[-1] + w)

    # Header row
    for j, (hdr, cx) in enumerate(zip(headers, col_x)):
        _add_rect(slide, cx, table_top, col_widths[j], row_h,
                  fill_color=_hex("F1F5F9"))
        _add_textbox(slide, cx + Inches(0.05), table_top + Inches(0.08),
                     col_widths[j] - Inches(0.1), row_h - Inches(0.1),
                     hdr, font_size=9, bold=True, color=MUTED, align=PP_ALIGN.CENTER)

    # Data rows
    for ri, sub in enumerate(sub_rag[:8]):  # max 8 rows
        y = table_top + row_h * (ri + 1)
        bg = RGBColor(0xFF,0xFF,0xFF) if ri % 2 == 0 else RGBColor(0xFA,0xFB,0xFF)

        # Project name cell
        _add_rect(slide, col_x[0], y, col_widths[0], row_h, fill_color=bg)
        _add_textbox(slide, col_x[0]+Inches(0.08), y+Inches(0.08),
                     col_widths[0]-Inches(0.1), row_h-Inches(0.1),
                     sub["name"], font_size=10, bold=True, color=DARK)

        # RAG cells
        for j, key in enumerate(["ov","del","qual","fin"]):
            status = sub.get(key, "N/A")
            fg, bg_rag = _rag_color(status)
            cx = col_x[j + 1]
            _add_rect(slide, cx + Inches(0.08), y + Inches(0.07),
                      col_widths[j+1] - Inches(0.16), row_h - Inches(0.14),
                      fill_color=bg_rag)
            lbl = status[0] if status in ("Green","Amber","Red") else "—"
            _add_textbox(slide, cx + Inches(0.08), y + Inches(0.07),
                         col_widths[j+1] - Inches(0.16), row_h - Inches(0.14),
                         lbl, font_size=11, bold=True, color=fg, align=PP_ALIGN.CENTER)

    # Remarks section (right side)
    remarks_x = Inches(8.0)
    remarks_w = Inches(5.1)
    _add_textbox(slide, remarks_x, Inches(1.9), remarks_w, Inches(0.35),
                 "Remarks", font_size=11, bold=True, color=acc)
    rem_y = Inches(2.3)
    for sub in sub_rag:
        if sub.get("remark") and rem_y < Inches(7.2):
            _add_rect(slide, remarks_x, rem_y, remarks_w, Inches(0.5),
                      fill_color=RGBColor(0xF8,0xFA,0xFC))
            _add_textbox(slide, remarks_x+Inches(0.08), rem_y+Inches(0.04),
                         remarks_w-Inches(0.16), Inches(0.18),
                         sub["name"], font_size=8, bold=True, color=acc)
            _add_textbox(slide, remarks_x+Inches(0.08), rem_y+Inches(0.22),
                         remarks_w-Inches(0.16), Inches(0.24),
                         sub["remark"][:120], font_size=8, color=MUTED, wrap=True)
            rem_y += Inches(0.58)


def generate_pptx(
    dashboard_data: dict,
    account: Optional[str] = None,
    portfolio: Optional[str] = None,
) -> bytes:
    """
    Generate a PPTX and return the raw bytes.
    If account is given, generate only that account.
    If portfolio is also given, generate only that portfolio.
    Otherwise generate all.
    """
    prs = Presentation()
    prs.slide_width  = W
    prs.slide_height = H

    accounts = [account] if account else list(dashboard_data.keys())

    for acc in accounts:
        acc_data = dashboard_data.get(acc, {})
        _cover_slide(prs, acc, dashboard_data)

        portfolios = [portfolio] if (portfolio and account) else list(acc_data.keys())
        for port in portfolios:
            port_data = acc_data.get(port)
            if port_data:
                _portfolio_slide(prs, acc, port, port_data)

    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()